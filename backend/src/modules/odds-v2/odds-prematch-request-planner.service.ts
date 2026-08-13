import { Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { MatchStatus, OddsV2Phase } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { MatchTimeService } from "../match-time/match-time.service";
import { ApiQuotaState, ODDS_BUDGET_BUCKETS, OddsBudgetGuard } from "./odds-budget-guard.service";
import { externalSchedulersDisabled } from "../../common/scheduler/scheduler-flags";

const MINUTE = 60_000;
const FIVE_MINUTES = 5 * MINUTE;
const DAY = 24 * 60 * MINUTE;

export type PreMatchNode = "FIRST_CAPTURED" | "MID_12H" | "MID_9H" | "MID_6H_OR_3H" | "NEAR_90M" | "FINAL_15M";
export type PlannerSkipReason = "NOT_DUE" | "TOO_EARLY" | "ALREADY_CAPTURED_NODE" | "UNMATCHED" | "NO_FIXTURE" | "TERMINAL_STATUS" | "BUDGET_GUARD" | "LIMIT_REACHED";

type OfficialRow = {
  id: number; marketType: string; officialCode: string; leagueName: string;
  homeTeamName: string; awayTeamName: string; kickoffTime: Date;
  matchId: number | null; matchStatus: string; matchedFixtureId: string | null;
};

type PlannerMatch = {
  key: string;
  entries: OfficialRow[];
  entry: OfficialRow;
  match: { id: number; status: MatchStatus; matchTimeUTC: Date } | null;
};

type PlannerDataset = {
  officialUniqueMatches: number;
  rows: PlannerMatch[];
  cursorNodes: Set<string>;
  pendingNodes: Set<string>;
  cursorByFixture: Map<string, {
    lastRequestedAt: Date | null;
    lastSuccessfulAt: Date | null;
    nextDueAt: Date | null;
    lastSourceUpdatedAt: Date | null;
  }>;
};

type PlanRuntime = {
  quota?: ApiQuotaState;
  capturedNodes?: Set<string>;
  prematchConsumed?: number;
  historicalSimulation?: boolean;
};

@Injectable()
export class OddsPreMatchRequestPlanner {
  private readonly logger = new Logger(OddsPreMatchRequestPlanner.name);
  private planning = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly time: MatchTimeService,
    private readonly budgetGuard: OddsBudgetGuard,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async runScheduled() {
    if (externalSchedulersDisabled()) return { status: "SKIPPED", reason: "EXTERNAL_SCHEDULERS_DISABLED", externalRequests: 0 };
    const businessDate = this.time.getRange().jingCaiDate;
    try {
      const result = await this.plan({ businessDate });
      await this.prisma.syncLog.create({
        data: {
          provider: "API_FOOTBALL", type: "ODDS_PREMATCH_PLAN", syncType: "ODDS", status: "SUCCESS",
          requestCount: 0, successCount: result.plannedRequests, failedCount: 0, apiRemaining: result.budget.dailyRemaining,
          message: JSON.stringify({
            businessDate, simulateAt: result.simulateAt, plannedNodeKeys: result.planned.map((item) => `${item.fixtureId}:${item.dueNode}`),
            plannedRequests: result.plannedRequests, externalRequests: 0, writeOddsDatabase: false,
          }),
          syncDuration: result.durationMs, recordCount: result.plannedRequests,
        },
      });
      return result;
    } catch (error) {
      this.logger.warn(`[ODDS PREMATCH PLAN] ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  }

  async plan(input: { businessDate: string; simulateAt?: string }, runtime: PlanRuntime = {}) {
    return this.planInternal(input, runtime, input.simulateAt === undefined);
  }

  /** Re-evaluates the same Planner rules for a manual Worker handoff; pending plan logs are approvals, not captures. */
  async planForExecution(input: { businessDate: string }, runtime: PlanRuntime = {}) {
    return this.planInternal(input, runtime, false);
  }

  private async planInternal(input: { businessDate: string; simulateAt?: string }, runtime: PlanRuntime, includePersistedPlan: boolean) {
    if (this.planning) throw new ServiceUnavailableException("PREMATCH planner is already running");
    this.planning = true;
    const startedAt = Date.now();
    try {
      const simulateAt = input.simulateAt ? this.parseDate(input.simulateAt) : new Date();
      const dataset = await this.loadDataset(input.businessDate, includePersistedPlan);
      const quota = runtime.quota ?? (input.simulateAt ? this.budgetGuard.simulated() : await this.budgetGuard.current());
      const capturedNodes = runtime.capturedNodes ?? dataset.cursorNodes;
      const result = this.planDataset(dataset, input.businessDate, simulateAt, quota, capturedNodes, runtime.prematchConsumed ?? 0, runtime.historicalSimulation ?? Boolean(input.simulateAt));
      return { ...result, durationMs: Date.now() - startedAt };
    } finally {
      this.planning = false;
    }
  }

  async simulateBusinessDay(businessDate: string) {
    if (this.planning) throw new ServiceUnavailableException("PREMATCH planner is already running");
    this.planning = true;
    const startedAt = Date.now();
    try {
      const window = this.time.getChinaLotteryBusinessWindow(businessDate);
      const dataset = await this.loadDataset(businessDate, false);
      const captured = new Set<string>();
      const duplicateNodes: string[] = [];
      const planned: Array<ReturnType<OddsPreMatchRequestPlanner["planDataset"]>["planned"][number] & { plannedAt: string }> = [];
      const evaluationSkips = this.emptySkips();
      let prematchConsumed = 0;
      for (let at = window.startUtc.getTime(); at <= window.endUtc.getTime(); at += FIVE_MINUTES) {
        const quota = this.budgetGuard.simulated(7500 - prematchConsumed);
        const result = this.planDataset(dataset, businessDate, new Date(at), quota, captured, prematchConsumed, true);
        for (const [key, value] of Object.entries(result.skipped)) evaluationSkips[key as keyof typeof evaluationSkips] += value;
        for (const item of result.planned) {
          const nodeKey = `${item.fixtureId}:${item.dueNode}`;
          if (captured.has(nodeKey)) duplicateNodes.push(nodeKey);
          captured.add(nodeKey);
          planned.push({ ...item, plannedAt: new Date(at).toISOString() });
          prematchConsumed += item.expectedCost;
        }
      }
      const hourly = new Map<string, number>();
      for (const item of planned) {
        const hour = item.plannedAt.slice(0, 13) + ":00:00Z";
        hourly.set(hour, (hourly.get(hour) ?? 0) + item.expectedCost);
      }
      const hourlyValues = [...hourly.values()].sort((a, b) => a - b);
      const p95Index = Math.max(0, Math.ceil(hourlyValues.length * 0.95) - 1);
      const matchedFixtures = dataset.rows.filter((row) => this.isMatched(row)).length;
      const totalDailyEstimate = 12 + 1500 + prematchConsumed + 380 + 600;
      return {
        businessDate,
        simulationStart: window.startUtc.toISOString(),
        simulationEnd: window.endUtc.toISOString(),
        simulationStepMinutes: 5,
        officialUniqueMatches: dataset.officialUniqueMatches,
        matchedFixtures,
        theoreticalMaxNodes: matchedFixtures * 6,
        plannedRequests: planned.length,
        expectedRequestCost: prematchConsumed,
        averagePerMatchedFixture: matchedFixtures ? Number((planned.length / matchedFixtures).toFixed(3)) : 0,
        maximumHourlyRequests: hourlyValues.at(-1) ?? 0,
        p95HourlyRequests: hourlyValues[p95Index] ?? 0,
        hourly: Object.fromEntries([...hourly.entries()].sort()),
        prematchBudget: ODDS_BUDGET_BUCKETS.ODDS_PREMATCH,
        prematchBudgetRemaining: ODDS_BUDGET_BUCKETS.ODDS_PREMATCH - prematchConsumed,
        prematchBudgetUsagePercent: Number((prematchConsumed / ODDS_BUDGET_BUCKETS.ODDS_PREMATCH * 100).toFixed(2)),
        duplicateNodes,
        duplicateNodeCount: duplicateNodes.length,
        plannerEvaluationSkips: evaluationSkips,
        externalRequests: 0,
        writeDatabase: false,
        bookmakerSnapshotsCreated: 0,
        totalDailyEstimate,
        proUsagePercent: Number((totalDailyEstimate / 7500 * 100).toFixed(2)),
        proSufficient: totalDailyEstimate < 7500 * 0.6,
        assumptions: { matchSync: 12, liveStatus: 1500, liveOddsFuture: 380, detailDataReserve: 600 },
        planned,
        durationMs: Date.now() - startedAt,
      };
    } finally {
      this.planning = false;
    }
  }

  private planDataset(dataset: PlannerDataset, businessDate: string, simulateAt: Date, quota: ApiQuotaState, capturedNodes: Set<string>, prematchConsumed: number, historicalSimulation: boolean) {
    const skipped = this.emptySkips();
    const potential: Array<{
      planItemId: string; matchId: number; fixtureId: string; businessDate: string; scheduledAt: string; officialCode: string; league: string; home: string; away: string;
      kickoff: string; minutesToKickoff: number; dueNode: PreMatchNode; priority: number; expectedCost: number;
    }> = [];
    let matchedMatches = 0;
    let scheduledCandidates = 0;

    for (const row of dataset.rows) {
      if (!this.isMatched(row)) { skipped.unmatched++; continue; }
      matchedMatches++;
      const fixtureId = row.entry.matchedFixtureId!;
      if (!row.match) { skipped.noFixture++; continue; }
      const minutesToKickoff = (row.match.matchTimeUTC.getTime() - simulateAt.getTime()) / MINUTE;
      const scheduledAtSimulation = historicalSimulation
        ? minutesToKickoff > 0
        : row.match.status === MatchStatus.SCHEDULED && minutesToKickoff > 0;
      if (!scheduledAtSimulation) { skipped.terminalStatus++; continue; }
      if (minutesToKickoff > 24 * 60) { skipped.tooEarly++; continue; }
      scheduledCandidates++;
      const dueNode = this.nodeFor(minutesToKickoff);
      if (!dueNode) { skipped.notDue++; continue; }
      const nodeKey = `${fixtureId}:${dueNode}`;
      if (capturedNodes.has(nodeKey)) { skipped.alreadyCaptured++; continue; }
      if (dataset.pendingNodes.has(nodeKey)) { skipped.notDue++; continue; }
      const cursor = dataset.cursorByFixture.get(fixtureId);
      if (cursor?.nextDueAt && cursor.nextDueAt > simulateAt) { skipped.notDue++; continue; }
      if (cursor?.lastRequestedAt && simulateAt.getTime() - cursor.lastRequestedAt.getTime() < FIVE_MINUTES) { skipped.notDue++; continue; }
      potential.push({
        planItemId: `${businessDate}:${fixtureId}:${dueNode}`,
        matchId: row.match.id,
        fixtureId,
        businessDate,
        scheduledAt: simulateAt.toISOString(),
        officialCode: row.entries.sort((a, b) => Number(b.marketType === "JINGCAI") - Number(a.marketType === "JINGCAI")).map((entry) => entry.officialCode).join(" / "),
        league: row.entry.leagueName,
        home: row.entry.homeTeamName,
        away: row.entry.awayTeamName,
        kickoff: row.match.matchTimeUTC.toISOString(),
        minutesToKickoff: Number(minutesToKickoff.toFixed(1)),
        dueNode,
        priority: this.priority(dueNode),
        expectedCost: 1,
      });
    }

    potential.sort((a, b) => b.priority - a.priority || a.minutesToKickoff - b.minutesToKickoff || a.fixtureId.localeCompare(b.fixtureId));
    const planned = [] as typeof potential;
    for (const item of potential) {
      const decision = this.budgetGuard.allow({ quota: { ...quota, dailyRemaining: Math.max(0, quota.dailyRemaining - planned.length) }, minutesToKickoff: item.minutesToKickoff, dueNode: item.dueNode, expectedCost: item.expectedCost, prematchConsumed: prematchConsumed + planned.length });
      if (!decision.allowed) {
        if (decision.reason === "LIMIT_REACHED") skipped.limitReached++;
        else skipped.budgetGuard++;
        continue;
      }
      planned.push(item);
    }

    return {
      businessDate,
      simulateAt: simulateAt.toISOString(),
      officialUniqueMatches: dataset.officialUniqueMatches,
      matchedMatches,
      scheduledCandidates,
      plannedRequests: planned.length,
      expectedRequestCost: planned.reduce((sum, item) => sum + item.expectedCost, 0),
      skipped,
      planned,
      bookmakerWhitelist: ["Bet365", "Pinnacle", "SBO", "Betfair"],
      marketWhitelist: ["MATCH_WINNER", "ASIAN_HANDICAP", "OVER_UNDER"],
      budget: { ...quota, prematchBucketLimit: ODDS_BUDGET_BUCKETS.ODDS_PREMATCH, prematchConsumed },
      writeDatabase: false,
      externalRequests: 0,
    };
  }

  private async loadDataset(businessDate: string, includePersistedPlan: boolean): Promise<PlannerDataset> {
    const entries = await this.prisma.officialMarketEntry.findMany({
      where: { businessDate },
      select: { id: true, marketType: true, officialCode: true, leagueName: true, homeTeamName: true, awayTeamName: true, kickoffTime: true, matchId: true, matchStatus: true, matchedFixtureId: true },
      orderBy: [{ kickoffTime: "asc" }, { officialCode: "asc" }],
    });
    const groups = new Map<string, OfficialRow[]>();
    for (const entry of entries) {
      const key = entry.matchedFixtureId ? `FIXTURE:${entry.matchedFixtureId}`
        : entry.matchId ? `MATCH:${entry.matchId}`
        : `OFFICIAL:${entry.kickoffTime.toISOString()}|${entry.homeTeamName}|${entry.awayTeamName}`;
      groups.set(key, [...(groups.get(key) ?? []), entry]);
    }
    const matchIds = [...new Set(entries.flatMap((entry) => entry.matchId == null ? [] : [entry.matchId]))];
    const matches = new Map((await this.prisma.match.findMany({
      where: { id: { in: matchIds } }, select: { id: true, status: true, matchTimeUTC: true },
    })).map((match) => [match.id, match]));
    const fixtureIds = [...new Set(entries.flatMap((entry) => entry.matchedFixtureId ? [entry.matchedFixtureId] : []))];
    const cursors = await this.prisma.oddsSyncCursorV2.findMany({
      where: { provider: "API_FOOTBALL", phase: OddsV2Phase.PRE_MATCH, fixtureId: { in: fixtureIds } },
      select: { fixtureId: true, lastRequestedAt: true, lastSuccessfulAt: true, nextDueAt: true, lastSourceUpdatedAt: true, lastResult: true },
    });
    const cursorNodes = new Set<string>();
    const pendingNodes = new Set<string>();
    const cursorByFixture = new Map<string, { lastRequestedAt: Date | null; lastSuccessfulAt: Date | null; nextDueAt: Date | null; lastSourceUpdatedAt: Date | null }>();
    for (const cursor of cursors) {
      if (!cursor.fixtureId) continue;
      cursorByFixture.set(cursor.fixtureId, {
        lastRequestedAt: cursor.lastRequestedAt,
        lastSuccessfulAt: cursor.lastSuccessfulAt,
        nextDueAt: cursor.nextDueAt,
        lastSourceUpdatedAt: cursor.lastSourceUpdatedAt,
      });
      for (const node of this.nodesFromResult(cursor.lastResult)) cursorNodes.add(`${cursor.fixtureId}:${node}`);
    }
    if (includePersistedPlan) {
      const logs = await this.prisma.syncLog.findMany({
        where: { provider: "API_FOOTBALL", type: "ODDS_PREMATCH_PLAN", message: { contains: `\"businessDate\":\"${businessDate}\"` } },
        select: { message: true }, orderBy: { createdAt: "desc" }, take: 500,
      });
      for (const log of logs) {
        try {
          const payload = JSON.parse(log.message) as { plannedNodeKeys?: string[] };
          for (const key of payload.plannedNodeKeys ?? []) pendingNodes.add(key);
        } catch { /* malformed historical log is ignored, not trusted as cursor state */ }
      }
    }
    const rows = [...groups.entries()].map(([key, group]) => {
      const entry = group.find((item) => item.matchStatus === "MATCHED" && item.matchId != null && item.matchedFixtureId != null) ?? group[0];
      return { key, entries: group, entry, match: entry.matchId == null ? null : matches.get(entry.matchId) ?? null };
    });
    return { officialUniqueMatches: rows.length, rows, cursorNodes, pendingNodes, cursorByFixture };
  }

  private isMatched(row: PlannerMatch) {
    return row.entry.matchStatus === "MATCHED" && row.entry.matchId != null && row.entry.matchedFixtureId != null;
  }

  private nodeFor(minutes: number): PreMatchNode | null {
    if (minutes <= 0 || minutes > 24 * 60) return null;
    if (minutes <= 15) return "FINAL_15M";
    if (minutes <= 90) return "NEAR_90M";
    if (minutes <= 360) return "MID_6H_OR_3H";
    if (minutes <= 540) return "MID_9H";
    if (minutes <= 720) return "MID_12H";
    return "FIRST_CAPTURED";
  }

  private priority(node: PreMatchNode) {
    return ({ FINAL_15M: 500, NEAR_90M: 400, MID_6H_OR_3H: 300, MID_9H: 250, MID_12H: 200, FIRST_CAPTURED: 100 })[node];
  }

  private nodesFromResult(value: string | null) {
    if (!value) return [] as PreMatchNode[];
    try {
      const result = JSON.parse(value) as { node?: PreMatchNode; nodeDisposition?: string };
      if (result.node && (result.nodeDisposition === "NODE_COMMITTED" || result.nodeDisposition === "NO_ODDS_OBSERVED")) return [result.node];
      return [];
    } catch { /* retain compatibility with committed legacy cursor text */ }
    if (!/(?:COMMITTED|SUCCESS|NO_ODDS_OBSERVED)/.test(value)) return [];
    const direct = /(?:NODE:)?(FIRST_CAPTURED|MID_12H|MID_9H|MID_6H_OR_3H|NEAR_90M|FINAL_15M)/g;
    return [...value.matchAll(direct)].map((match) => match[1] as PreMatchNode);
  }

  private emptySkips() {
    return { notDue: 0, tooEarly: 0, alreadyCaptured: 0, unmatched: 0, noFixture: 0, terminalStatus: 0, budgetGuard: 0, limitReached: 0 };
  }

  private parseDate(value: string) {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) throw new Error("simulateAt must be an ISO timestamp");
    return parsed;
  }
}
