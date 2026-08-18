import { PrismaClient } from "@prisma/client";
import { config as loadEnv } from "dotenv";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { getJingCaiDayRange } from "../src/common/time/jingcai-day";

loadEnv({ path: resolve(__dirname, "../.env"), quiet: true });
const prisma = new PrismaClient();
const assert: (value: unknown, message: string) => asserts value = (value, message) => { if (!value) throw new Error(`CANARY_FAILED:${message}`); };
const unique = <T>(values: T[]) => [...new Set(values)];
const finite = (value: unknown) => Number.isFinite(Number(value));

async function main() {
  const businessDate = process.argv.find((value) => /^\d{4}-\d{2}-\d{2}$/.test(value)) ?? getJingCaiDayRange().jingCaiDate;
  const entries = await prisma.officialMarketEntry.findMany({ where: { businessDate }, select: { id: true, matchId: true } });
  const matchIds = unique(entries.flatMap((row) => row.matchId == null ? [] : [row.matchId]));
  const details = await prisma.matchAnalysisDetailSnapshot.findMany({ where: { businessDate }, select: { aggregatedMatchId: true, analysisVersion: true, analysisDataLevel: true } });
  const v2 = unique(details.filter((row) => row.analysisVersion === "analysis-v2").map((row) => row.aggregatedMatchId));
  const v3 = unique(details.filter((row) => row.analysisVersion === "analysis-v3").map((row) => row.aggregatedMatchId));
  assert(entries.length > 0 && v2.length > 0 && v3.length > 0, "1_FUNNEL_NOT_RUNNING");

  const report = await prisma.dailyAIReport.findUniqueOrThrow({ where: { businessDate } });
  const top = Array.isArray(report.topMatches) ? report.topMatches as any[] : [];
  const risks = report.riskSummary as any;
  assert(Number(risks?.scannedMatches) > 0 && top.length >= 3 && top.length <= 5, "2_FEATURED_FALLBACK_NOT_3_TO_5");

  const snapshots = await prisma.oddsSnapshotV2.findMany({ where: { matchId: { in: matchIds }, sourceType: "SPORTTERY", phase: "PRE_MATCH" }, select: { matchId: true } });
  const realMarketMatches = unique(snapshots.flatMap((row) => row.matchId == null ? [] : [row.matchId]));
  const combos = await prisma.comboPlan.findMany({ where: { businessDate, status: "PUBLISHED" }, include: { legs: { include: { sportterySnapshot: true } } } });
  assert(combos.every((row) => row.legs.length >= 2 && row.legs.every((leg) => leg.sportterySnapshot.sourceType === "SPORTTERY")), "3_COMBO_INVALID_REAL_MARKET_LEGS");

  const challenge = await prisma.aIChallenge.findFirstOrThrow({ where: { challengeType: "PUBLIC", status: "ACTIVE" } });
  const plans = await prisma.challengeDailyPlan.findMany({ where: { challengeId: challenge.id, businessDate }, include: { comboPlan: { include: { legs: { include: { sportterySnapshot: true } } } } } });
  assert(plans.length <= 1, "4_CHALLENGE_NOT_UNIQUE");
  const plan = plans[0], legs = plan?.comboPlan?.legs ?? [];
  if (plan) {
    assert(plan.status === "LOCKED" && Number(plan.virtualStake) > 0, "4_CHALLENGE_NOT_LOCKED_OR_ZERO_STAKE");
    assert(plan.planLevel !== "NONE" && legs.length >= 2 && legs.every((leg) => leg.selection && Number(leg.officialOdds) > 1 && leg.sportterySnapshot.sourceType === "SPORTTERY"), "5_CHALLENGE_FIELDS_OR_REAL_ODDS_MISSING");
    assert([plan.balanceBefore, plan.virtualStake, plan.lockedTotalOdds, plan.theoreticalReturn, plan.theoreticalProfit].every(finite), "6_NON_FINITE_CHALLENGE_VALUE");
  } else assert(combos.length === 0, "5_CHALLENGE_MISSING_WHEN_COMBO_AVAILABLE");

  const assets = await prisma.officialTeamAsset.findMany({ where: { businessDate }, select: { status: true, logoUrl: true, blockingReason: true } });
  const realAssets = assets.filter((row) => row.status === "REAL" && row.logoUrl), pendingAssets = assets.filter((row) => row.status !== "REAL");
  assert(realAssets.length > 0 && pendingAssets.every((row) => Boolean(row.blockingReason)) && !assets.some((row) => row.status === "FAILED" || row.status === "STALE"), "7_LOGO_ASSET_INTEGRITY_FAILED");

  const decisionSource = await readFile(resolve(__dirname, "../src/modules/phase7a/decision-tier.service.ts"), "utf8");
  assert(decisionSource.includes('input.analysisDataLevel === "FULL"') && decisionSource.includes("input.score >= 75") && decisionSource.includes("input.confidence >= 70") && decisionSource.includes("input.completeness >= 75") && decisionSource.includes('input.riskLevel !== "HIGH"'), "8_FORMAL_THRESHOLD_CHANGED");
  assert(process.env.AUTO_EXECUTION === "false" && process.env.PAYMENT_API_ENABLED === "false" && process.env.AUTO_PAYMENT_CONFIRM === "false", "9_REAL_EXECUTION_GUARD_NOT_OFF");

  const qr = await prisma.paymentQrCode.findMany({ where: { provider: "ALIPAY_MANUAL", isTest: false, status: "ACTIVE", product: { code: { in: ["PRO_MONTHLY", "PRO_PLUS_MONTHLY"] } } }, select: { imageUrl: true, product: { select: { code: true } } } });
  assert(process.env.PAYMENT_MODE === "ALIPAY_MANUAL" && process.env.PAID_BETA_ENABLED === "false" && new Set(qr.map((row) => row.product.code)).size === 2, "PAYMENT_REGRESSION");

  const logoSlots = entries.length * 2;
  console.log(JSON.stringify({ status: "PASS", businessDate, canaries: { funnel: { officialEntries: entries.length, canonicalMatches: matchIds.length, analysisV2: v2.length, analysisV3: v3.length }, featured: { scanned: risks.scannedMatches, displayed: top.length, formal: risks.formal, observation: risks.observation, dailyCandidate: risks.dailyCandidate }, combos: { realMarketMatches: realMarketMatches.length, plans: combos.length, levels: Object.fromEntries(["FORMAL", "OBSERVATION", "RESEARCH"].map((level) => [level, combos.filter((row) => row.qualification === level).length])) }, challenge: plan ? { plans: plans.length, status: plan.status, planLevel: plan.planLevel, virtualStake: Number(plan.virtualStake), legs: legs.length, totalOdds: Number(plan.lockedTotalOdds) } : { plans: 0, status: "NO_QUALIFYING_COMBO" }, logos: { uniqueAssets: assets.length, realAssets: realAssets.length, pendingAssets: pendingAssets.length, approximateSlotCoverage: logoSlots ? realAssets.length / assets.length : 1 }, formalThresholds: "UNCHANGED", execution: "VIRTUAL_ONLY", payment: { mode: process.env.PAYMENT_MODE, paidBetaEnabled: process.env.PAID_BETA_ENABLED, activeProductionQrProducts: qr.map((row) => row.product.code) } } }, null, 2));
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
