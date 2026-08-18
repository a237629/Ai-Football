import { Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { SyncStatus, SyncType } from "@prisma/client";
import { teamAvailabilityCronEnabled, teamStandingsCronEnabled } from "../../common/scheduler/scheduler-flags";
import { PrismaService } from "../../prisma/prisma.service";
import { isBusinessDayReady } from "../../common/bootstrap/business-day-bootstrap-state";
import { ProviderFactory } from "../data-source/provider.factory";
import { MatchTimeService } from "../match-time/match-time.service";
import { ApiFootballQuotaRefreshService } from "../odds-v2/api-football-quota-refresh.service";
import { OddsBudgetGuard, type ApiQuotaState } from "../odds-v2/odds-budget-guard.service";
import { apiFootballQuotaWindow } from "../odds-v2/api-football-quota-window";
import { TeamIntelligenceAvailabilityPlanner } from "./team-intelligence-availability-planner";
import {
  PREMATCH_LOCK_KEY,
  TEAM_AVAILABILITY_LOCK_KEY,
  TEAM_AVAILABILITY_SUPERVISOR_CRON,
  TEAM_INTELLIGENCE_CONCURRENCY,
  TEAM_INTELLIGENCE_MAX_RPS,
  TEAM_INTELLIGENCE_QUOTA_MIN_RATIO,
  TEAM_INTELLIGENCE_QUOTA_REFRESH_COOLDOWN_MS,
  TEAM_STANDINGS_LOCK_KEY,
  TEAM_STANDINGS_SUPERVISOR_CRON,
  teamIntelligenceBusinessDateOverride,
  teamIntelligenceDailyBudget,
  teamIntelligenceNow,
  teamStandingsBeijingTime,
} from "./team-intelligence-scheduler.config";
import { TeamIntelligenceSyncService } from "./team-intelligence-sync.service";

type SchedulerKind = "STANDINGS" | "AVAILABILITY";

@Injectable()
export class TeamIntelligenceSchedulerService {
  private readonly logger = new Logger(TeamIntelligenceSchedulerService.name);
  private standingsRunning = false;
  private availabilityRunning = false;
  private externalRunning = false;
  private lastStandingsTickAt: string | null = null;
  private lastAvailabilityTickAt: string | null = null;
  private lastStandingsTickStatus = "NOT_STARTED";
  private lastAvailabilityTickStatus = "NOT_STARTED";
  private schedulerExternalRequestsSinceStart = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly time: MatchTimeService,
    private readonly providerFactory: ProviderFactory,
    private readonly budget: OddsBudgetGuard,
    private readonly quotaRefresh: ApiFootballQuotaRefreshService,
    private readonly sync: TeamIntelligenceSyncService,
    private readonly availabilityPlanner: TeamIntelligenceAvailabilityPlanner,
  ) {}

  @Cron(TEAM_STANDINGS_SUPERVISOR_CRON, { timeZone: "Asia/Shanghai" })
  async runStandingsScheduled() {
    this.lastStandingsTickAt = new Date().toISOString();
    if (!teamStandingsCronEnabled()) return this.tick("STANDINGS", "TEAM_INTELLIGENCE_CRON_DISABLED_SAFE");
    if (!(await isBusinessDayReady(this.prisma, this.businessDate()))) return this.tick("STANDINGS", "WAITING_FOR_DAILY_BOOTSTRAP");
    if (!this.standingsTimeDue(teamIntelligenceNow())) return this.tick("STANDINGS", "WAITING_DAILY_WINDOW");
    if (this.standingsRunning || this.externalRunning) return this.tick("STANDINGS", "SKIPPED_LOCKED");
    if (await this.lockHeld(PREMATCH_LOCK_KEY)) return this.tick("STANDINGS", "SKIPPED_PREMATCH_PRIORITY");
    if (teamAvailabilityCronEnabled() && (await this.availabilityPlan()).due.length > 0) return this.tick("STANDINGS", "SKIPPED_AVAILABILITY_PRIORITY");
    this.standingsRunning = true;
    this.externalRunning = true;
    try {
      const result: any = await this.withLock(TEAM_STANDINGS_LOCK_KEY, () => this.runStandingsLocked());
      if (result.status === "SKIPPED_LOCKED") await this.writeLockedLog("STANDINGS", result.lockOwner);
      return this.tick("STANDINGS", result.status, result);
    } catch (error) {
      const result = await this.failedRun("STANDINGS", error);
      return this.tick("STANDINGS", result.status, result);
    } finally {
      this.standingsRunning = false;
      this.externalRunning = false;
    }
  }

  @Cron(TEAM_AVAILABILITY_SUPERVISOR_CRON, { timeZone: "Asia/Shanghai" })
  async runAvailabilityScheduled() {
    this.lastAvailabilityTickAt = new Date().toISOString();
    if (!teamAvailabilityCronEnabled()) return this.tick("AVAILABILITY", "TEAM_INTELLIGENCE_CRON_DISABLED_SAFE");
    if (!(await isBusinessDayReady(this.prisma, this.businessDate()))) return this.tick("AVAILABILITY", "WAITING_FOR_DAILY_BOOTSTRAP");
    if (this.availabilityRunning || this.externalRunning) return this.tick("AVAILABILITY", "SKIPPED_LOCKED");
    if (await this.lockHeld(PREMATCH_LOCK_KEY)) return this.tick("AVAILABILITY", "SKIPPED_PREMATCH_PRIORITY");
    this.availabilityRunning = true;
    this.externalRunning = true;
    try {
      const result: any = await this.withLock(TEAM_AVAILABILITY_LOCK_KEY, () => this.runAvailabilityLocked());
      if (result.status === "SKIPPED_LOCKED") await this.writeLockedLog("AVAILABILITY", result.lockOwner);
      return this.tick("AVAILABILITY", result.status, result);
    } catch (error) {
      const result = await this.failedRun("AVAILABILITY", error);
      return this.tick("AVAILABILITY", result.status, result);
    } finally {
      this.availabilityRunning = false;
      this.externalRunning = false;
    }
  }

  async status() {
    const businessDate = this.businessDate();
    const businessDayReady = await isBusinessDayReady(this.prisma, businessDate);
    const [lastStandings, lastAvailability, dailyCost, quota, locks, plan] = await Promise.all([
      this.latest("TEAM_INTELLIGENCE_STANDINGS_CRON"),
      this.latest("TEAM_INTELLIGENCE_AVAILABILITY_CRON"),
      this.dailyCost(businessDate),
      this.budget.current(),
      Promise.all([this.lockHeld(TEAM_STANDINGS_LOCK_KEY), this.lockHeld(TEAM_AVAILABILITY_LOCK_KEY)]),
      businessDayReady ? this.availabilityPlan().catch(() => ({ due: [] } as any)) : Promise.resolve({ due: [] } as any),
    ]);
    const standingsPayload = this.parse(lastStandings?.message);
    const availabilityPayload = this.parse(lastAvailability?.message);
    const latest = !lastStandings ? lastAvailability : !lastAvailability ? lastStandings : lastStandings.createdAt >= lastAvailability.createdAt ? lastStandings : lastAvailability;
    return {
      standingsEnabled: teamStandingsCronEnabled(),
      availabilityEnabled: teamAvailabilityCronEnabled(),
      businessDate,
      businessDayReady,
      canaryBusinessDateOverride: teamIntelligenceBusinessDateOverride(),
      lastStandingsTickAt: this.lastStandingsTickAt,
      lastStandingsTickStatus: this.lastStandingsTickStatus,
      lastAvailabilityTickAt: this.lastAvailabilityTickAt,
      lastAvailabilityTickStatus: this.lastAvailabilityTickStatus,
      lastStandingsRun: lastStandings ? { at: lastStandings.createdAt.toISOString(), status: standingsPayload.resultStatus, requestCost: lastStandings.requestCount, payload: standingsPayload } : null,
      lastAvailabilityRun: lastAvailability ? { at: lastAvailability.createdAt.toISOString(), status: availabilityPayload.resultStatus, requestCost: lastAvailability.requestCount, payload: availabilityPayload } : null,
      lastRequestCost: latest?.requestCount ?? 0,
      dailyTeamIntelligenceCost: dailyCost,
      dailyBudget: teamIntelligenceDailyBudget(),
      quota,
      quotaFreshness: quota.freshness,
      nextRuns: { standings: this.nextStandingsRun(), availabilityPlannerTick: this.nextMinuteAt(45), dueAvailability: plan.due },
      locks: { standings: this.standingsRunning || locks[0] ? "LOCKED" : "AVAILABLE", availability: this.availabilityRunning || locks[1] ? "LOCKED" : "AVAILABLE", concurrency: TEAM_INTELLIGENCE_CONCURRENCY },
      maxRequestsPerSecond: TEAM_INTELLIGENCE_MAX_RPS,
      schedulerExternalRequestsSinceStart: this.schedulerExternalRequestsSinceStart,
      unrelatedModules: { lineups: "OFF", expectedLineups: "OFF", teamNews: "OFF", liveOdds: "OFF", ai: "OFF" },
    };
  }

  private async runStandingsLocked() {
    const startedAt = new Date();
    const runId = this.runId("standings", startedAt);
    const businessDate = this.businessDate();
    if (await this.alreadySyncedStandings(businessDate)) return { status: "ALREADY_SYNCED_BUSINESS_DAY", externalRequests: 0 };
    const entries = await this.prisma.officialMarketEntry.findMany({ where: { businessDate, matchId: { not: null } }, include: { match: { select: { leagueId: true } } } });
    const leagueIds = [...new Set(entries.map((entry) => entry.match?.leagueId).filter((value): value is number => value != null))];
    if (!leagueIds.length) return { status: "NO_OFFICIAL_FIXTURES", externalRequests: 0 };
    const gate = await this.quotaGate(businessDate, leagueIds.length + 1, "STANDINGS");
    if (!gate.allowed) return this.finish("STANDINGS", { runId, businessDate, startedAt, resultStatus: gate.status, uniqueLeagues: leagueIds.length, planned: leagueIds.length, executed: 0, skippedAlreadySynced: 0, requestCost: gate.refreshCost, quotaBefore: gate.quotaBefore, quotaAfter: gate.quotaAfter }, gate.status === "QUOTA_TOO_LOW" ? SyncStatus.LIMIT_REACHED : SyncStatus.FAILED);
    const active = await this.providerFactory.getApiFootballProvider();
    const providerBefore = active.provider.getRequestCount?.() ?? 0;
    const result = await this.sync.syncStandings({ businessDate, leagueIds, maxLeagues: leagueIds.length, preferLocalSeason: true });
    const providerAfter = active.provider.getRequestCount?.() ?? providerBefore + Number(result.totalRequests ?? 0);
    const requestCost = gate.refreshCost + Math.max(0, providerAfter - providerBefore);
    this.observeRemaining(gate.quotaBefore, result.apiRemaining);
    const quotaAfter = await this.budget.current();
    const unexpected = this.unexpectedDrop(gate.quotaBefore, quotaAfter, requestCost);
    // Mapping gaps are row-level data quality signals. They must not make a
    // completed provider batch retry on the next supervisor tick.
    const batchCompleted = result.leagueResults.length === result.requestedLeagueCount
      && result.leagueResults.every((league: Record<string, unknown>) => ["SUCCESS", "NO_DATA"].includes(String(league.status)))
      && result.duplicateKeys === 0;
    const resultStatus = unexpected ? "UNEXPECTED_QUOTA_DROP" : batchCompleted ? "SUCCESS" : "PARTIAL";
    return this.finish("STANDINGS", { runId, businessDate, startedAt, resultStatus, uniqueLeagues: result.uniqueLeagueCount, planned: result.requestedLeagueCount, executed: result.leagueResults.length, skippedAlreadySynced: 0, requestCost, created: result.createdCount, updated: result.updatedCount, mappedRows: result.storedCount, unmappedRows: result.mappingRequiredCount, coverageRate: result.normalizedRows.length ? Number((result.storedCount / result.normalizedRows.length).toFixed(4)) : null, duplicateKeys: result.duplicateKeys, quotaBefore: gate.quotaBefore, quotaAfter, logicalRequests: result.logicalRequests, actualProviderRequests: providerAfter - providerBefore, schedulerTime: teamStandingsBeijingTime().value }, unexpected ? SyncStatus.FAILED : SyncStatus.SUCCESS);
  }

  private async runAvailabilityLocked() {
    const startedAt = new Date();
    const runId = this.runId("availability", startedAt);
    const businessDate = this.businessDate();
    const plan = await this.availabilityPlan();
    if (!plan.due.length) return { status: "NO_DUE_PLAN", externalRequests: 0, planner: plan };
    const selectedNode = plan.due[0].refreshNode;
    const selected = plan.due.filter((item: any) => item.refreshNode === selectedNode);
    const naturalDates = [...new Set(selected.map((item: any) => item.naturalDate))] as string[];
    const gate = await this.quotaGate(businessDate, naturalDates.length, "AVAILABILITY");
    if (!gate.allowed) return this.finish("AVAILABILITY", { runId, businessDate, startedAt, resultStatus: gate.status, refreshNode: selectedNode, naturalDates, requestCost: gate.refreshCost, quotaBefore: gate.quotaBefore, quotaAfter: gate.quotaAfter }, gate.status === "QUOTA_TOO_LOW" ? SyncStatus.LIMIT_REACHED : SyncStatus.FAILED);
    const active = await this.providerFactory.getApiFootballProvider();
    const providerBefore = active.provider.getRequestCount?.() ?? 0;
    const result = await this.sync.syncAvailability({ businessDate, naturalDates });
    const providerAfter = active.provider.getRequestCount?.() ?? providerBefore + Number(result.totalRequests ?? 0);
    const requestCost = gate.refreshCost + Math.max(0, providerAfter - providerBefore);
    this.observeRemaining(gate.quotaBefore, result.apiRemaining);
    const quotaAfter = await this.budget.current();
    const unexpected = this.unexpectedDrop(gate.quotaBefore, quotaAfter, requestCost);
    // An empty injury list and unresolved player/team mappings are valid
    // outcomes of a completed date batch; the scheduler cursor may advance.
    const batchCompleted = result.requestedDates.length === naturalDates.length
      && result.duplicateKeys === 0;
    const resultStatus = unexpected ? "UNEXPECTED_QUOTA_DROP" : batchCompleted ? "SUCCESS" : "PARTIAL";
    return this.finish("AVAILABILITY", { runId, businessDate, startedAt, resultStatus, refreshNode: selectedNode, naturalDates, planner: { officialFixtures: plan.officialFixtures, selected }, sourceRows: result.sourceRows, filteredRows: result.relevantRows, uniqueAvailability: result.uniqueSourceKeys, created: result.createdCount, updated: result.updatedCount, duplicateSourceRows: result.repeatedSourceRows, duplicateKeys: result.duplicateKeys, requestCost, quotaBefore: gate.quotaBefore, quotaAfter, actualProviderRequests: providerAfter - providerBefore }, unexpected ? SyncStatus.FAILED : SyncStatus.SUCCESS);
  }

  private async availabilityPlan() {
    const businessDate = this.businessDate();
    const logs = await this.prisma.syncLog.findMany({ where: { provider: "API_FOOTBALL", type: "TEAM_INTELLIGENCE_AVAILABILITY_CRON", message: { contains: `\"businessDate\":\"${businessDate}\"` } }, select: { message: true } });
    const completed = new Set<string>();
    for (const log of logs) {
      const payload = this.parse(log.message);
      if (payload.resultStatus !== "SUCCESS") continue;
      for (const date of payload.naturalDates ?? []) completed.add(`${businessDate}:${payload.refreshNode}:${date}`);
    }
    return this.availabilityPlanner.plan(businessDate, teamIntelligenceNow(), completed);
  }

  private async quotaGate(businessDate: string, expectedCost: number, kind: SchedulerKind) {
    let quotaBefore = await this.budget.current();
    let refreshCost = 0;
    if (quotaBefore.freshness !== "CURRENT") {
      const recent = await this.prisma.syncLog.findFirst({ where: { provider: "API_FOOTBALL", type: { in: ["TEAM_INTELLIGENCE_STANDINGS_CRON", "TEAM_INTELLIGENCE_AVAILABILITY_CRON"] }, createdAt: { gte: new Date(Date.now() - TEAM_INTELLIGENCE_QUOTA_REFRESH_COOLDOWN_MS) }, message: { contains: "\"quotaRefreshAttempted\":true" } } });
      if (!recent) {
        try { await this.quotaRefresh.refresh(); refreshCost = 1; }
        catch { return { allowed: false, status: quotaBefore.freshness, refreshCost: 0, quotaBefore, quotaAfter: quotaBefore }; }
      }
      quotaBefore = await this.budget.current();
    }
    if (quotaBefore.freshness !== "CURRENT") return { allowed: false, status: quotaBefore.freshness, refreshCost, quotaBefore, quotaAfter: quotaBefore };
    const ratio = quotaBefore.dailyLimit > 0 ? quotaBefore.dailyRemaining / quotaBefore.dailyLimit : 0;
    if (ratio < TEAM_INTELLIGENCE_QUOTA_MIN_RATIO) return { allowed: false, status: "QUOTA_TOO_LOW", refreshCost, quotaBefore, quotaAfter: quotaBefore };
    const consumed = await this.dailyCost(businessDate);
    if (consumed + refreshCost + expectedCost > teamIntelligenceDailyBudget()) return { allowed: false, status: "TEAM_INTELLIGENCE_BUDGET_REACHED", refreshCost, quotaBefore, quotaAfter: quotaBefore };
    if (quotaBefore.minuteRemaining != null && quotaBefore.minuteRemaining < expectedCost) return { allowed: false, status: "MINUTE_QUOTA_LOW", refreshCost, quotaBefore, quotaAfter: quotaBefore };
    if (kind === "STANDINGS" && ratio < 0.2) return { allowed: false, status: "STANDINGS_SKIPPED_QUOTA_PRIORITY", refreshCost, quotaBefore, quotaAfter: quotaBefore };
    return { allowed: true, status: "READY", refreshCost, quotaBefore, quotaAfter: quotaBefore };
  }

  private async finish(kind: SchedulerKind, input: Record<string, any>, status: SyncStatus) {
    const quota = input.quotaAfter ?? input.quotaBefore;
    const payload: Record<string, any> = {
      ...input,
      startedAt: input.startedAt instanceof Date ? input.startedAt.toISOString() : input.startedAt,
      finishedAt: new Date().toISOString(),
      quotaRefreshAttempted: Number(input.requestCost ?? 0) > Number(input.actualProviderRequests ?? input.logicalRequests ?? 0),
      quotaFreshness: quota?.freshness ?? "UNKNOWN_QUOTA",
      quotaWindowKey: quota ? apiFootballQuotaWindow().key : undefined,
      observedAt: quota?.observedAt,
      dailyLimit: quota?.dailyLimit,
      dailyRemaining: quota?.dailyRemaining,
      minuteLimit: quota?.minuteLimit,
      minuteRemaining: quota?.minuteRemaining,
      source: quota?.source,
      concurrency: TEAM_INTELLIGENCE_CONCURRENCY,
      maxRequestsPerSecond: TEAM_INTELLIGENCE_MAX_RPS,
    };
    await this.prisma.syncLog.create({ data: { provider: "API_FOOTBALL", type: `TEAM_INTELLIGENCE_${kind}_CRON`, syncType: SyncType.MATCH, status, requestCount: Number(payload.requestCost ?? 0), successCount: Number(payload.mappedRows ?? payload.uniqueAvailability ?? 0), failedCount: Number(payload.unmappedRows ?? 0), apiRemaining: payload.quotaAfter?.dailyRemaining ?? null, message: JSON.stringify(payload), syncDuration: new Date(payload.finishedAt).getTime() - new Date(payload.startedAt).getTime(), recordCount: Number(payload.created ?? 0) } });
    this.schedulerExternalRequestsSinceStart += Number(payload.requestCost ?? 0);
    this.logger.log(`[TEAM INTELLIGENCE ${kind} CRON] ${JSON.stringify({ runId: payload.runId, status: payload.resultStatus, cost: payload.requestCost })}`);
    return { status: payload.resultStatus, ...payload, externalRequests: payload.requestCost };
  }

  private async failedRun(kind: SchedulerKind, error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    const resultStatus = /CONFIG_ERROR|HTTP 401|HTTP 403/i.test(message) ? "CONFIG_ERROR" : /RATE_LIMITED|429/i.test(message) ? "RATE_LIMITED" : "SCHEDULER_FAILED";
    return this.finish(kind, { runId: this.runId(kind.toLowerCase()), businessDate: this.businessDate(), startedAt: new Date(), resultStatus, error: message, requestCost: 0, quotaBefore: await this.budget.current(), quotaAfter: await this.budget.current() }, resultStatus === "RATE_LIMITED" ? SyncStatus.LIMIT_REACHED : SyncStatus.FAILED);
  }

  private async alreadySyncedStandings(businessDate: string) {
    const logs = await this.prisma.syncLog.findMany({ where: { provider: "API_FOOTBALL", type: "TEAM_INTELLIGENCE_STANDINGS_CRON", message: { contains: `\"businessDate\":\"${businessDate}\"` } }, select: { message: true } });
    return logs.some((log) => this.parse(log.message).resultStatus === "SUCCESS");
  }

  private businessDate() { return teamIntelligenceBusinessDateOverride() ?? this.time.getRange().jingCaiDate; }
  private standingsTimeDue(now: Date) { const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now); const hour = Number(parts.find((part) => part.type === "hour")?.value); const minute = Number(parts.find((part) => part.type === "minute")?.value); const configured = teamStandingsBeijingTime(); return hour > configured.hour || hour === configured.hour && minute >= configured.minute; }
  private observeRemaining(before: ApiQuotaState, remaining: unknown) { if (Number.isFinite(Number(remaining))) this.budget.observeResponse({ "x-ratelimit-requests-limit": before.dailyLimit, "x-ratelimit-requests-remaining": Number(remaining), "x-ratelimit-limit": before.minuteLimit ?? undefined, "x-ratelimit-remaining": before.minuteRemaining ?? undefined }); }
  private unexpectedDrop(before: ApiQuotaState, after: ApiQuotaState, cost: number) { return Math.max(0, before.dailyRemaining - after.dailyRemaining) > cost + 2; }
  private async dailyCost(businessDate: string) { const logs = await this.prisma.syncLog.aggregate({ where: { provider: "API_FOOTBALL", type: { in: ["TEAM_INTELLIGENCE_STANDINGS_CRON", "TEAM_INTELLIGENCE_AVAILABILITY_CRON"] }, message: { contains: `\"businessDate\":\"${businessDate}\"` } }, _sum: { requestCount: true } }); return logs._sum.requestCount ?? 0; }
  private async latest(type: string) { return this.prisma.syncLog.findFirst({ where: { provider: "API_FOOTBALL", type }, orderBy: { createdAt: "desc" }, select: { createdAt: true, requestCount: true, message: true } }); }
  private async withLock<T>(key: number, work: () => Promise<T>) { return this.prisma.$transaction(async (tx) => { const lock = await tx.$queryRawUnsafe<Array<{ locked: boolean }>>("SELECT pg_try_advisory_xact_lock($1)::boolean AS locked", key); return lock[0]?.locked ? work() : { status: "SKIPPED_LOCKED", lockOwner: "OTHER_PROCESS", externalRequests: 0 } as T; }, { maxWait: 2_000, timeout: 5 * 60_000 }); }
  private async lockHeld(key: number) { try { const rows = await this.prisma.$queryRawUnsafe<Array<{ locked: boolean }>>("SELECT EXISTS (SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND classid = 0 AND objid = $1::oid) AS locked", key); return Boolean(rows[0]?.locked); } catch { return false; } }
  private async writeLockedLog(kind: SchedulerKind, owner: string) { return this.finish(kind, { runId: this.runId(kind.toLowerCase()), businessDate: this.businessDate(), startedAt: new Date(), resultStatus: "SKIPPED_LOCKED", lockOwner: owner, requestCost: 0 }, SyncStatus.SUCCESS); }
  private tick(kind: SchedulerKind, status: string, result: Record<string, any> = {}) { if (kind === "STANDINGS") this.lastStandingsTickStatus = status; else this.lastAvailabilityTickStatus = status; return { status, ...result, externalRequests: Number(result.externalRequests ?? 0) }; }
  private parse(value?: string | null) { try { return JSON.parse(value ?? "{}") as Record<string, any>; } catch { return {}; } }
  private runId(kind: string, at = new Date()) { return `team-${kind}-${at.toISOString().replace(/[-:.TZ]/g, "")}`; }
  private nextMinuteAt(second: number) { const now = new Date(); const next = new Date(Math.floor(now.getTime() / 60_000) * 60_000 + 60_000 + second * 1000); return next.toISOString(); }
  private nextStandingsRun() { const config = teamStandingsBeijingTime(); const text = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); const candidate = new Date(`${text}T${String(config.hour).padStart(2, "0")}:${String(config.minute).padStart(2, "0")}:00+08:00`); if (candidate <= new Date()) candidate.setUTCDate(candidate.getUTCDate() + 1); return candidate.toISOString(); }
}
