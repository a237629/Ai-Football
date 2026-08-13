import { Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { DataFreshness, MatchStatus, SyncStatus } from "@prisma/client";
import { PrismaService } from "../../../prisma/prisma.service";
import { ProviderFactory, type ActiveProvider } from "../../data-source/provider.factory";
import { MatchTimeService } from "../../match-time/match-time.service";
import { liveStatusV2CronEnabled } from "../../../common/scheduler/scheduler-flags";

const MINUTE = 60_000;
const LIVE_INTERVAL = MINUTE;
const NEAR_KICKOFF_INTERVAL = 5 * MINUTE;
const DISTANT_INTERVAL = 30 * MINUTE;
const DEGRADED_LIVE_INTERVAL = 5 * MINUTE;
const STALE_AFTER = 2 * MINUTE;
const DEFAULT_SAFE_REMAINING = 20;
const LIVE_STATUS_V2_LOCK_KEY = 17462009;

type SyncOptions = { force?: boolean; liveOnly?: boolean; matchId?: number };
type Candidate = {
  id: number;
  status: MatchStatus;
  matchTimeUTC: Date;
  lastLiveSyncAt: Date | null;
  dataFreshness: DataFreshness;
  dataSources: Array<{ externalId: string }>;
};

@Injectable()
export class SyncLiveMatchService {
  private readonly logger = new Logger(SyncLiveMatchService.name);
  private syncing = false;
  constructor(private readonly prisma: PrismaService, private readonly factory: ProviderFactory, private readonly time: MatchTimeService) {}

  @Cron(CronExpression.EVERY_MINUTE)
  syncScheduled() {
    if (!liveStatusV2CronEnabled()) return { status: "SKIPPED", reason: "LIVE_STATUS_V2_CRON_DISABLED", externalRequests: 0 };
    return this.syncLiveMatches();
  }

  async syncLiveMatches(options: SyncOptions = {}) {
    if (this.syncing) return { status: "PARTIAL", reason: "previous_sync_running" };
    this.syncing = true;
    try {
      return await this.prisma.$transaction(async (tx) => {
        const lock = await tx.$queryRawUnsafe<Array<{ locked: boolean }>>("SELECT pg_try_advisory_xact_lock($1)::boolean AS locked", LIVE_STATUS_V2_LOCK_KEY);
        if (!lock[0]?.locked) return { status: "SKIPPED", reason: "LIVE_STATUS_V2_LOCKED", lockKey: LIVE_STATUS_V2_LOCK_KEY, externalRequests: 0 };
        return this.syncLiveMatchesLocked(options);
      }, { maxWait: 2_000, timeout: 2 * 60_000 });
    } finally { this.syncing = false; }
  }

  private async syncLiveMatchesLocked(options: SyncOptions) {
    const startedAt = Date.now();
    let active: ActiveProvider | null = null;
    try {
      active = await this.factory.getApiFootballProvider();
      const businessDate = this.time.getRange().jingCaiDate;
      const officialMatchIds = await this.officialMatchIds(businessDate);
      const candidates = await this.loadCandidates(active, officialMatchIds, options.matchId);
      await this.refreshStaleFlags(officialMatchIds);

      const limited = await this.quotaReachedToday(active);
      if (limited) return this.cachedResult(active, businessDate, candidates, limited.createdAt, startedAt);

      const latestRemaining = await this.latestRemaining(active);
      const safeRemaining = Number(process.env.API_FOOTBALL_LIVE_SAFE_REMAINING ?? DEFAULT_SAFE_REMAINING);
      const degraded = latestRemaining != null && latestRemaining < safeRemaining;
      const requested = candidates
        .filter((candidate) => this.shouldRequest(candidate, new Date(), options, degraded))
        .sort((a, b) => Number(b.status === MatchStatus.LIVE) - Number(a.status === MatchStatus.LIVE) || a.matchTimeUTC.getTime() - b.matchTimeUTC.getTime());

      if (!active.provider.getLiveMatches) throw new Error("当前Provider不支持live批量状态查询");
      let updatedMatches = 0;
      let finishedMatches = 0;
      let failedMatches = 0;
      let requestCount = 0;
      let apiRemaining = active.provider.getApiRemaining?.() ?? latestRemaining;
      let resultStatus: "SUCCESS" | "PARTIAL" | "FAILED" | "LIMIT_REACHED" = "SUCCESS";
      const errors: string[] = [];
      const observations: Array<{ matchId: number; fixtureId: string; providerStatus: string | null; providerElapsed: number | null; normalizedStatus: string | null }> = [];

      if (requested.length > 0) {
        try {
          requestCount++;
          const liveRows = await active.provider.getLiveMatches();
          apiRemaining = active.provider.getApiRemaining?.() ?? apiRemaining;
          const rowsByFixture = new Map(liveRows.map((raw) => { const normalized = active!.adapter.normalizeMatch(raw); return [normalized.id, raw] as const; }));
          const missing = requested.filter((candidate) => !rowsByFixture.has(candidate.dataSources[0].externalId));
          const reconcile = degraded && !options.force ? [] : missing;
          const requestedDates = [...new Set(reconcile.map((candidate) => this.beijingDate(candidate.matchTimeUTC)))];
          for (const date of requestedDates) {
            requestCount++;
            for (const raw of await active.provider.getTodayMatches(date)) {
              const normalized = active.adapter.normalizeMatch(raw);
              if (reconcile.some((candidate) => candidate.dataSources[0].externalId === normalized.id)) rowsByFixture.set(normalized.id, raw);
            }
            apiRemaining = active.provider.getApiRemaining?.() ?? apiRemaining;
          }
          const normalizedByFixture = new Map([...rowsByFixture.entries()].map(([fixtureId, raw]) => [fixtureId, active!.adapter.normalizeMatch(raw)] as const));
          for (const candidate of requested) {
            const normalized = normalizedByFixture.get(candidate.dataSources[0].externalId);
            const raw = rowsByFixture.get(candidate.dataSources[0].externalId) as { fixture?: { status?: { short?: string; elapsed?: number | null } } } | undefined;
            observations.push({ matchId: candidate.id, fixtureId: candidate.dataSources[0].externalId, providerStatus: raw?.fixture?.status?.short ?? null, providerElapsed: raw?.fixture?.status?.elapsed ?? null, normalizedStatus: normalized?.status ?? null });
            if (!normalized) { failedMatches++; await this.markCache(candidate.id); continue; }
            await this.prisma.match.update({
              where: { id: candidate.id },
              data: {
                status: normalized.status as MatchStatus,
                statusDetail: normalized.statusDetail,
                minute: normalized.status === "FINISHED" ? null : normalized.minute,
                homeScore: normalized.homeScore ?? 0,
                awayScore: normalized.awayScore ?? 0,
                halftimeHomeScore: normalized.halftimeHomeScore,
                halftimeAwayScore: normalized.halftimeAwayScore,
                extraTimeHomeScore: normalized.extraTimeHomeScore,
                extraTimeAwayScore: normalized.extraTimeAwayScore,
                penaltyHomeScore: normalized.penaltyHomeScore,
                penaltyAwayScore: normalized.penaltyAwayScore,
                lastLiveSyncAt: new Date(),
                dataFreshness: DataFreshness.LIVE,
              },
            });
            updatedMatches++;
            if (normalized.status === "FINISHED") finishedMatches++;
          }
        } catch (error) {
          const message = this.message(error);
          errors.push(message);
          failedMatches = requested.length;
          await this.prisma.match.updateMany({ where: { id: { in: requested.map((item) => item.id) } }, data: { dataFreshness: DataFreshness.CACHE } });
          if (this.isLimitError(error)) { resultStatus = "LIMIT_REACHED"; apiRemaining = 0; }
          else resultStatus = "FAILED";
        }
      }

      if (resultStatus === "SUCCESS" && failedMatches > 0) resultStatus = updatedMatches > 0 ? "PARTIAL" : "FAILED";
      const duration = Date.now() - startedAt;
      const logPayload = {
        businessDate,
        resultStatus,
        candidateMatches: candidates.length,
        requestedMatches: requested.length,
        updatedMatches,
        finishedMatches,
        failedMatches,
        requestCount,
        batchMode: "live=all + natural-date reconciliation",
        degraded,
        apiRemaining,
        duration,
        errors: errors.slice(0, 5),
        observations,
      };
      await this.writeLog(active, logPayload, resultStatus, requestCount, updatedMatches, failedMatches, apiRemaining, duration);
      this.logger.log(`[LIVE SYNC V2] ${JSON.stringify(logPayload)}`);
      return { status: resultStatus, ...logPayload };
    } catch (error) {
      const resultStatus = this.isLimitError(error) ? "LIMIT_REACHED" : "FAILED";
      const duration = Date.now() - startedAt;
      const message = this.message(error);
      if (active) await this.writeLog(active, { resultStatus, error: message, candidateMatches: 0, requestedMatches: 0, updatedMatches: 0, finishedMatches: 0, failedMatches: 0, duration }, resultStatus, 0, 0, 0, resultStatus === "LIMIT_REACHED" ? 0 : null, duration).catch(() => undefined);
      this.logger.error(`[LIVE SYNC V2] ${message}`);
      return { status: resultStatus, message, candidateMatches: 0, requestedMatches: 0, updatedMatches: 0, finishedMatches: 0, failedMatches: 0, duration };
    }
  }

  syncMatch(matchId: number) { return this.syncLiveMatches({ force: true, matchId }); }
  syncCurrentLive() { return this.syncLiveMatches({ force: true, liveOnly: true }); }

  private async officialMatchIds(businessDate: string) {
    const entries = await this.prisma.officialMarketEntry.findMany({ where: { businessDate, matchId: { not: null }, matchStatus: "MATCHED" }, select: { matchId: true } });
    return [...new Set(entries.map((entry) => entry.matchId).filter((id): id is number => id != null))];
  }

  private loadCandidates(active: ActiveProvider, officialMatchIds: number[], matchId?: number) {
    return this.prisma.match.findMany({
      where: {
        id: matchId == null ? { in: officialMatchIds } : matchId,
        status: { in: [MatchStatus.SCHEDULED, MatchStatus.LIVE] },
        dataSources: { some: { providerName: active.config.name } },
      },
      select: { id: true, status: true, matchTimeUTC: true, lastLiveSyncAt: true, dataFreshness: true, dataSources: { where: { providerName: active.config.name }, select: { externalId: true }, take: 1 } },
    });
  }

  private shouldRequest(candidate: Candidate, now: Date, options: SyncOptions, degraded: boolean) {
    if (!candidate.dataSources[0]) return false;
    if (options.liveOnly && candidate.status !== MatchStatus.LIVE) return false;
    if (options.force) return true;
    const elapsed = candidate.lastLiveSyncAt ? now.getTime() - candidate.lastLiveSyncAt.getTime() : Number.POSITIVE_INFINITY;
    if (candidate.status === MatchStatus.LIVE) return elapsed >= (degraded ? DEGRADED_LIVE_INTERVAL : LIVE_INTERVAL);
    if (degraded) return false;
    const untilKickoff = candidate.matchTimeUTC.getTime() - now.getTime();
    return elapsed >= (untilKickoff <= 2 * 60 * MINUTE ? NEAR_KICKOFF_INTERVAL : DISTANT_INTERVAL);
  }

  private async refreshStaleFlags(officialMatchIds: number[]) {
    const staleBefore = new Date(Date.now() - STALE_AFTER);
    await this.prisma.match.updateMany({
      where: { id: { in: officialMatchIds }, status: MatchStatus.LIVE, lastLiveSyncAt: { lt: staleBefore }, dataFreshness: { not: DataFreshness.CACHE } },
      data: { dataFreshness: DataFreshness.STALE },
    });
  }

  private markCache(matchId: number) { return this.prisma.match.update({ where: { id: matchId }, data: { dataFreshness: DataFreshness.CACHE } }); }

  private beijingDate(value: Date) { return new Date(value.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10); }

  private async quotaReachedToday(active: ActiveProvider) {
    const range = this.time.getRange();
    return this.prisma.syncLog.findFirst({ where: { providerId: active.config.id, syncType: "LIVE", status: "LIMIT_REACHED", createdAt: { gte: range.startUTC, lt: range.endUTC } }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  }

  private async latestRemaining(active: ActiveProvider) {
    const range = this.time.getRange();
    const log = await this.prisma.syncLog.findFirst({ where: { providerId: active.config.id, apiRemaining: { not: null }, createdAt: { gte: range.startUTC, lt: range.endUTC } }, orderBy: { createdAt: "desc" }, select: { apiRemaining: true } });
    return log?.apiRemaining ?? null;
  }

  private async cachedResult(active: ActiveProvider, businessDate: string, candidates: Candidate[], limitedAt: Date, startedAt: number) {
    const liveIds = candidates.filter((item) => item.status === MatchStatus.LIVE).map((item) => item.id);
    if (liveIds.length) await this.prisma.match.updateMany({ where: { id: { in: liveIds } }, data: { dataFreshness: DataFreshness.CACHE } });
    const duration = Date.now() - startedAt;
    const payload = { businessDate, resultStatus: "LIMIT_REACHED", candidateMatches: candidates.length, requestedMatches: 0, updatedMatches: 0, finishedMatches: 0, failedMatches: 0, requestCount: 0, apiRemaining: 0, duration, limitedAt: limitedAt.toISOString() };
    await this.writeLog(active, payload, "LIMIT_REACHED", 0, 0, 0, 0, duration);
    return { status: "LIMIT_REACHED", ...payload, statusWarning: "数据更新暂停" };
  }

  private writeLog(active: ActiveProvider, payload: object, result: "SUCCESS" | "PARTIAL" | "FAILED" | "LIMIT_REACHED", requests: number, updated: number, failed: number, apiRemaining: number | null, duration: number) {
    const status: SyncStatus = result === "LIMIT_REACHED" ? SyncStatus.LIMIT_REACHED : result === "FAILED" ? SyncStatus.FAILED : SyncStatus.SUCCESS;
    return this.prisma.syncLog.create({ data: { provider: active.config.name, providerId: active.config.id, type: "LIVE_STATUS_V2", syncType: "LIVE", status, requestCount: requests, successCount: updated, failedCount: failed, apiRemaining, message: JSON.stringify(payload), syncDuration: duration, recordCount: updated } });
  }

  private isLimitError(error: unknown) { return /429|request limit|quota|exhausted|limit_reached/i.test(this.message(error)); }
  private message(error: unknown) { return error instanceof Error ? error.message : String(error); }
}
