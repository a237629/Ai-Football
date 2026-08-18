import { Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { SyncStatus, SyncType } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { DAILY_BOOTSTRAP_LOG_TYPE, readBusinessDayBootstrapState } from "../../common/bootstrap/business-day-bootstrap-state";
import { dailyOfficialBootstrapEnabled } from "../../common/scheduler/scheduler-flags";
import { PrismaService } from "../../prisma/prisma.service";
import { ProviderFactory } from "../data-source/provider.factory";
import { SyncMatchService } from "../data-provider/services/sync-match.service";
import { MatchTimeService } from "../match-time/match-time.service";
import { ApiFootballQuotaRefreshService } from "../odds-v2/api-football-quota-refresh.service";
import { apiFootballQuotaWindow } from "../odds-v2/api-football-quota-window";
import { OddsBudgetGuard, type ApiQuotaState } from "../odds-v2/odds-budget-guard.service";
import { OfficialMarketSyncService } from "../official-match/official-market-sync.service";
import { OfficialMatchIntegrityService } from "../official-match/official-match-integrity.service";
import { OfficialMatchService } from "../official-match/official-match.service";
import { BootstrapTeamIdentityResolverService } from "./bootstrap-team-identity-resolver.service";
import { BootstrapLeagueIdentityResolverService } from "./bootstrap-league-identity-resolver.service";
import { TeamAssetResolver } from "../team-identity/team-asset-resolver.service";
import { SportteryOddsReconciliationService } from "../odds-v2/sporttery-odds-reconciliation.service";
import { SportteryOddsSchedulerService } from "../odds-v2/sporttery-odds-scheduler.service";
import { AnalysisV1Service } from "../phase7a/analysis-v1.service";
import { ComboEngineV1Service } from "../phase7a/combo-engine-v1.service";
import { TradingLabV1Service } from "../phase7a/trading-lab-v1.service";
import { DailyProductQualityService } from "./daily-product-quality.service";
import { AnalysisCoverageBackfillService } from "../phase7a/analysis-coverage-backfill.service";
import { HistoricalFormDailyPipeline } from "../phase7a/historical-form-daily-pipeline.service";
import { DailyAIReportService } from "../phase7a/daily-ai-report.service";
import {
  DAILY_BOOTSTRAP_LOCK_KEY,
  DAILY_BOOTSTRAP_MAX_RPS,
  DAILY_BOOTSTRAP_QUOTA_MIN_RATIO,
  DAILY_BOOTSTRAP_SUPERVISOR_CRON,
  PREMATCH_LOCK_KEY,
  dailyBootstrapApiBudget,
  dailyBootstrapSlots,
} from "./daily-bootstrap.config";

type Trigger = "SCHEDULED" | "MANUAL";

@Injectable()
export class DailyBootstrapService {
  private readonly logger = new Logger(DailyBootstrapService.name);
  private running = false;
  private lastTickAt: string | null = null;
  private lastTickStatus = "NOT_STARTED";
  private externalApiRequestsSinceStart = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly time: MatchTimeService,
    private readonly officialSync: OfficialMarketSyncService,
    private readonly officialMatches: OfficialMatchService,
    private readonly matchSync: SyncMatchService,
    private readonly integrity: OfficialMatchIntegrityService,
    private readonly providerFactory: ProviderFactory,
    private readonly budget: OddsBudgetGuard,
    private readonly quotaRefresh: ApiFootballQuotaRefreshService,
    private readonly leagueResolver: BootstrapLeagueIdentityResolverService,
    private readonly teamResolver: BootstrapTeamIdentityResolverService,
    private readonly teamAssets: TeamAssetResolver,
    private readonly oddsIngestion: SportteryOddsSchedulerService,
    private readonly oddsReconciliation: SportteryOddsReconciliationService,
    private readonly analysis: AnalysisV1Service,
    private readonly historicalForms: HistoricalFormDailyPipeline,
    private readonly analysisBackfill: AnalysisCoverageBackfillService,
    private readonly dailyReport: DailyAIReportService,
    private readonly combos: ComboEngineV1Service,
    private readonly trading: TradingLabV1Service,
    private readonly quality: DailyProductQualityService,
  ) {}

  @Cron(DAILY_BOOTSTRAP_SUPERVISOR_CRON, { timeZone: "Asia/Shanghai" })
  async runScheduled() {
    this.lastTickAt = new Date().toISOString();
    if (!dailyOfficialBootstrapEnabled()) return this.tick("BOOTSTRAP_DISABLED_SAFE");
    const businessDate = this.time.getRange().jingCaiDate;
    const slot = this.dueSlot(new Date());
    if (!slot) return this.tick("WAITING_BOOTSTRAP_WINDOW");
    if (await this.slotCompleted(businessDate, slot)) return this.tick("ALREADY_CHECKED_SLOT");
    if (this.running) return this.tick("SKIPPED_LOCKED");
    if (await this.lockHeld(PREMATCH_LOCK_KEY)) return this.tick("SKIPPED_PREMATCH_PRIORITY");
    this.running = true;
    try {
      const result: any = await this.withLock(() => this.run({ businessDate, trigger: "SCHEDULED", slot }));
      return this.tick(result.status, result);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.stage({ runId: this.runId(), businessDate, trigger: "SCHEDULED", slot, bootstrapStatus: "BOOTSTRAP_FAILED", error: message, slotCompleted: true }, SyncStatus.FAILED);
      return this.tick("BOOTSTRAP_FAILED", { error: message });
    } finally { this.running = false; }
  }

  async runManual(businessDate?: string) {
    const date = businessDate ?? this.time.getRange().jingCaiDate;
    this.time.getChinaLotteryBusinessWindow(date);
    if (this.running) return { status: "SKIPPED_LOCKED", externalApiRequests: 0 };
    if (await this.lockHeld(PREMATCH_LOCK_KEY)) return { status: "SKIPPED_PREMATCH_PRIORITY", externalApiRequests: 0 };
    this.running = true;
    try { return await this.withLock(() => this.run({ businessDate: date, trigger: "MANUAL", slot: `MANUAL-${new Date().toISOString()}` })); }
    finally { this.running = false; }
  }

  currentBusinessDate() { return this.time.getRange().jingCaiDate; }

  async applyTeamIdentitySafe(businessDate: string) {
    this.time.getChinaLotteryBusinessWindow(businessDate);
    const before = await this.matchCoverage(businessDate);
    const resolver = await this.teamResolver.applySafe(businessDate);
    const matcher = await this.officialMatches.rematchBusinessDate(businessDate);
    const integrity = await this.integrity.audit(businessDate);
    const after = await this.matchCoverage(businessDate);
    return { status: integrity.staleMatchReferences === 0 && integrity.missingDataSources === 0 && integrity.fixtureConflicts === 0 ? "PASS" : "INTEGRITY_FAILED", businessDate, externalApiRequests: 0, before, resolver, matcher, after, integrity };
  }

  async applyLeagueIdentitySafe(businessDate: string) {
    this.time.getChinaLotteryBusinessWindow(businessDate);
    const before = await this.matchCoverage(businessDate);
    const leagueResolver = await this.leagueResolver.applySafe(businessDate);
    const teamResolver = await this.teamResolver.applySafe(businessDate);
    const matcher = await this.officialMatches.rematchBusinessDate(businessDate);
    const integrity = await this.integrity.audit(businessDate);
    const after = await this.matchCoverage(businessDate);
    const integrityPass = integrity.staleMatchReferences === 0 && integrity.missingDataSources === 0 && integrity.fixtureConflicts === 0;
    return { status: integrityPass ? "PASS" : "INTEGRITY_FAILED", businessDate, externalApiRequests: 0, before, leagueResolver, teamResolver, matcher, after, integrity };
  }

  async status() {
    const businessDate = this.time.getRange().jingCaiDate;
    const [state, counts, dailyCost, quota, locked, lastRefresh, lastFixture] = await Promise.all([
      readBusinessDayBootstrapState(this.prisma, businessDate),
      this.counts(businessDate),
      this.dailyCost(businessDate),
      this.budget.current(),
      this.lockHeld(DAILY_BOOTSTRAP_LOCK_KEY),
      this.latestStage(businessDate, "OFFICIAL_SYNCED"),
      this.latestStage(businessDate, "FIXTURES_SYNCED"),
    ]);
    return {
      enabled: dailyOfficialBootstrapEnabled(),
      businessDate,
      bootstrapStatus: state.bootstrapStatus,
      dataState: state.dataState,
      officialJingcaiCount: counts.jingcai,
      officialBeidanCount: counts.beidan,
      uniqueOfficialMatches: counts.uniqueOfficialMatches,
      matchedMatches: counts.matchedMatches,
      unmatchedMatches: counts.unmatchedEntries,
      scheduledMatches: counts.scheduledMatches,
      matchCoverage: counts.matchCoverage,
      matchQuality: counts.matchQuality,
      lastBootstrapAt: state.latestAt,
      businessDayReadyAt: state.readyAt,
      lastOfficialRefreshAt: lastRefresh?.createdAt.toISOString() ?? null,
      lastFixtureSyncCost: lastFixture?.requestCount ?? 0,
      dailyBootstrapCost: dailyCost,
      dailyBudget: dailyBootstrapApiBudget(),
      quota,
      quotaFreshness: quota.freshness,
      lockStatus: this.running || locked ? "LOCKED" : "AVAILABLE",
      lastTickAt: this.lastTickAt,
      lastTickStatus: this.lastTickStatus,
      configuredSlots: dailyBootstrapSlots(),
      nextRun: this.nextRun(),
      externalApiRequestsSinceStart: this.externalApiRequestsSinceStart,
      maxRequestsPerSecond: DAILY_BOOTSTRAP_MAX_RPS,
    };
  }

  private async run(input: { businessDate: string; trigger: Trigger; slot: string }) {
    const startedAt = new Date();
    const runId = this.runId();
    const stateBefore = await readBusinessDayBootstrapState(this.prisma, input.businessDate);
    await this.stage({ runId, ...input, bootstrapStatus: "STARTED", startedAt: startedAt.toISOString() });

    const official = await this.officialSync.syncForBootstrap(input.businessDate);
    const sourceStatuses = [official.jingcai.sourceStatus, official.beidan.sourceStatus];
    const sourceErrors = sourceStatuses.filter((status) => ["SOURCE_ERROR", "PARSE_ERROR"].includes(status)).length;
    const changes = [official.jingcai, official.beidan].reduce((sum, item) => sum + Number(item.createdEntries ?? 0) + Number(item.updatedEntries ?? 0), 0);
    const changedNaturalDates = [...new Set([...(official.jingcai.changedNaturalDates ?? []), ...(official.beidan.changedNaturalDates ?? [])])] as string[];
    const countsAfterOfficial = await this.counts(input.businessDate);
    const officialPayload = { runId, ...input, bootstrapStatus: "OFFICIAL_SYNCED", official, changes, ...countsAfterOfficial };
    await this.stage(officialPayload);

    const bothEmpty = sourceErrors === 0 && sourceStatuses.every((status) => status === "SOURCE_OK_EMPTY");
    if (bothEmpty) return this.final({ ...officialPayload, bootstrapStatus: "NO_CURRENT_OFFICIAL_MARKETS", slotCompleted: true, externalApiRequests: 0 });
    if (sourceErrors === 2 && countsAfterOfficial.officialEntries === 0) {
      return this.final({ ...officialPayload, bootstrapStatus: "SOURCE_ERROR", slotCompleted: true, externalApiRequests: 0 }, SyncStatus.FAILED);
    }
    if (stateBefore.ready && changes === 0) {
      const bootstrapStatus = sourceErrors ? "PARTIAL_SOURCE_ERROR" : "ALREADY_BOOTSTRAPPED";
      const enrichment = await this.postEnrichment(input.businessDate, runId, input);
      return this.final({ ...officialPayload, bootstrapStatus, refreshOutcome: "NO_MEANINGFUL_CHANGE", ...enrichment, slotCompleted: true, externalApiRequests: 0 }, sourceErrors ? SyncStatus.FAILED : SyncStatus.SUCCESS);
    }
    if (countsAfterOfficial.officialEntries === 0) {
      return this.final({ ...officialPayload, bootstrapStatus: sourceErrors ? "SOURCE_ERROR" : "NO_CURRENT_OFFICIAL_MARKETS", slotCompleted: true, externalApiRequests: 0 }, sourceErrors ? SyncStatus.FAILED : SyncStatus.SUCCESS);
    }

    const window = this.time.getChinaLotteryBusinessWindow(input.businessDate);
    const requestedDates = stateBefore.ready && changedNaturalDates.length
      ? changedNaturalDates.filter((date) => window.requestedDates.includes(date as typeof window.requestedDates[number]))
      : [...window.requestedDates];
    const gate = await this.quotaGate(input.businessDate, requestedDates.length);
    if (!gate.allowed) {
      this.externalApiRequestsSinceStart += gate.refreshCost;
      return this.final({ ...officialPayload, bootstrapStatus: gate.status, requestedDates, requestCost: gate.refreshCost, unloggedRequestCost: gate.refreshCost, quotaBefore: gate.quotaBefore, quotaAfter: gate.quotaAfter, slotCompleted: true, externalApiRequests: gate.refreshCost }, gate.status === "QUOTA_TOO_LOW" ? SyncStatus.LIMIT_REACHED : SyncStatus.FAILED);
    }

    const active = await this.providerFactory.getApiFootballProvider();
    const beforeRequests = active.provider.getRequestCount?.() ?? 0;
    const fixtureResult: any = await this.matchSync.syncMatches(input.businessDate, { forceApiFootball: true, exactDate: true, requestedDates });
    const afterRequests = active.provider.getRequestCount?.() ?? beforeRequests;
    const fixtureCost = Math.max(0, afterRequests - beforeRequests);
    const requestCost = gate.refreshCost + fixtureCost;
    this.externalApiRequestsSinceStart += requestCost;
    this.observeRemaining(gate.quotaBefore, active.provider.getApiRemaining?.());
    const quotaAfter = await this.budget.current();
    await this.persistQuotaObservation(quotaAfter);
    await this.stage({ runId, ...input, bootstrapStatus: "FIXTURES_SYNCED", requestedDates, requestCost, fixtureCost, fixtureResult, quotaBefore: gate.quotaBefore, quotaAfter }, fixtureResult.resultStatus === "SUCCESS" ? SyncStatus.SUCCESS : SyncStatus.FAILED, requestCost);
    if (fixtureResult.resultStatus !== "SUCCESS") {
      return this.final({ ...officialPayload, bootstrapStatus: "FIXTURE_SYNC_FAILED", requestedDates, requestCost, fixtureResult, quotaBefore: gate.quotaBefore, quotaAfter, slotCompleted: true, externalApiRequests: requestCost }, SyncStatus.FAILED);
    }

    const leagueIdentity = await this.leagueResolver.applySafe(input.businessDate);
    await this.stage({ runId, ...input, bootstrapStatus: "LEAGUE_IDENTITY_RESOLVED", leagueIdentity });
    const teamIdentity = await this.teamResolver.applySafe(input.businessDate);
    await this.stage({ runId, ...input, bootstrapStatus: "TEAM_IDENTITY_RESOLVED", teamIdentity });
    const matcher = await this.officialMatches.rematchBusinessDate(input.businessDate);
    await this.stage({ runId, ...input, bootstrapStatus: "MATCHED", matcher });
    const audit = await this.integrity.audit(input.businessDate);
    const integrityPass = audit.staleMatchReferences === 0 && audit.missingDataSources === 0 && audit.fixtureConflicts === 0;
    await this.stage({ runId, ...input, bootstrapStatus: integrityPass ? "INTEGRITY_PASS" : "BOOTSTRAP_INTEGRITY_FAILED", integrity: audit }, integrityPass ? SyncStatus.SUCCESS : SyncStatus.FAILED);
    if (!integrityPass) return this.final({ ...officialPayload, bootstrapStatus: "BOOTSTRAP_INTEGRITY_FAILED", matcher, integrity: audit, requestCost, quotaBefore: gate.quotaBefore, quotaAfter, slotCompleted: true, externalApiRequests: requestCost }, SyncStatus.FAILED);

    const finalCounts = await this.counts(input.businessDate);
    const enrichment = await this.postEnrichment(input.businessDate, runId, input);
    const bootstrapStatus = sourceErrors ? "PARTIAL_SOURCE_ERROR" : "BUSINESS_DAY_READY";
    return this.final({ ...officialPayload, bootstrapStatus, leagueIdentity, teamIdentity, matcher, integrity: audit, ...enrichment, requestCost, quotaBefore: gate.quotaBefore, quotaAfter, completedAt: new Date().toISOString(), slotCompleted: true, externalApiRequests: requestCost, ...finalCounts }, sourceErrors ? SyncStatus.FAILED : SyncStatus.SUCCESS);
  }

  private async postEnrichment(businessDate: string, runId: string, input: { businessDate: string; trigger: Trigger; slot: string }) {
    const teamAssets = await this.teamAssets.resolveBusinessDate(businessDate);
    await this.stage({ runId, ...input, bootstrapStatus: "TEAM_ASSETS_RESOLVED", teamAssets });
    const oddsIngestion = await this.oddsIngestion.run({ businessDate, force: true });
    await this.stage({ runId, ...input, bootstrapStatus: "ODDS_INGESTED", oddsIngestion });
    const oddsReconciliation = await this.oddsReconciliation.reconcile(businessDate);
    await this.stage({ runId, ...input, bootstrapStatus: "ODDS_RECONCILED", oddsReconciliation });
    // Historical form is an enrichment dependency, not a global gate: each match
    // still advances as far as its own available evidence permits.
    const historicalForms = await this.historicalForms.execute(businessDate);
    const analysis = await this.analysis.generate({ businessDate, limit: 50 });
    const analysisCoverage = await this.analysisBackfill.run(businessDate);
    const dailyReport = await this.dailyReport.generate(businessDate);
    const aiPicksDiagnosis = await this.quality.diagnosePicks(businessDate);
    const combos = await this.combos.generate({ businessDate });
    const challenge = await this.trading.ensurePublicDailyPlan(businessDate);
    const productQuality = await this.quality.evaluate(businessDate, teamAssets, oddsReconciliation);
    await this.stage({ runId, ...input, bootstrapStatus: "PRODUCT_QUALITY_EVALUATED", analysis, historicalForms, analysisCoverage, dailyReport, aiPicksDiagnosis, combos, challenge, productQuality });
    return { teamAssets, oddsIngestion, oddsReconciliation, analysis, historicalForms, analysisCoverage, dailyReport, aiPicksDiagnosis, combos, challenge, productQuality };
  }

  private async quotaGate(businessDate: string, expectedCost: number) {
    let quotaBefore = await this.budget.current();
    let refreshCost = 0;
    if (quotaBefore.freshness !== "CURRENT") {
      try { await this.quotaRefresh.refresh(); refreshCost = 1; }
      catch { return { allowed: false, status: quotaBefore.freshness, refreshCost: 0, quotaBefore, quotaAfter: quotaBefore }; }
      quotaBefore = await this.budget.current();
    }
    if (quotaBefore.freshness !== "CURRENT") return { allowed: false, status: quotaBefore.freshness, refreshCost, quotaBefore, quotaAfter: quotaBefore };
    const ratio = quotaBefore.dailyLimit > 0 ? quotaBefore.dailyRemaining / quotaBefore.dailyLimit : 0;
    if (ratio < DAILY_BOOTSTRAP_QUOTA_MIN_RATIO) return { allowed: false, status: "QUOTA_TOO_LOW", refreshCost, quotaBefore, quotaAfter: quotaBefore };
    if (quotaBefore.minuteRemaining != null && quotaBefore.minuteRemaining < expectedCost) return { allowed: false, status: "MINUTE_QUOTA_LOW", refreshCost, quotaBefore, quotaAfter: quotaBefore };
    if (await this.lockHeld(PREMATCH_LOCK_KEY)) return { allowed: false, status: "SKIPPED_PREMATCH_PRIORITY", refreshCost, quotaBefore, quotaAfter: quotaBefore };
    const consumed = await this.dailyCost(businessDate);
    if (consumed + refreshCost + expectedCost > dailyBootstrapApiBudget()) return { allowed: false, status: "DAILY_BOOTSTRAP_BUDGET_REACHED", refreshCost, quotaBefore, quotaAfter: quotaBefore };
    return { allowed: true, status: "READY", refreshCost, quotaBefore, quotaAfter: quotaBefore };
  }

  private async counts(businessDate: string) {
    const entries = await this.prisma.officialMarketEntry.findMany({ where: { businessDate }, select: { marketType: true, kickoffTime: true, homeTeamName: true, awayTeamName: true, matchId: true, matchStatus: true } });
    const identity = (entry: typeof entries[number]) => entry.matchId != null
      ? `match:${entry.matchId}`
      : `official:${[entry.kickoffTime.toISOString(), this.normalize(entry.homeTeamName), this.normalize(entry.awayTeamName)].join(":")}`;
    const jc = new Set(entries.filter((entry) => entry.marketType === "JINGCAI").map(identity));
    const bd = new Set(entries.filter((entry) => entry.marketType === "BEIDAN").map(identity));
    const matchIds = [...new Set(entries.flatMap((entry) => entry.matchId == null ? [] : [entry.matchId]))];
    const scheduledMatches = await this.prisma.match.count({ where: { id: { in: matchIds }, status: "SCHEDULED" } });
    return {
      officialEntries: entries.length,
      jingcai: entries.filter((entry) => entry.marketType === "JINGCAI").length,
      beidan: entries.filter((entry) => entry.marketType === "BEIDAN").length,
      overlap: [...jc].filter((key) => bd.has(key)).length,
      uniqueOfficialMatches: new Set([...jc, ...bd]).size,
      matchedEntries: entries.filter((entry) => entry.matchStatus === "MATCHED").length,
      unmatchedEntries: entries.filter((entry) => entry.matchStatus === "UNMATCHED").length,
      ambiguousEntries: entries.filter((entry) => entry.matchStatus === "AMBIGUOUS").length,
      matchedMatches: matchIds.length,
      scheduledMatches,
      matchCoverage: {
        officialUniqueMatches: new Set([...jc, ...bd]).size,
        matchedUniqueMatches: matchIds.length,
        unmatchedEntries: entries.filter((entry) => entry.matchStatus === "UNMATCHED").length,
        matchRate: entries.length ? entries.filter((entry) => entry.matchStatus === "MATCHED").length / entries.length : 0,
        uniqueMatchRate: new Set([...jc, ...bd]).size ? matchIds.length / new Set([...jc, ...bd]).size : 0,
      },
      matchQuality: matchIds.length === 0 ? "NONE" : entries.every((entry) => entry.matchStatus === "MATCHED") ? "FULL" : "PARTIAL",
    };
  }

  private async matchCoverage(businessDate: string) { const counts = await this.counts(businessDate); return { officialEntries: counts.officialEntries, matchedEntries: counts.matchedEntries, unmatchedEntries: counts.unmatchedEntries, ambiguousEntries: counts.ambiguousEntries, uniqueOfficialMatches: counts.uniqueOfficialMatches, matchedUniqueMatches: counts.matchedMatches, matchRate: counts.officialEntries ? counts.matchedEntries / counts.officialEntries : 0, matchQuality: counts.matchQuality }; }

  private async stage(payload: Record<string, any>, status: SyncStatus = SyncStatus.SUCCESS, requestCount = 0) {
    const quota = payload.quotaAfter ?? payload.quotaBefore;
    const message = {
      ...payload,
      quotaWindowKey: quota ? apiFootballQuotaWindow().key : undefined,
      observedAt: quota?.observedAt,
      dailyLimit: quota?.dailyLimit,
      dailyRemaining: quota?.dailyRemaining,
      minuteLimit: quota?.minuteLimit,
      minuteRemaining: quota?.minuteRemaining,
      source: quota?.source,
    };
    return this.prisma.syncLog.create({ data: { provider: "DAILY_BOOTSTRAP", type: DAILY_BOOTSTRAP_LOG_TYPE, syncType: SyncType.MATCH, status, requestCount, successCount: Number(payload.matchedEntries ?? 0), failedCount: Number(payload.unmatchedEntries ?? 0), apiRemaining: quota?.dailyRemaining ?? null, message: JSON.stringify(message), recordCount: Number(payload.officialEntries ?? 0) } });
  }

  private async final(payload: Record<string, any>, status: SyncStatus = SyncStatus.SUCCESS) {
    const requestCount = Number(payload.unloggedRequestCost ?? 0);
    await this.stage(payload, status, requestCount);
    this.logger.log(`[DAILY BOOTSTRAP] ${JSON.stringify({ runId: payload.runId, businessDate: payload.businessDate, status: payload.bootstrapStatus, cost: payload.externalApiRequests ?? 0 })}`);
    return { status: payload.bootstrapStatus, ...payload };
  }

  private async dailyCost(businessDate: string) { const value = await this.prisma.syncLog.aggregate({ where: { provider: "DAILY_BOOTSTRAP", type: DAILY_BOOTSTRAP_LOG_TYPE, message: { contains: `\"businessDate\":\"${businessDate}\"` } }, _sum: { requestCount: true } }); return value._sum.requestCount ?? 0; }
  private async persistQuotaObservation(quota: ApiQuotaState) {
    if (quota.freshness !== "CURRENT" || quota.dailyRemaining == null) return;
    await this.prisma.syncLog.create({
      data: {
        provider: "API_FOOTBALL",
        type: "DAILY_BOOTSTRAP_QUOTA_OBSERVATION",
        syncType: SyncType.MATCH,
        status: SyncStatus.SUCCESS,
        requestCount: 0,
        successCount: 0,
        failedCount: 0,
        apiRemaining: quota.dailyRemaining,
        message: JSON.stringify({
          quotaWindowKey: apiFootballQuotaWindow().key,
          observedAt: quota.observedAt,
          dailyLimit: quota.dailyLimit,
          dailyRemaining: quota.dailyRemaining,
          minuteLimit: quota.minuteLimit,
          minuteRemaining: quota.minuteRemaining,
          source: quota.source,
          observationOnly: true,
        }),
      },
    });
  }
  private latestStage(businessDate: string, stage: string) { return this.prisma.syncLog.findFirst({ where: { provider: "DAILY_BOOTSTRAP", type: DAILY_BOOTSTRAP_LOG_TYPE, message: { contains: `\"businessDate\":\"${businessDate}\"` }, AND: { message: { contains: `\"bootstrapStatus\":\"${stage}\"` } } }, orderBy: { createdAt: "desc" }, select: { createdAt: true, requestCount: true } }); }
  private async slotCompleted(businessDate: string, slot: string) { return Boolean(await this.prisma.syncLog.findFirst({ where: { provider: "DAILY_BOOTSTRAP", type: DAILY_BOOTSTRAP_LOG_TYPE, message: { contains: `\"businessDate\":\"${businessDate}\"` }, AND: [{ message: { contains: `\"slot\":\"${slot}\"` } }, { message: { contains: `\"slotCompleted\":true` } }] }, select: { id: true } })); }
  private async withLock<T>(work: () => Promise<T>) { return this.prisma.$transaction(async (tx) => { const lock = await tx.$queryRawUnsafe<Array<{ locked: boolean }>>("SELECT pg_try_advisory_xact_lock($1)::boolean AS locked", DAILY_BOOTSTRAP_LOCK_KEY); return lock[0]?.locked ? work() : { status: "SKIPPED_LOCKED", externalApiRequests: 0 } as T; }, { maxWait: 2_000, timeout: 5 * 60_000 }); }
  private async lockHeld(key: number) { try { const rows = await this.prisma.$queryRawUnsafe<Array<{ locked: boolean }>>("SELECT EXISTS (SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND classid = 0 AND objid = $1::oid) AS locked", key); return Boolean(rows[0]?.locked); } catch { return false; } }
  private observeRemaining(before: ApiQuotaState, remaining: unknown) { if (Number.isFinite(Number(remaining))) this.budget.observeResponse({ "x-ratelimit-requests-limit": before.dailyLimit, "x-ratelimit-requests-remaining": Number(remaining), "x-ratelimit-limit": before.minuteLimit ?? undefined, "x-ratelimit-remaining": before.minuteRemaining ?? undefined }); }
  private dueSlot(now: Date) { const current = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now); return dailyBootstrapSlots().filter((slot) => slot <= current).at(-1) ?? null; }
  private nextRun() { const now = new Date(); const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(now); for (const slot of dailyBootstrapSlots()) { const instant = new Date(`${date}T${slot}:00+08:00`); if (instant > now) return instant.toISOString(); } const next = new Date(`${date}T${dailyBootstrapSlots()[0]}:00+08:00`); next.setUTCDate(next.getUTCDate() + 1); return next.toISOString(); }
  private tick(status: string, result: Record<string, any> = {}) { this.lastTickStatus = status; return { status, ...result, externalApiRequests: Number(result.externalApiRequests ?? 0) }; }
  private runId() { return `daily-bootstrap-${new Date().toISOString().replace(/[-:.TZ]/g, "")}-${randomUUID().slice(0, 8)}`; }
  private normalize(value: string) { return value.normalize("NFKC").toLocaleLowerCase("en-US").replace(/[\s._'’-]+/g, ""); }
}
