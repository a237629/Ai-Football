import { Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { MatchStatus, SyncStatus } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { MatchTimeService } from "../match-time/match-time.service";
import { OfficialMarketSyncService } from "../official-match/official-market-sync.service";
import { SportteryOddsWriterService } from "./sporttery-odds-writer.service";
import { sportteryOddsCronEnabled } from "../../common/scheduler/scheduler-flags";

const MINUTE = 60_000;
const SPORTTERY_ODDS_LOCK_KEY = 17_462_007;

type RunOptions = {
  businessDate?: string;
  now?: Date;
  force?: boolean;
  lockAcquired?: boolean;
};

@Injectable()
export class SportteryOddsSchedulerService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SportteryOddsSchedulerService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly time: MatchTimeService,
    private readonly officialSync: OfficialMarketSyncService,
    private readonly writer: SportteryOddsWriterService,
  ) {}

  onApplicationBootstrap() {
    if (!sportteryOddsCronEnabled()) return;
    setTimeout(() => void this.run({ force: true }).catch((error) => this.logger.error(`Startup odds recovery failed: ${String(error)}`)), 2_000);
  }

  @Cron("0 */10 * * * *", { timeZone: "Asia/Shanghai" })
  async runScheduled() {
    if (!sportteryOddsCronEnabled()) {
      const result = { status: "SPORTTERY_ODDS_CRON_DISABLED_SAFE", externalRequests: 0, requestCost: 0 };
      await this.writeSupervisorLog(result);
      return result;
    }
    return this.run();
  }

  async run(options: RunOptions = {}): Promise<any> {
    const businessDate = options.businessDate ?? this.time.getRange().jingCaiDate;
    if (!options.lockAcquired) {
      const jingcai = await this.prisma.officialMarketEntry.count({ where: { businessDate, marketType: "JINGCAI" } });
      if (jingcai === 0) return this.safeResult(businessDate, "NO_JINGCAI_MARKETS");
      return this.prisma.$transaction(async (tx) => {
        const lock = await tx.$queryRawUnsafe<Array<{ locked: boolean }>>("SELECT pg_try_advisory_xact_lock($1)::boolean AS locked", SPORTTERY_ODDS_LOCK_KEY);
        if (!lock[0]?.locked) return this.safeResult(businessDate, "SKIPPED_LOCKED");
        return this.run({ ...options, businessDate, lockAcquired: true });
      }, { maxWait: 2_000, timeout: 60_000 });
    }
    if (this.running) return { status: "IN_PROGRESS", reason: "MUTEX_LOCKED", externalRequests: 0 };
    this.running = true;
    const startedAt = Date.now();
    const now = options.now ?? new Date();
    try {
      const decision = await this.scheduleDecision(businessDate, now);
      if (!options.force && !decision.due) {
        return { businessDate, status: "SKIPPED", reason: decision.reason, intervalMinutes: decision.intervalMinutes, externalRequests: 0 };
      }
      if (decision.knownMatches === 0) {
        return { businessDate, status: "SKIPPED", reason: "NO_JINGCAI_EVENTS", intervalMinutes: null, externalRequests: 0 };
      }

      // One provider call obtains the complete Sporttery football feed. The
      // official snapshot is persisted before the V2 writer reads it.
      const official = await this.officialSync.syncJingcai(businessDate);
      const fetchedAt = new Date();
      if (!String(official.sourceStatus).startsWith("SOURCE_OK")) {
        const payload = {
          businessDate, fetchedAt: fetchedAt.toISOString(), feedMatches: official.official,
          hadAvailable: 0, hhadAvailable: 0, createdSnapshots: 0, unchangedSnapshots: 0,
          updatedLatest: 0, sourceStatus: "SOURCE_ERROR", preservedLatest: true,
          sourceMessage: official.message ?? null, duration: Date.now() - startedAt,
        };
        await this.writeLog(payload, SyncStatus.FAILED);
        return { status: "SOURCE_ERROR", ...payload, externalRequests: 1 };
      }

      const write = await this.writer.sync(businessDate);
      const payload = {
        businessDate,
        resultStatus: write.status === "SUCCESS" ? "CURRENT_DAY_SPORTTERY_ODDS_SUCCESS" : write.status,
        fetchedAt: write.sourceSnapshotFetchedAt ?? fetchedAt.toISOString(),
        feedMatches: write.officialFeedMatches,
        hadAvailable: write.hadAvailable,
        hhadAvailable: write.hhadAvailable,
        createdSnapshots: write.createdSnapshots,
        unchangedSnapshots: write.unchangedSnapshots,
        sourceRows: Object.values(write.rawCoverage ?? {}).reduce((sum: number, row: any) => sum + Number(row.sourceRows ?? 0), 0),
        changedMarkets: write.createdSnapshots,
        unchangedMarkets: write.unchangedSnapshots,
        updatedLatest: write.updatedLatest,
        sourceStatus: write.status === "SUCCESS" ? "SOURCE_OK" : write.status,
        duration: Date.now() - startedAt,
      };
      await this.writeLog(payload, write.status === "SOURCE_PARSE_ERROR" || write.status === "SOURCE_NO_DATA" ? SyncStatus.FAILED : SyncStatus.SUCCESS);
      this.logger.log(`[SPORTTERY ODDS V2] ${JSON.stringify(payload)}`);
      return { status: write.status === "SUCCESS" ? "CURRENT_DAY_SPORTTERY_ODDS_SUCCESS" : write.status, ...payload, intervalMinutes: decision.intervalMinutes, externalRequests: 1, requestCost: 1 };
    } catch (error) {
      const payload = {
        businessDate, fetchedAt: new Date().toISOString(), feedMatches: 0, hadAvailable: 0,
        hhadAvailable: 0, createdSnapshots: 0, unchangedSnapshots: 0, updatedLatest: 0,
        sourceStatus: "SOURCE_ERROR", preservedLatest: true,
        sourceMessage: error instanceof Error ? error.message : String(error), duration: Date.now() - startedAt,
      };
      await this.writeLog(payload, SyncStatus.FAILED).catch(() => undefined);
      this.logger.error(`[SPORTTERY ODDS V2] ${payload.sourceMessage}`);
      return { status: "SOURCE_ERROR", ...payload, externalRequests: 1 };
    } finally {
      this.running = false;
    }
  }

  async scheduleDecision(businessDate: string, now = new Date()) {
    const entries = await this.prisma.officialMarketEntry.findMany({
      where: { businessDate, marketType: "JINGCAI" },
      select: { matchId: true, kickoffTime: true, saleStopTime: true, playTypes: true },
    });
    if (entries.length === 0) return { due: false, reason: "NO_JINGCAI_EVENTS", intervalMinutes: null, knownMatches: 0 };
    const matchIds = [...new Set(entries.flatMap((entry) => entry.matchId == null ? [] : [entry.matchId]))];
    const statuses = new Map((await this.prisma.match.findMany({
      where: { id: { in: matchIds } }, select: { id: true, status: true },
    })).map((match) => [match.id, match.status]));
    const active = entries.filter((entry) => {
      if (entry.kickoffTime <= now) return false;
      if (entry.saleStopTime && entry.saleStopTime <= now) return false;
      if (!entry.playTypes.some((play) => play === "HAD" || play === "HAD_HANDICAP")) return false;
      const status = entry.matchId == null ? null : statuses.get(entry.matchId);
      return status == null || status === MatchStatus.SCHEDULED;
    });
    if (active.length === 0) return { due: false, reason: "ALL_STARTED_OR_OFF_SALE", intervalMinutes: 60, knownMatches: entries.length };
    const minutesToNearest = Math.max(0, Math.min(...active.map((entry) => entry.kickoffTime.getTime() - now.getTime())) / MINUTE);
    const intervalMinutes = 10;
    const latest = await this.prisma.syncLog.findFirst({
      where: { provider: "SPORTTERY", type: "SPORTTERY_ODDS_V2", message: { contains: `\"businessDate\":\"${businessDate}\"` } },
      orderBy: { createdAt: "desc" }, select: { createdAt: true },
    });
    const elapsed = latest ? now.getTime() - latest.createdAt.getTime() : Number.POSITIVE_INFINITY;
    return {
      due: elapsed >= intervalMinutes * MINUTE,
      reason: elapsed >= intervalMinutes * MINUTE ? "DUE" : "NOT_DUE",
      intervalMinutes,
      knownMatches: entries.length,
      activeMatches: active.length,
      minutesToNearest: Number(minutesToNearest.toFixed(1)),
      lastAttemptAt: latest?.createdAt.toISOString() ?? null,
    };
  }

  private writeLog(payload: Record<string, unknown>, status: SyncStatus) {
    return this.prisma.syncLog.create({
      data: {
        provider: "SPORTTERY", type: "SPORTTERY_ODDS_V2", syncType: "ODDS", status,
        requestCount: payload.sourceStatus === "SOURCE_ERROR" ? 1 : 1,
        successCount: Number(payload.updatedLatest ?? 0),
        failedCount: status === SyncStatus.FAILED ? 1 : 0,
        message: JSON.stringify(payload), syncDuration: Number(payload.duration ?? 0),
        recordCount: Number(payload.createdSnapshots ?? 0),
      },
    });
  }

  async status() {
    const businessDate = this.time.getRange().jingCaiDate;
    const [latest, decision] = await Promise.all([
      this.prisma.syncLog.findFirst({ where: { provider: "SPORTTERY", type: { in: ["SPORTTERY_ODDS_V2", "SPORTTERY_ODDS_CRON_SUPERVISOR"] } }, orderBy: { createdAt: "desc" } }),
      this.scheduleDecision(businessDate).catch(() => null),
    ]);
    return { enabled: sportteryOddsCronEnabled(), businessDate, ingestionPrerequisite: "OFFICIAL_JC_ENTRIES", advisoryLockKey: SPORTTERY_ODDS_LOCK_KEY, supervisorCron: "*/10 * * * *", latestTick: latest ? { at: latest.createdAt.toISOString(), type: latest.type, requestCost: latest.requestCount, payload: this.parse(latest.message) } : null, decision };
  }

  private async safeResult(businessDate: string, status: string) { const result = { businessDate, status, externalRequests: 0, requestCost: 0 }; await this.writeSupervisorLog(result); return result; }
  private writeSupervisorLog(payload: Record<string, unknown>) { return this.prisma.syncLog.create({ data: { provider: "SPORTTERY", type: "SPORTTERY_ODDS_CRON_SUPERVISOR", syncType: "ODDS", status: SyncStatus.SUCCESS, requestCount: 0, successCount: 0, failedCount: 0, recordCount: 0, syncDuration: 0, message: JSON.stringify(payload) } }); }
  private parse(value: string) { try { return JSON.parse(value) as Record<string, unknown>; } catch { return {}; } }
}
