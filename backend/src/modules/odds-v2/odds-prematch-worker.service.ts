import { createHash } from "node:crypto";
import { BadRequestException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { MatchStatus, OddsV2Phase, OddsV2SourceType, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { MatchTimeService } from "../match-time/match-time.service";
import { ApiFootballPreMatchOddsAdapterV2 } from "./adapters/api-football-prematch-odds.adapter-v2";
import { slug } from "./adapters/odds-v2-adapter.utils";
import { ApiFootballOddsRequestError, ApiFootballPreMatchOddsClient } from "./api-football-prematch-odds.client";
import { apiFootballQuotaWindow } from "./api-football-quota-window";
import type { OddsSnapshotV2Dto } from "./contracts/odds-v2.contract";
import { ODDS_BUDGET_BUCKETS, OddsBudgetGuard } from "./odds-budget-guard.service";
import { OddsPreMatchRequestPlanner, type PreMatchNode } from "./odds-prematch-request-planner.service";

type ExecuteInput = { businessDate: string; fixtureIds?: string[]; planItemIds?: string[] };
type PlanItem = Awaited<ReturnType<OddsPreMatchRequestPlanner["planForExecution"]>>["planned"][number];

@Injectable()
export class OddsPreMatchWorkerService {
  private executing = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly planner: OddsPreMatchRequestPlanner,
    private readonly budget: OddsBudgetGuard,
    private readonly client: ApiFootballPreMatchOddsClient,
    private readonly adapter: ApiFootballPreMatchOddsAdapterV2,
    private readonly time: MatchTimeService,
  ) {}

  async execute(input: ExecuteInput) {
    if (this.executing) throw new ServiceUnavailableException("PREMATCH Worker is already running");
    this.executing = true;
    const startedAt = Date.now();
    try {
      const quotaBefore = await this.budget.current();
      if (quotaBefore.freshness !== "CURRENT") {
        return {
          status: "QUOTA_REFRESH_REQUIRED", businessDate: input.businessDate, canaryExecuted: false,
          currentApiRemaining: quotaBefore.dailyRemaining, dailyLimit: quotaBefore.dailyLimit,
          quotaFreshness: quotaBefore.freshness, quotaObservedAt: quotaBefore.observedAt,
          actualRequestCost: 0, results: [], durationMs: Date.now() - startedAt,
        };
      }
      const ratio = quotaBefore.dailyLimit > 0 ? quotaBefore.dailyRemaining / quotaBefore.dailyLimit : 0;
      if (ratio < 0.1) {
        return {
          status: "QUOTA_TOO_LOW_FOR_CANARY", businessDate: input.businessDate, canaryExecuted: false,
          currentApiRemaining: quotaBefore.dailyRemaining, dailyLimit: quotaBefore.dailyLimit,
          remainingRatio: Number(ratio.toFixed(4)), actualRequestCost: 0, results: [], durationMs: Date.now() - startedAt,
        };
      }

      const plan = await this.planner.planForExecution({ businessDate: input.businessDate });
      const requestedFixtures = new Set(input.fixtureIds ?? []);
      const requestedPlanItems = new Set(input.planItemIds ?? []);
      const approved = plan.planned.filter((item) => requestedFixtures.has(item.fixtureId) || requestedPlanItems.has(item.planItemId));
      const requestedCount = requestedFixtures.size + requestedPlanItems.size;
      if (approved.length !== requestedCount) {
        const approvedFixtureIds = new Set(approved.map((item) => item.fixtureId));
        const approvedPlanItemIds = new Set(approved.map((item) => item.planItemId));
        const rejected = [...requestedFixtures].filter((id) => !approvedFixtureIds.has(id)).concat([...requestedPlanItems].filter((id) => !approvedPlanItemIds.has(id)));
        throw new BadRequestException({ status: "PLANNER_REJECTED", message: "Every item must be in the current Planner-approved result", rejected });
      }

      let prematchConsumed = await this.prematchConsumed(input.businessDate);
      const results: Array<Record<string, any>> = [];
      let actualRequestCost = 0;
      for (let index = 0; index < approved.length; index += 2) {
        const chunk = approved.slice(index, index + 2);
        const runnable: Array<{ item: PlanItem; reservedBefore: number }> = [];
        let reserved = 0;
        for (const item of chunk) {
          const currentQuota = await this.budget.current();
          const decision = this.budget.allow({
            quota: currentQuota, minutesToKickoff: item.minutesToKickoff, dueNode: item.dueNode,
            expectedCost: item.expectedCost, prematchConsumed: prematchConsumed + reserved,
          });
          if (!decision.allowed) {
            results.push({ planItemId: item.planItemId, fixtureId: item.fixtureId, status: "BUDGET_BLOCKED", reason: decision.reason, actualRequestCost: 0, cursorDisposition: "NOT_SUBMITTED" });
            continue;
          }
          runnable.push({ item, reservedBefore: reserved });
          reserved += item.expectedCost;
        }
        const completed = await Promise.all(runnable.map(({ item, reservedBefore }) => this.executeItem(item, prematchConsumed + reservedBefore)));
        results.push(...completed);
        const chunkCost = completed.reduce((sum, result) => sum + result.actualRequestCost, 0);
        actualRequestCost += chunkCost;
        prematchConsumed += chunkCost;
        if (completed.some((result) => ["LIMIT_REACHED", "RATE_LIMITED", "NON_RETRYABLE_CONFIG"].includes(result.status))) break;
      }
      const quotaAfter = await this.budget.current();
      const status = results.every((result) => result.status === "COMMITTED" || result.status === "REQUEST_SUCCESS_NO_ODDS") ? "SUCCESS" : "PARTIAL";
      await this.prisma.syncLog.create({ data: {
        provider: "API_FOOTBALL", type: "ODDS_PREMATCH_EXECUTE", syncType: "ODDS", status: status === "SUCCESS" ? "SUCCESS" : "FAILED",
        requestCount: actualRequestCost, successCount: results.filter((result) => result.status === "COMMITTED" || result.status === "REQUEST_SUCCESS_NO_ODDS").length,
        failedCount: results.filter((result) => !["COMMITTED", "REQUEST_SUCCESS_NO_ODDS"].includes(result.status)).length,
        apiRemaining: quotaAfter.dailyRemaining, recordCount: results.reduce((sum, result) => sum + (result.createdSnapshots ?? 0), 0),
        message: JSON.stringify({
          businessDate: input.businessDate, planItemIds: approved.map((item) => item.planItemId), actualRequestCost,
          dailyLimit: quotaAfter.dailyLimit, dailyRemaining: quotaAfter.dailyRemaining,
          minuteLimit: quotaAfter.minuteLimit, minuteRemaining: quotaAfter.minuteRemaining,
          observedAt: quotaAfter.observedAt, source: quotaAfter.source,
          quotaWindowKey: apiFootballQuotaWindow().key,
        }),
        syncDuration: Date.now() - startedAt,
      }});
      return {
        status, businessDate: input.businessDate, canaryExecuted: true,
        currentApiRemaining: quotaBefore.dailyRemaining, apiRemainingAfter: quotaAfter.dailyRemaining,
        actualRequestCost, prematchBucketLimit: ODDS_BUDGET_BUCKETS.ODDS_PREMATCH, results,
        durationMs: Date.now() - startedAt,
      };
    } finally { this.executing = false; }
  }

  private async executeItem(item: PlanItem, prematchConsumed: number): Promise<Record<string, any>> {
    const validation = await this.validatePlanItem(item);
    if (!validation.valid) return { planItemId: item.planItemId, fixtureId: item.fixtureId, status: "PLAN_STALE", reason: validation.reason, actualRequestCost: 0, cursorDisposition: "NOT_SUBMITTED" };
    const requestedAt = new Date();
    await this.markRequesting(item, validation.officialMarketEntryId!, requestedAt);
    let fetched: Awaited<ReturnType<ApiFootballPreMatchOddsClient["fetchFixture"]>>;
    try {
      fetched = await this.client.fetchFixture(item.fixtureId, async (nextFixtureRequestCost) => {
        const quota = await this.budget.current();
        return this.budget.allow({ quota, minutesToKickoff: item.minutesToKickoff, dueNode: item.dueNode, expectedCost: 1, prematchConsumed: prematchConsumed + nextFixtureRequestCost - 1 }).allowed;
      });
    }
    catch (error) {
      const typed = error instanceof ApiFootballOddsRequestError ? error : null;
      return {
        planItemId: item.planItemId, fixtureId: item.fixtureId,
        status: typed?.kind ?? "SOURCE_ERROR", error: error instanceof Error ? error.message : String(error),
        actualRequestCost: typed?.actualRequestCost ?? 0, cursorDisposition: "NOT_SUBMITTED",
      };
    }

    const capturedAt = new Date().toISOString();
    let snapshots: OddsSnapshotV2Dto[];
    try { snapshots = fetched.rows.flatMap((raw) => this.adapter.adapt(raw, item.matchId, capturedAt)); }
    catch (error) {
      return { planItemId: item.planItemId, fixtureId: item.fixtureId, status: "ADAPTER_PARSE_ERROR", error: error instanceof Error ? error.message : String(error), actualRequestCost: fetched.actualRequestCost, cursorDisposition: "NOT_SUBMITTED" };
    }
    if (snapshots.length === 0) {
      await this.commitNoOdds(item, validation.officialMarketEntryId!, requestedAt);
      return {
        planItemId: item.planItemId, fixtureId: item.fixtureId, status: "REQUEST_SUCCESS_NO_ODDS",
        actualRequestCost: fetched.actualRequestCost, pages: fetched.pages, bookmakers: [], markets: [],
        createdSnapshots: 0, createdSelections: 0, updatedLatest: 0, cursorDisposition: "NO_ODDS_OBSERVED",
      };
    }
    try {
      const persisted = await this.persist(item, validation.officialMarketEntryId!, snapshots, requestedAt);
      return {
        planItemId: item.planItemId, fixtureId: item.fixtureId, status: "COMMITTED",
        actualRequestCost: fetched.actualRequestCost, pages: fetched.pages,
        bookmakers: [...new Set(snapshots.map((snapshot) => snapshot.bookmaker!.name))],
        markets: [...new Set(snapshots.map((snapshot) => snapshot.marketKey))],
        ...persisted, cursorDisposition: "NODE_COMMITTED",
      };
    } catch (error) {
      return { planItemId: item.planItemId, fixtureId: item.fixtureId, status: "DATABASE_TRANSACTION_FAILED", error: error instanceof Error ? error.message : String(error), actualRequestCost: fetched.actualRequestCost, cursorDisposition: "NOT_SUBMITTED" };
    }
  }

  private async validatePlanItem(item: PlanItem) {
    const match = await this.prisma.match.findUnique({ where: { id: item.matchId }, select: { id: true, status: true } });
    if (!match) return { valid: false, reason: "MATCH_MISSING", officialMarketEntryId: null };
    if (match.status !== MatchStatus.SCHEDULED) return { valid: false, reason: "MATCH_NOT_SCHEDULED", officialMarketEntryId: null };
    const entry = await this.prisma.officialMarketEntry.findFirst({
      where: { businessDate: item.businessDate, matchId: item.matchId, matchStatus: "MATCHED", matchedFixtureId: item.fixtureId }, select: { id: true }, orderBy: { id: "asc" },
    });
    if (!entry) return { valid: false, reason: "OFFICIAL_MATCH_BINDING_STALE", officialMarketEntryId: null };
    return { valid: true, reason: null, officialMarketEntryId: entry.id };
  }

  private async persist(item: PlanItem, officialMarketEntryId: number, snapshots: OddsSnapshotV2Dto[], requestedAt: Date) {
    return this.prisma.$transaction(async (tx) => {
      let createdSnapshots = 0;
      let createdSelections = 0;
      let updatedLatest = 0;
      const aggregate: string[] = [];
      for (const snapshot of snapshots) {
        const bookmaker = await tx.bookmakerV2.upsert({
          where: { provider_externalBookmakerId: { provider: "API_FOOTBALL", externalBookmakerId: snapshot.bookmaker!.externalBookmakerId } },
          create: { provider: "API_FOOTBALL", externalBookmakerId: snapshot.bookmaker!.externalBookmakerId, name: snapshot.bookmaker!.name, normalizedName: snapshot.bookmaker!.normalizedName },
          update: { active: true },
        });
        const externalMarketId = snapshot.providerMarketId ?? `NAME:${slug(snapshot.providerMarketName)}`;
        const definition = await tx.oddsMarketDefinitionV2.upsert({
          where: { provider_sourceType_phase_externalMarketId: { provider: "API_FOOTBALL", sourceType: OddsV2SourceType.BOOKMAKER, phase: OddsV2Phase.PRE_MATCH, externalMarketId } },
          create: { provider: "API_FOOTBALL", sourceType: OddsV2SourceType.BOOKMAKER, phase: OddsV2Phase.PRE_MATCH, externalMarketId, externalName: snapshot.providerMarketName, marketKey: snapshot.marketKey },
          update: { active: true },
        });
        const write = await this.writeSnapshot(tx, snapshot, bookmaker.id, definition.id);
        createdSnapshots += Number(write.created);
        createdSelections += write.selectionCount;
        updatedLatest++;
        aggregate.push(`${write.identityHash}:${snapshot.payloadHash}`);
      }
      const latestSource = snapshots.flatMap((snapshot) => snapshot.sourceUpdatedAt ? [new Date(snapshot.sourceUpdatedAt)] : []).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
      const aggregateHash = this.sha256(aggregate.sort().join("|"));
      await tx.oddsSyncCursorV2.upsert({
        where: { provider_phase_subjectKey: { provider: "API_FOOTBALL", phase: OddsV2Phase.PRE_MATCH, subjectKey: `FIXTURE:${item.fixtureId}` } },
        create: { provider: "API_FOOTBALL", phase: OddsV2Phase.PRE_MATCH, subjectKey: `FIXTURE:${item.fixtureId}`, fixtureId: item.fixtureId, officialMarketEntryId, lastRequestedAt: requestedAt, lastSuccessfulAt: new Date(), lastSourceUpdatedAt: latestSource, lastPayloadHash: aggregateHash, lastResult: this.cursorResult(item.dueNode, "NODE_COMMITTED") },
        update: { fixtureId: item.fixtureId, officialMarketEntryId, lastRequestedAt: requestedAt, lastSuccessfulAt: new Date(), lastSourceUpdatedAt: latestSource, lastPayloadHash: aggregateHash, lastResult: this.cursorResult(item.dueNode, "NODE_COMMITTED") },
      });
      return { createdSnapshots, unchangedSnapshots: snapshots.length - createdSnapshots, createdSelections, updatedLatest, sourceUpdatedAtKnown: snapshots.filter((snapshot) => snapshot.sourceUpdatedAt !== null).length };
    });
  }

  private async writeSnapshot(tx: Prisma.TransactionClient, snapshot: OddsSnapshotV2Dto, bookmakerId: bigint, marketDefinitionId: bigint) {
    const identityHash = this.sha256(snapshot.identityKey);
    const current = await tx.oddsLatestV2.findUnique({ where: { identityHash } });
    const observedAt = new Date(snapshot.capturedAt);
    const sourceUpdatedAt = snapshot.sourceUpdatedAt ? new Date(snapshot.sourceUpdatedAt) : null;
    if (current?.payloadHash === snapshot.payloadHash) {
      await tx.oddsLatestV2.update({ where: { identityHash }, data: { lastSeenAt: observedAt, sourceUpdatedAt, payloadHash: snapshot.payloadHash } });
      return { created: false, selectionCount: 0, identityHash };
    }
    const created = await tx.oddsSnapshotV2.create({ data: {
      matchId: snapshot.matchId, officialMarketEntryId: null, fixtureId: snapshot.fixtureId,
      sourceType: OddsV2SourceType.BOOKMAKER, provider: "API_FOOTBALL", phase: OddsV2Phase.PRE_MATCH,
      bookmakerId, marketDefinitionId, marketKey: snapshot.marketKey, providerMarketId: snapshot.providerMarketId,
      providerMarketName: snapshot.providerMarketName, lineValue: snapshot.lineValue, lineRaw: snapshot.lineRaw,
      lineKey: snapshot.lineKey, identityHash, capturedAt: observedAt, sourceUpdatedAt,
      freshnessThresholdSecs: snapshot.freshnessThresholdSeconds, payloadHash: snapshot.payloadHash,
      selections: { create: snapshot.selections.map((selection) => ({ selectionKey: selection.selectionKey, selectionLabel: selection.selectionLabel, odds: selection.odds, handicap: selection.handicap, main: selection.main, suspended: selection.suspended })) },
    }});
    await tx.oddsLatestV2.upsert({
      where: { identityHash },
      create: { identityHash, snapshotId: created.id, lastSeenAt: observedAt, sourceUpdatedAt, payloadHash: snapshot.payloadHash },
      update: { snapshotId: created.id, lastSeenAt: observedAt, sourceUpdatedAt, payloadHash: snapshot.payloadHash },
    });
    return { created: true, selectionCount: snapshot.selections.length, identityHash };
  }

  private async markRequesting(item: PlanItem, officialMarketEntryId: number, requestedAt: Date) {
    await this.prisma.oddsSyncCursorV2.upsert({
      where: { provider_phase_subjectKey: { provider: "API_FOOTBALL", phase: OddsV2Phase.PRE_MATCH, subjectKey: `FIXTURE:${item.fixtureId}` } },
      create: { provider: "API_FOOTBALL", phase: OddsV2Phase.PRE_MATCH, subjectKey: `FIXTURE:${item.fixtureId}`, fixtureId: item.fixtureId, officialMarketEntryId, lastRequestedAt: requestedAt, lastResult: this.cursorResult(item.dueNode, "NOT_SUBMITTED", "REQUESTING") },
      update: { fixtureId: item.fixtureId, officialMarketEntryId, lastRequestedAt: requestedAt, lastResult: this.cursorResult(item.dueNode, "NOT_SUBMITTED", "REQUESTING") },
    });
  }

  private async commitNoOdds(item: PlanItem, officialMarketEntryId: number, requestedAt: Date) {
    await this.prisma.oddsSyncCursorV2.upsert({
      where: { provider_phase_subjectKey: { provider: "API_FOOTBALL", phase: OddsV2Phase.PRE_MATCH, subjectKey: `FIXTURE:${item.fixtureId}` } },
      create: { provider: "API_FOOTBALL", phase: OddsV2Phase.PRE_MATCH, subjectKey: `FIXTURE:${item.fixtureId}`, fixtureId: item.fixtureId, officialMarketEntryId, lastRequestedAt: requestedAt, lastSuccessfulAt: new Date(), lastResult: this.cursorResult(item.dueNode, "NO_ODDS_OBSERVED") },
      update: { fixtureId: item.fixtureId, officialMarketEntryId, lastRequestedAt: requestedAt, lastSuccessfulAt: new Date(), lastResult: this.cursorResult(item.dueNode, "NO_ODDS_OBSERVED") },
    });
  }

  private cursorResult(node: PreMatchNode, nodeDisposition: "NODE_COMMITTED" | "NO_ODDS_OBSERVED" | "NOT_SUBMITTED", state = nodeDisposition === "NODE_COMMITTED" || nodeDisposition === "NO_ODDS_OBSERVED" ? "COMMITTED" : "REQUESTING") {
    return JSON.stringify({ state, node, nodeDisposition, retryable: false, observedAt: new Date().toISOString() });
  }

  private async prematchConsumed(businessDate: string) {
    const window = this.time.getChinaLotteryBusinessWindow(businessDate);
    const logs = await this.prisma.syncLog.aggregate({
      where: { provider: "API_FOOTBALL", type: "ODDS_PREMATCH_EXECUTE", createdAt: { gte: window.startUtc, lt: window.endUtc } },
      _sum: { requestCount: true },
    });
    return logs._sum.requestCount ?? 0;
  }

  private sha256(value: string) { return createHash("sha256").update(value).digest("hex"); }
}
