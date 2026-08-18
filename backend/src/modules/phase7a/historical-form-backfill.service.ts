import { BadRequestException, Injectable } from "@nestjs/common";
import { MatchStatus, Prisma, SyncStatus, SyncType } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { ProviderFactory } from "../data-source/provider.factory";
import { MatchTimeService } from "../match-time/match-time.service";
import { ApiFootballQuotaRefreshService } from "../odds-v2/api-football-quota-refresh.service";
import { OddsBudgetGuard } from "../odds-v2/odds-budget-guard.service";
import { HISTORICAL_OPPONENT_EVIDENCE, providerBackedCanonicalName } from "./historical-opponent-identity";

const HISTORICAL_FORM_LOCK_KEY = 17462008;
const HISTORICAL_FORM_REQUEST_BUDGET = 20;
const TARGET_FORM_SAMPLE = 5;
const PROVIDER = "API_FOOTBALL";

@Injectable()
export class HistoricalFormBackfillService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly time: MatchTimeService,
    private readonly factory: ProviderFactory,
    private readonly budget: OddsBudgetGuard,
    private readonly quotaRefresh: ApiFootballQuotaRefreshService,
  ) {}

  async plan(businessDate?: string, generatedAt = new Date()) {
    const date = businessDate ?? this.time.getRange().jingCaiDate;
    this.time.getChinaLotteryBusinessWindow(date);
    const entries = await this.entries(date);
    const teamIds = [...new Set(entries.flatMap((entry) => entry.match ? [entry.match.homeTeamId, entry.match.awayTeamId] : []))];
    const sources = await this.prisma.teamDataSource.findMany({
      where: { teamId: { in: teamIds }, providerName: PROVIDER, verified: true },
      include: { team: true }, orderBy: { teamId: "asc" },
    });
    const previous = await this.completedTeams(date);
    const consumedRequests = await this.consumedRequests(date);
    const teams = [];
    for (const source of sources) {
      const rows = await this.prisma.match.findMany({
        where: { status: MatchStatus.FINISHED, matchTimeUTC: { lt: generatedAt }, OR: [{ homeTeamId: source.teamId }, { awayTeamId: source.teamId }] },
        orderBy: { matchTimeUTC: "desc" }, take: TARGET_FORM_SAMPLE, select: { id: true, matchTimeUTC: true },
      });
      const exhausted = previous.has(source.teamId);
      teams.push({
        canonicalTeamId: source.teamId, canonicalTeamName: source.team.name, providerTeamId: source.externalId,
        provider: source.providerName, teamDataSourceVerified: source.verified,
        currentFinishedCount: await this.prisma.match.count({ where: { status: MatchStatus.FINISHED, OR: [{ homeTeamId: source.teamId }, { awayTeamId: source.teamId }] } }),
        lastFinishedAt: rows[0]?.matchTimeUTC.toISOString() ?? null, availableBeforeGeneratedAt: rows.length,
        recentFiveCount: rows.length, enoughHistory: rows.length >= TARGET_FORM_SAMPLE, previousBackfillCompleted: exhausted,
        needsBackfill: rows.length < TARGET_FORM_SAMPLE && !exhausted,
      });
    }
    const mapped = new Set(sources.map((source) => source.teamId));
    const mappingMissing = entries.flatMap((entry) => entry.match ? [
      { canonicalTeamId: entry.match.homeTeamId, canonicalTeamName: entry.match.homeTeam.name },
      { canonicalTeamId: entry.match.awayTeamId, canonicalTeamName: entry.match.awayTeam.name },
    ] : []).filter((team, index, all) => !mapped.has(team.canonicalTeamId) && all.findIndex((row) => row.canonicalTeamId === team.canonicalTeamId) === index);
    const needBackfill = teams.filter((team) => team.needsBackfill);
    const quota = await this.budget.current();
    return {
      status: needBackfill.length ? "BACKFILL_REQUIRED" : "HISTORY_SUFFICIENT_OR_ATTEMPTED", businessDate: date,
      generatedAt: generatedAt.toISOString(), matchedJingcaiMatches: entries.length, involvedTeams: teamIds.length,
      eligibleTeams: teams.length, alreadyEnoughHistory: teams.filter((team) => team.enoughHistory).length,
      previouslyCompleted: teams.filter((team) => team.previousBackfillCompleted).length,
      needBackfill: needBackfill.length, estimatedRequests: needBackfill.length, hardBudget: HISTORICAL_FORM_REQUEST_BUDGET,
      consumedRequests, remainingRequestBudget: Math.max(0, HISTORICAL_FORM_REQUEST_BUDGET - consumedRequests),
      quotaRemaining: quota.dailyRemaining, quotaFreshness: quota.freshness, quotaObservedAt: quota.observedAt,
      mappingMissing, teams, externalApiRequests: 0,
    };
  }

  async run(businessDate?: string) {
    const dryPlan = await this.plan(businessDate);
    if (dryPlan.estimatedRequests > dryPlan.remainingRequestBudget) return { status: "BUDGET_EXCEEDED", dryPlan, externalApiRequests: 0 };
    return this.prisma.$transaction(async (tx) => {
      const lock = await tx.$queryRawUnsafe<Array<{ locked: boolean }>>("SELECT pg_try_advisory_xact_lock($1)::boolean AS locked", HISTORICAL_FORM_LOCK_KEY);
      if (!lock[0]?.locked) return { status: "SKIPPED_LOCKED", lockKey: HISTORICAL_FORM_LOCK_KEY, dryPlan, externalApiRequests: 0 };
      return this.runLocked(dryPlan);
    }, { maxWait: 2_000, timeout: 5 * 60_000 });
  }

  async rawReplayAvailability(businessDate?: string) {
    const date = businessDate ?? this.time.getRange().jingCaiDate;
    this.time.getChinaLotteryBusinessWindow(date);
    const logs = await this.prisma.syncLog.findMany({
      where: { type: "PHASE7E_HISTORICAL_FORM_BACKFILL", message: { contains: `\"businessDate\":\"${date}\"` } },
      orderBy: { id: "asc" }, select: { id: true, requestCount: true, message: true },
    });
    const sourceLogIds: number[] = [];
    let persistedRawRows = 0;
    for (const log of logs) {
      try {
        const payload = JSON.parse(log.message) as { rawReplay?: unknown[] };
        if (Array.isArray(payload.rawReplay) && payload.rawReplay.length > 0) {
          sourceLogIds.push(log.id); persistedRawRows += payload.rawReplay.length;
        }
      } catch {}
    }
    const consumed = logs.reduce((sum, log) => sum + log.requestCount, 0);
    return {
      status: persistedRawRows > 0 ? "RAW_REPLAY_AVAILABLE" : "RAW_REPLAY_NOT_AVAILABLE",
      phaseStatus: persistedRawRows > 0 ? null : "PHASE7E1_WAITING_FOR_BUDGET_RESET",
      businessDate: date, sourceLogIds, persistedRawRows, historicalRequestsConsumed: consumed,
      remainingRequestBudget: Math.max(0, HISTORICAL_FORM_REQUEST_BUDGET - consumed), externalApiRequests: 0,
    };
  }

  private async runLocked(dryPlan: Awaited<ReturnType<HistoricalFormBackfillService["plan"]>>) {
    const startedAt = new Date();
    let quota = await this.budget.current();
    let quotaRefreshRequests = 0;
    if (quota.freshness !== "CURRENT") {
      try { await this.quotaRefresh.refresh(); quotaRefreshRequests = 1; } catch {
        return { status: quota.freshness, dryPlan, quota, externalApiRequests: 0 };
      }
      quota = await this.budget.current();
    }
    const expected = dryPlan.estimatedRequests + quotaRefreshRequests;
    if (quota.freshness !== "CURRENT") return { status: quota.freshness, dryPlan, quota, externalApiRequests: quotaRefreshRequests };
    if (expected > dryPlan.remainingRequestBudget || quota.limitReached || quota.dailyRemaining < dryPlan.estimatedRequests || (quota.minuteRemaining != null && quota.minuteRemaining < dryPlan.estimatedRequests)) {
      return { status: "BUDGET_GUARD", dryPlan, quota, externalApiRequests: quotaRefreshRequests };
    }
    const active = await this.factory.getApiFootballProvider();
    if (!active.provider.getFinishedMatchesByTeam) throw new BadRequestException("API_FOOTBALL_TEAM_HISTORY_CAPABILITY_MISSING");
    const beforeRequests = active.provider.getRequestCount?.() ?? 0;
    const rawByFixture = new Map<string, unknown>();
    let rawFixtures = 0;
    let finishedFixtures = 0;
    const teamResults: Array<{ teamId: number; providerTeamId: string; rawFixtures: number; acceptedFinished: number; status: string }> = [];
    for (const team of dryPlan.teams.filter((item) => item.needsBackfill)) {
      const used = (active.provider.getRequestCount?.() ?? beforeRequests) - beforeRequests;
      if (used + quotaRefreshRequests >= HISTORICAL_FORM_REQUEST_BUDGET) break;
      try {
        const rows = await active.provider.getFinishedMatchesByTeam(team.providerTeamId, TARGET_FORM_SAMPLE);
        rawFixtures += rows.length;
        let accepted = 0;
        for (const raw of rows) {
          const normalized = active.adapter.normalizeMatch(raw);
          if (normalized.status !== MatchStatus.FINISHED || normalized.startTime >= startedAt) continue;
          finishedFixtures += 1; accepted += 1; rawByFixture.set(normalized.id, raw);
        }
        teamResults.push({ teamId: team.canonicalTeamId, providerTeamId: team.providerTeamId, rawFixtures: rows.length, acceptedFinished: accepted, status: "COMPLETED" });
      } catch (error) {
        teamResults.push({ teamId: team.canonicalTeamId, providerTeamId: team.providerTeamId, rawFixtures: 0, acceptedFinished: 0, status: `FAILED:${error instanceof Error ? error.message : String(error)}` });
      }
    }

    const teamCache = new Map<string, number>();
    let createdMatches = 0, updatedMatches = 0, createdDataSources = 0, existingFixtures = 0, unsafeTeamMappings = 0;
    for (const [fixtureId, raw] of rawByFixture) {
      const item = active.adapter.normalizeMatch(raw);
      if (item.status !== MatchStatus.FINISHED || item.startTime >= startedAt) continue;
      const homeTeamId = await this.providerTeam(item.homeTeam, teamCache);
      const awayTeamId = await this.providerTeam(item.awayTeam, teamCache);
      if (!homeTeamId || !awayTeamId) { unsafeTeamMappings += 1; continue; }
      const source = await this.prisma.dataSource.findUnique({ where: { providerName_externalId: { providerName: active.config.name, externalId: fixtureId } }, include: { match: true } });
      const data = {
        league: item.league, leagueId: item.leagueId, competitionId: item.leagueId, competitionCategory: item.league,
        competitionNameZh: item.leagueNameZh ?? item.league, leagueNameZh: item.leagueNameZh ?? item.league,
        homeTeamNameZh: item.homeTeamNameZh ?? item.homeTeam.name, awayTeamNameZh: item.awayTeamNameZh ?? item.awayTeam.name,
        homeTeamLogo: item.homeTeam.logo ?? null, awayTeamLogo: item.awayTeam.logo ?? null,
        homeTeamId, awayTeamId, matchTimeUTC: item.startTime, status: MatchStatus.FINISHED,
        statusDetail: item.statusDetail, homeScore: item.homeScore, awayScore: item.awayScore,
        halftimeHomeScore: item.halftimeHomeScore, halftimeAwayScore: item.halftimeAwayScore,
        extraTimeHomeScore: item.extraTimeHomeScore, extraTimeAwayScore: item.extraTimeAwayScore,
        penaltyHomeScore: item.penaltyHomeScore, penaltyAwayScore: item.penaltyAwayScore,
      };
      let match;
      if (source) { match = await this.prisma.match.update({ where: { id: source.matchId }, data }); updatedMatches += 1; existingFixtures += 1; }
      else {
        match = await this.prisma.match.create({ data }); createdMatches += 1;
        await this.prisma.dataSource.create({ data: { matchId: match.id, providerName: active.config.name, externalId: fixtureId } });
        createdDataSources += 1;
      }
    }
    const providerRequests = (active.provider.getRequestCount?.() ?? beforeRequests) - beforeRequests;
    const requestCost = quotaRefreshRequests + providerRequests;
    const apiRemaining = active.provider.getApiRemaining?.() ?? null;
    if (apiRemaining != null) this.budget.observeResponse({ "x-ratelimit-requests-limit": quota.dailyLimit, "x-ratelimit-requests-remaining": apiRemaining, "x-ratelimit-limit": quota.minuteLimit ?? undefined, "x-ratelimit-remaining": quota.minuteRemaining ?? undefined });
    const after = await this.plan(dryPlan.businessDate, startedAt);
    const result = {
      status: teamResults.some((row) => row.status.startsWith("FAILED")) || unsafeTeamMappings > 0 ? "PARTIAL" : "SUCCESS",
      businessDate: dryPlan.businessDate, generatedAt: startedAt.toISOString(), lockKey: HISTORICAL_FORM_LOCK_KEY,
      dryPlan, apiRequests: providerRequests, quotaRefreshRequests, requestCost, teamsProcessed: teamResults.length,
      rawFixtures, finishedFixtures, dedupedFixtures: rawByFixture.size,
      rawReplay: [...rawByFixture.values()], rawReplaySchema: "API_FOOTBALL_RAW_FIXTURE_V1",
      createdMatches, updatedMatches,
      createdDataSources, existingFixtures, unsafeTeamMappings, teamResults, recentFormAfter: after.teams,
      lookAheadRule: "historicalFixture.kickoff < generatedAt", externalApiRequests: requestCost,
    };
    await this.prisma.syncLog.create({ data: {
      provider: PROVIDER, providerId: active.config.id, type: "PHASE7E_HISTORICAL_FORM_BACKFILL", syncType: SyncType.MATCH,
      status: result.status === "SUCCESS" ? SyncStatus.SUCCESS : SyncStatus.FAILED, requestCount: requestCost,
      successCount: teamResults.filter((row) => row.status === "COMPLETED").length,
      failedCount: teamResults.filter((row) => row.status !== "COMPLETED").length,
      apiRemaining, message: JSON.stringify(result), syncDuration: Date.now() - startedAt.getTime(), recordCount: createdMatches,
    } });
    return result;
  }

  private async providerTeam(team: { id?: string; teamId?: string; name: string; country: string; logo?: string; logoUrl?: string }, cache: Map<string, number>) {
    const externalId = String(team.id ?? team.teamId ?? "");
    if (!externalId) return null;
    if (cache.has(externalId)) return cache.get(externalId)!;
    const source = await this.prisma.teamDataSource.findUnique({ where: { providerName_externalId: { providerName: PROVIDER, externalId } } });
    if (source) { cache.set(externalId, source.teamId); return source.teamId; }
    try {
      const sameName = await this.prisma.team.findUnique({ where: { name: team.name }, select: { id: true } });
      const name = providerBackedCanonicalName(team.name, externalId, Boolean(sameName));
      const created = await this.prisma.team.create({ data: { name, country: team.country, logo: team.logo, logoUrl: team.logoUrl ?? team.logo } });
      await this.prisma.teamDataSource.create({ data: { teamId: created.id, providerName: PROVIDER, externalId, verified: true, evidenceType: HISTORICAL_OPPONENT_EVIDENCE, evidence: sameName ? `POSSIBLE_TEAM_MERGE_REVIEW existingTeamId=${sameName.id}; API-Football historical fixture participant` : "API-Football historical fixture participant payload" } });
      cache.set(externalId, created.id); return created.id;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return null;
      throw error;
    }
  }

  private entries(businessDate: string) {
    return this.prisma.officialMarketEntry.findMany({
      where: { businessDate, marketType: "JINGCAI", matchId: { not: null } },
      include: { match: { include: { homeTeam: true, awayTeam: true } } }, orderBy: { officialCode: "asc" },
    });
  }

  private async completedTeams(businessDate: string) {
    const logs = await this.prisma.syncLog.findMany({ where: { type: "PHASE7E_HISTORICAL_FORM_BACKFILL", message: { contains: `\"businessDate\":\"${businessDate}\"` } }, select: { message: true } });
    const result = new Set<number>();
    for (const log of logs) {
      try {
        const payload = JSON.parse(log.message) as { teamResults?: Array<{ teamId: number; status: string; acceptedFinished: number }> };
        for (const team of payload.teamResults ?? []) if (team.status === "COMPLETED" && team.acceptedFinished < TARGET_FORM_SAMPLE) result.add(team.teamId);
      } catch {}
    }
    return result;
  }

  private async consumedRequests(businessDate: string) {
    const sum = await this.prisma.syncLog.aggregate({ where: { type: "PHASE7E_HISTORICAL_FORM_BACKFILL", message: { contains: `\"businessDate\":\"${businessDate}\"` } }, _sum: { requestCount: true } });
    return sum._sum.requestCount ?? 0;
  }
}
