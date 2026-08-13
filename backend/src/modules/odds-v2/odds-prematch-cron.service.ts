import { Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { SyncStatus } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { isBusinessDayReady } from "../../common/bootstrap/business-day-bootstrap-state";
import {
  externalSchedulersDisabled,
  oddsPrematchCronEnabled,
  oddsPrematchCronRequested,
  sportterySchedulerDisabled,
} from "../../common/scheduler/scheduler-flags";
import { MatchTimeService } from "../match-time/match-time.service";
import { apiFootballQuotaWindow } from "./api-football-quota-window";
import { ApiFootballQuotaRefreshService } from "./api-football-quota-refresh.service";
import { ODDS_BUDGET_BUCKETS, OddsBudgetGuard } from "./odds-budget-guard.service";
import { OddsPreMatchRequestPlanner } from "./odds-prematch-request-planner.service";
import { OddsPreMatchWorkerService } from "./odds-prematch-worker.service";

const ADVISORY_LOCK_KEY = 17_462_004;
const QUOTA_REFRESH_MIN_INTERVAL_MS = 15 * 60_000;
const WORKER_BATCH_SIZE = 2;
const MAX_REQUESTS_PER_SECOND = 4;

type PlanItem = Awaited<ReturnType<OddsPreMatchRequestPlanner["planForExecution"]>>["planned"][number];

@Injectable()
export class OddsPreMatchCronService {
  private readonly logger = new Logger(OddsPreMatchCronService.name);
  private running = false;
  private lastTickAt: string | null = null;
  private lastTickStatus = "NOT_STARTED";

  constructor(
    private readonly prisma: PrismaService,
    private readonly time: MatchTimeService,
    private readonly budget: OddsBudgetGuard,
    private readonly quotaRefresh: ApiFootballQuotaRefreshService,
    private readonly planner: OddsPreMatchRequestPlanner,
    private readonly worker: OddsPreMatchWorkerService,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async runScheduled() {
    this.lastTickAt = new Date().toISOString();
    if (!oddsPrematchCronEnabled()) {
      this.lastTickStatus = "PREMATCH_CRON_DISABLED_SAFE";
      return { status: this.lastTickStatus, externalRequests: 0 };
    }
    const businessDate = this.time.getRange().jingCaiDate;
    if (!(await isBusinessDayReady(this.prisma, businessDate))) {
      this.lastTickStatus = "NO_BUSINESS_DAY_DATA";
      return { status: this.lastTickStatus, businessDate, externalRequests: 0 };
    }
    if (this.running) {
      this.lastTickStatus = "SKIPPED_LOCKED";
      await this.writeLockedLog("LOCAL_MUTEX");
      return { status: "SKIPPED_LOCKED", externalRequests: 0 };
    }

    this.running = true;
    try {
      const result: any = await this.prisma.$transaction(async (tx) => {
        const lock = await tx.$queryRawUnsafe<Array<{ locked: boolean }>>(
          "SELECT pg_try_advisory_xact_lock($1)::boolean AS locked",
          ADVISORY_LOCK_KEY,
        );
        if (!lock[0]?.locked) return { status: "SKIPPED_LOCKED", lockOwner: "OTHER_PROCESS", externalRequests: 0 };
        return this.runLocked();
      }, { maxWait: 2_000, timeout: 5 * 60_000 });
      if (result.status === "SKIPPED_LOCKED") await this.writeLockedLog(String(result.lockOwner ?? "OTHER_PROCESS"));
      this.lastTickStatus = result.status;
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const result = { status: "CRON_FAILED", error: message, externalRequests: 0 };
      await this.writeRunLog({
        runId: this.runId(), startedAt: this.lastTickAt, finishedAt: new Date().toISOString(), durationMs: 0,
        businessDate: this.time.getRange().jingCaiDate, resultStatus: result.status, error: message,
        actualRequestCost: 0, executedFixtures: 0, committedFixtures: 0, noOddsFixtures: 0, failedFixtures: 1,
      }, SyncStatus.FAILED).catch(() => undefined);
      this.lastTickStatus = result.status;
      this.logger.error(`[PREMATCH CRON] ${message}`);
      return result;
    } finally {
      this.running = false;
    }
  }

  async status() {
    const businessDate = this.time.getRange().jingCaiDate;
    const businessDayReady = await isBusinessDayReady(this.prisma, businessDate);
    const window = this.time.getChinaLotteryBusinessWindow(businessDate);
    const [latest, cost, quota, dbLocked] = await Promise.all([
      this.prisma.syncLog.findFirst({
        where: { provider: "API_FOOTBALL", type: "ODDS_PREMATCH_CRON" },
        orderBy: { createdAt: "desc" }, select: { createdAt: true, requestCount: true, message: true },
      }),
      this.prisma.syncLog.aggregate({
        where: { provider: "API_FOOTBALL", type: "ODDS_PREMATCH_EXECUTE", createdAt: { gte: window.startUtc, lt: window.endUtc } },
        _sum: { requestCount: true },
      }),
      this.budget.current(),
      this.databaseLockStatus(),
    ]);
    const latestPayload = this.parse(latest?.message);
    const now = new Date();
    const interval = 5 * 60_000;
    const next = new Date(Math.floor(now.getTime() / interval) * interval + interval);
    return {
      enabled: oddsPrematchCronEnabled(),
      requested: oddsPrematchCronRequested(),
      schedulerSafety: {
        externalSchedulersDisabled: externalSchedulersDisabled(),
        sportterySchedulerDisabled: sportterySchedulerDisabled(),
        matchSyncCron: "OFF", liveStatusV2: "OFF", legacyOddsCron: "OFF", liveOddsCron: "OFF", aiOdds: "OFF",
      },
      lastTickAt: this.lastTickAt,
      lastTickStatus: this.lastTickStatus,
      lastRunAt: latest?.createdAt.toISOString() ?? null,
      lastRunStatus: latestPayload.resultStatus ?? null,
      lastRunCost: latest?.requestCount ?? 0,
      dailyPrematchCost: cost._sum.requestCount ?? 0,
      dailyBudget: ODDS_BUDGET_BUCKETS.ODDS_PREMATCH,
      currentQuota: quota,
      quotaFreshness: quota.freshness,
      nextCronApprox: next.toISOString(),
      lockStatus: this.running || dbLocked ? "LOCKED" : "AVAILABLE",
      workerConcurrency: WORKER_BATCH_SIZE,
      maxRequestsPerSecond: MAX_REQUESTS_PER_SECOND,
      businessDate,
      businessDayReady,
    };
  }

  private async runLocked() {
    const started = Date.now();
    const startedAt = new Date();
    const runId = this.runId(startedAt);
    const businessDate = this.time.getRange().jingCaiDate;
    let quotaRefreshAttempted = false;
    let quotaRefreshRequestCost = 0;
    let quotaBefore = await this.budget.current();

    if (quotaBefore.freshness !== "CURRENT") {
      const recentAttempt = await this.prisma.syncLog.findFirst({
        where: {
          provider: "API_FOOTBALL", type: "ODDS_PREMATCH_CRON",
          createdAt: { gte: new Date(Date.now() - QUOTA_REFRESH_MIN_INTERVAL_MS) },
          message: { contains: "\"quotaRefreshAttempted\":true" },
        },
        select: { createdAt: true }, orderBy: { createdAt: "desc" },
      });
      if (!recentAttempt) {
        quotaRefreshAttempted = true;
        quotaRefreshRequestCost = 1;
        try { await this.quotaRefresh.refresh(); }
        catch (error) {
          return this.finishRun({
            runId, startedAt, businessDate, resultStatus: "QUOTA_REFRESH_REQUIRED",
            error: error instanceof Error ? error.message : String(error), quotaRefreshAttempted, quotaRefreshRequestCost,
            quotaBefore, quotaAfter: await this.budget.current(), plannerCandidates: 0, plannedRequests: 0,
            executedFixtures: 0, committedFixtures: 0, noOddsFixtures: 0, failedFixtures: 0,
            skippedBudget: 0, skippedAlreadyCaptured: 0, skippedLock: 0, actualRequestCost: quotaRefreshRequestCost,
            nodeLogs: [], started,
          }, SyncStatus.FAILED);
        }
      }
      quotaBefore = await this.budget.current();
    }

    if (quotaBefore.freshness !== "CURRENT") {
      return this.finishRun({
        runId, startedAt, businessDate, resultStatus: "QUOTA_REFRESH_REQUIRED", quotaRefreshAttempted, quotaRefreshRequestCost,
        quotaBefore, quotaAfter: quotaBefore, plannerCandidates: 0, plannedRequests: 0,
        executedFixtures: 0, committedFixtures: 0, noOddsFixtures: 0, failedFixtures: 0,
        skippedBudget: 0, skippedAlreadyCaptured: 0, skippedLock: 0, actualRequestCost: quotaRefreshRequestCost,
        nodeLogs: [], started,
      }, SyncStatus.FAILED);
    }
    const ratio = quotaBefore.dailyLimit > 0 ? quotaBefore.dailyRemaining / quotaBefore.dailyLimit : 0;
    if (ratio < 0.1) {
      return this.finishRun({
        runId, startedAt, businessDate, resultStatus: "STOP_ODDS", quotaRefreshAttempted, quotaRefreshRequestCost,
        quotaBefore, quotaAfter: quotaBefore, plannerCandidates: 0, plannedRequests: 0,
        executedFixtures: 0, committedFixtures: 0, noOddsFixtures: 0, failedFixtures: 0,
        skippedBudget: 0, skippedAlreadyCaptured: 0, skippedLock: 0, actualRequestCost: quotaRefreshRequestCost,
        nodeLogs: [], started,
      }, SyncStatus.LIMIT_REACHED);
    }

    const prematchConsumed = await this.dailyPrematchCost(businessDate);
    const plan = await this.planner.planForExecution({ businessDate }, { quota: quotaBefore, prematchConsumed });
    const unique = this.uniquePlanItems(plan.planned).slice(0, Math.max(0, ODDS_BUDGET_BUCKETS.ODDS_PREMATCH - prematchConsumed));
    if (unique.length === 0) {
      return this.finishRun({
        runId, startedAt, businessDate, resultStatus: "NO_DUE_PLAN", quotaRefreshAttempted, quotaRefreshRequestCost,
        quotaBefore, quotaAfter: quotaBefore, plannerCandidates: plan.scheduledCandidates, plannedRequests: 0,
        executedFixtures: 0, committedFixtures: 0, noOddsFixtures: 0, failedFixtures: 0,
        skippedBudget: plan.skipped.budgetGuard, skippedAlreadyCaptured: plan.skipped.alreadyCaptured, skippedLock: 0,
        actualRequestCost: quotaRefreshRequestCost, nodeLogs: [], started,
      }, SyncStatus.SUCCESS);
    }

    const workerRuns: any[] = [];
    let resultStatus = "SUCCESS";
    let oddsRequestCost = 0;
    let previousRemaining = quotaBefore.dailyRemaining;
    for (let index = 0; index < unique.length; index += WORKER_BATCH_SIZE) {
      const chunk = unique.slice(index, index + WORKER_BATCH_SIZE);
      const run = await this.worker.execute({ businessDate, planItemIds: chunk.map((item) => item.planItemId) });
      workerRuns.push({ run, chunk });
      const charged = Number(run.actualRequestCost ?? 0);
      oddsRequestCost += charged;
      const after = await this.budget.current();
      const observedDrop = Math.max(0, previousRemaining - after.dailyRemaining);
      if (observedDrop > charged + 2) { resultStatus = "UNEXPECTED_QUOTA_DROP"; break; }
      previousRemaining = after.dailyRemaining;
      const severe = (run.results ?? []).some((item: any) => ["NON_RETRYABLE_CONFIG", "RATE_LIMITED", "LIMIT_REACHED"].includes(item.status));
      if (severe) {
        resultStatus = (run.results ?? []).find((item: any) => ["NON_RETRYABLE_CONFIG", "RATE_LIMITED", "LIMIT_REACHED"].includes(item.status))?.status ?? "ABORT_BATCH";
        break;
      }
      if (run.status !== "SUCCESS") { resultStatus = "PARTIAL"; break; }
    }

    const nodeLogs = workerRuns.flatMap(({ run, chunk }) => (run.results ?? []).map((result: any) => {
      const item = chunk.find((candidate: PlanItem) => candidate.fixtureId === result.fixtureId);
      return {
        fixtureId: result.fixtureId, matchId: item?.matchId ?? null, officialCode: item?.officialCode ?? null,
        dueNode: item?.dueNode ?? null, priority: item?.priority ?? null, requestCount: result.actualRequestCost ?? 0,
        result: result.status, createdSnapshots: result.createdSnapshots ?? 0, createdSelections: result.createdSelections ?? 0,
        updatedLatest: result.updatedLatest ?? 0, nodeDisposition: result.cursorDisposition ?? "NOT_SUBMITTED",
      };
    }));
    const quotaAfter = await this.budget.current();
    const committedFixtures = nodeLogs.filter((item) => item.result === "COMMITTED").length;
    const noOddsFixtures = nodeLogs.filter((item) => item.result === "REQUEST_SUCCESS_NO_ODDS").length;
    const failedFixtures = nodeLogs.length - committedFixtures - noOddsFixtures;
    const createdSnapshots = nodeLogs.reduce((sum, item) => sum + item.createdSnapshots, 0);
    const possibleDedupeFailure = committedFixtures > 0 && createdSnapshots > committedFixtures * 24;
    if (possibleDedupeFailure && resultStatus === "SUCCESS") resultStatus = "POSSIBLE_DEDUPE_FAILURE";
    const status = resultStatus === "SUCCESS" ? SyncStatus.SUCCESS
      : resultStatus === "LIMIT_REACHED" || resultStatus === "RATE_LIMITED" || resultStatus === "STOP_ODDS" ? SyncStatus.LIMIT_REACHED
      : SyncStatus.FAILED;
    return this.finishRun({
      runId, startedAt, businessDate, resultStatus, quotaRefreshAttempted, quotaRefreshRequestCost,
      quotaBefore, quotaAfter, quotaLevel: this.quotaLevel(quotaAfter), plannerCandidates: plan.scheduledCandidates,
      plannedRequests: unique.length, executedFixtures: nodeLogs.length, committedFixtures, noOddsFixtures, failedFixtures,
      skippedBudget: plan.skipped.budgetGuard, skippedAlreadyCaptured: plan.skipped.alreadyCaptured, skippedLock: 0,
      actualRequestCost: quotaRefreshRequestCost + oddsRequestCost, oddsRequestCost, nodeLogs, possibleDedupeFailure,
      databaseGrowth: {
        createdSnapshots, createdSelections: nodeLogs.reduce((sum, item) => sum + item.createdSelections, 0),
        updatedLatest: nodeLogs.reduce((sum, item) => sum + item.updatedLatest, 0),
      },
      started,
    }, status);
  }

  private async finishRun(input: Record<string, any>, status: SyncStatus) {
    const payload: Record<string, any> = {
      ...input,
      startedAt: input.startedAt instanceof Date ? input.startedAt.toISOString() : input.startedAt,
      finishedAt: new Date().toISOString(),
      durationMs: Date.now() - Number(input.started),
      dailyRemainingBefore: input.quotaBefore?.dailyRemaining ?? null,
      dailyRemainingAfter: input.quotaAfter?.dailyRemaining ?? null,
      quotaFreshness: input.quotaAfter?.freshness ?? input.quotaBefore?.freshness ?? "UNKNOWN_QUOTA",
      workerConcurrency: WORKER_BATCH_SIZE,
      maxRequestsPerSecond: MAX_REQUESTS_PER_SECOND,
    };
    delete payload.started;
    await this.writeRunLog(payload, status);
    this.logger.log(`[PREMATCH CRON] ${JSON.stringify({ runId: payload.runId, status: payload.resultStatus, cost: payload.actualRequestCost })}`);
    return { status: payload.resultStatus, ...payload, externalRequests: payload.actualRequestCost };
  }

  private writeRunLog(payload: Record<string, any>, status: SyncStatus) {
    return this.prisma.syncLog.create({ data: {
      provider: "API_FOOTBALL", type: "ODDS_PREMATCH_CRON", syncType: "ODDS", status,
      requestCount: Number(payload.actualRequestCost ?? 0), successCount: Number(payload.committedFixtures ?? 0) + Number(payload.noOddsFixtures ?? 0),
      failedCount: Number(payload.failedFixtures ?? 0), apiRemaining: payload.dailyRemainingAfter ?? null,
      message: JSON.stringify(payload), syncDuration: Number(payload.durationMs ?? 0),
      recordCount: Number(payload.databaseGrowth?.createdSnapshots ?? 0),
    }});
  }

  private async writeLockedLog(owner: string) {
    const now = new Date();
    return this.writeRunLog({
      runId: this.runId(now), startedAt: now.toISOString(), finishedAt: now.toISOString(), durationMs: 0,
      businessDate: this.time.getRange().jingCaiDate, resultStatus: "SKIPPED_LOCKED", lockOwner: owner,
      plannerCandidates: 0, plannedRequests: 0, executedFixtures: 0, committedFixtures: 0, noOddsFixtures: 0,
      failedFixtures: 0, skippedBudget: 0, skippedAlreadyCaptured: 0, skippedLock: 1,
      actualRequestCost: 0, dailyRemainingBefore: null, dailyRemainingAfter: null, quotaFreshness: "UNKNOWN_QUOTA",
      nodeLogs: [],
    }, SyncStatus.SUCCESS);
  }

  private async dailyPrematchCost(businessDate: string) {
    const window = this.time.getChinaLotteryBusinessWindow(businessDate);
    const result = await this.prisma.syncLog.aggregate({
      where: { provider: "API_FOOTBALL", type: "ODDS_PREMATCH_EXECUTE", createdAt: { gte: window.startUtc, lt: window.endUtc } },
      _sum: { requestCount: true },
    });
    return result._sum.requestCount ?? 0;
  }

  private uniquePlanItems(items: PlanItem[]) {
    const seen = new Set<string>();
    return items.filter((item) => {
      const key = `${item.fixtureId}:${item.dueNode}`;
      if (seen.has(key)) return false;
      seen.add(key); return true;
    });
  }

  private quotaLevel(quota: { dailyLimit: number; dailyRemaining: number }) {
    const ratio = quota.dailyLimit > 0 ? quota.dailyRemaining / quota.dailyLimit : 0;
    return ratio > 0.4 ? "NORMAL" : ratio >= 0.2 ? "DEGRADED" : ratio >= 0.1 ? "CRITICAL" : "STOP_ODDS";
  }

  private async databaseLockStatus() {
    try {
      const rows = await this.prisma.$queryRawUnsafe<Array<{ locked: boolean }>>(
        "SELECT EXISTS (SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND classid = 0 AND objid = $1::oid) AS locked",
        ADVISORY_LOCK_KEY,
      );
      return Boolean(rows[0]?.locked);
    } catch { return this.running; }
  }

  private parse(value?: string | null) {
    try { return JSON.parse(value ?? "{}") as Record<string, any>; }
    catch { return {} as Record<string, any>; }
  }

  private runId(at = new Date()) { return `prematch-${at.toISOString().replace(/[-:.TZ]/g, "")}`; }
}
