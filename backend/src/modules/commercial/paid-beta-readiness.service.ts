import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../../prisma/prisma.service";
import { MatchTimeService } from "../match-time/match-time.service";
import { DailyPipelineMetricsService } from "../operational-health/daily-pipeline-metrics.service";
import { HistoricalCoverageHealthService } from "../operational-health/historical-coverage-health.service";
import { LogoHealthService } from "../operational-health/logo-health.service";
import { PaidBetaConfigService } from "./paid-beta-config.service";

@Injectable()
export class PaidBetaReadinessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly time: MatchTimeService,
    private readonly metrics: DailyPipelineMetricsService,
    private readonly historical: HistoricalCoverageHealthService,
    private readonly logos: LogoHealthService,
    private readonly betaConfig: PaidBetaConfigService,
  ) {}

  async snapshot(date?: string) {
    const businessDate = date ?? this.time.getRange().jingCaiDate;
    const [daily, historical, logo, qrs, cohorts, combos, challenges, v3] = await Promise.all([
      this.metrics.snapshot(businessDate),
      this.historical.snapshot(businessDate),
      this.logos.snapshot(businessDate),
      this.prisma.paymentQrCode.findMany({ where: { provider: "ALIPAY_MANUAL", isTest: false }, include: { product: true }, orderBy: { id: "asc" } }),
      this.prisma.user.groupBy({ by: ["cohort"], _count: { _all: true } }),
      this.prisma.comboPlan.findMany({ where: { businessDate, status: { in: ["PUBLISHED", "EXPIRED"] } }, include: { legs: true } }),
      this.prisma.challengeDailyPlan.findMany({ where: { businessDate }, select: { id: true, planLevel: true, comboTierAtLock: true, comboPlan: { select: { qualification: true } } } }),
      this.prisma.matchAnalysisDetailSnapshot.findMany({ where: { businessDate, analysisVersion: "analysis-v3" }, orderBy: { createdAt: "desc" }, select: { aggregatedMatchId: true, scoreSnapshot: true } }),
    ]);
    const latest = new Map<number, string>();
    for (const row of v3) {
      if (latest.has(row.aggregatedMatchId)) continue;
      const grade = (row.scoreSnapshot as any)?.decision?.grade;
      latest.set(row.aggregatedMatchId, grade === "A" ? "FORMAL" : grade === "B" ? "OBSERVATION" : grade === "C" ? "DAILY_CANDIDATE" : "NONE");
    }
    const expectedComboTier = (legs: Array<{ matchId: number }>) => {
      const tiers = legs.map((leg) => latest.get(leg.matchId) ?? "NONE");
      return tiers.includes("NONE") ? "INVALID" : tiers.includes("DAILY_CANDIDATE") ? "RESEARCH" : tiers.includes("OBSERVATION") ? "OBSERVATION" : "FORMAL";
    };
    const invalidCombos = combos.filter((combo) => expectedComboTier(combo.legs) !== combo.qualification);
    const invalidChallenges = challenges.filter((plan) => plan.planLevel !== (plan.comboPlan?.qualification ?? "NONE") || plan.comboTierAtLock !== (plan.comboPlan?.qualification ?? "NONE"));
    const requiredProducts = ["PRO_MONTHLY", "PRO_PLUS_MONTHLY"];
    const qrStatus = Object.fromEntries(requiredProducts.map((code) => {
      const active = qrs.filter((row) => row.product.code === code && row.status === "ACTIVE");
      return [code, active.length === 1 ? "HEALTHY" : active.length === 0 ? "MISSING" : "MULTIPLE_ACTIVE"];
    }));
    const paymentMode = this.config.get<string>("PAYMENT_MODE") ?? "SANDBOX";
    const betaEnabled = this.betaConfig.enabled();
    const autoExecution = (this.config.get<string>("AUTO_EXECUTION") ?? "false").toLowerCase() === "true";
    const blockers = [
      paymentMode !== "ALIPAY_MANUAL" ? "PAYMENT_MODE_NOT_ALIPAY_MANUAL" : null,
      Object.values(qrStatus).some((value) => value !== "HEALTHY") ? "PRODUCTION_QR_UNHEALTHY" : null,
      daily.canonicalMatches === 0 || daily.decisionReadyMatches !== daily.canonicalMatches ? "DAILY_DECISION_COVERAGE_INCOMPLETE" : null,
      invalidCombos.length ? "COMBO_TIER_INVARIANT_FAILED" : null,
      invalidChallenges.length ? "CHALLENGE_TIER_INVARIANT_FAILED" : null,
      historical.health === "CRITICAL" ? "HISTORICAL_COVERAGE_CRITICAL" : null,
      logo.wrongLogoCount > 0 ? "WRONG_LOGO_DETECTED" : null,
      autoExecution ? "AUTO_EXECUTION_MUST_BE_FALSE" : null,
    ].filter((value): value is string => Boolean(value));
    const advisories = [historical.health === "DEGRADED" ? "HISTORICAL_COVERAGE_DEGRADED_LOCAL_REPLAY_CONTINUES" : null, logo.fallback > 0 ? `${logo.fallback}_VERIFIED_LOGO_FALLBACKS` : null, !betaEnabled ? "PAID_BETA_SWITCH_SAFELY_DISABLED" : null].filter((value): value is string => Boolean(value));
    return {
      businessDate,
      readiness: blockers.length ? "BLOCKED" : "READY",
      blockers,
      advisories,
      payment: { mode: paymentMode, betaEnabled, autoExecution, openApiAutoConfirmation: false, qrStatus, productionQrSnapshot: qrs.map((row) => ({ id: row.id.toString(), product: row.product.code, amount: row.amount, status: row.status, imageUrl: row.imageUrl, isTest: row.isTest })) },
      cohorts: Object.fromEntries(cohorts.map((row) => [row.cohort, row._count._all])),
      aiDaily: daily,
      historical,
      logo,
      tierIntegrity: { status: invalidCombos.length || invalidChallenges.length ? "FAILED" : "HEALTHY", invalidCombos: invalidCombos.map((row) => row.id.toString()), invalidChallenges: invalidChallenges.map((row) => row.id.toString()) },
      challenge: { status: invalidChallenges.length ? "FAILED" : "HEALTHY", checked: challenges.length },
    };
  }
}
