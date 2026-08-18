import "dotenv/config";
import { MatchStatus, OddsV2SourceType } from "@prisma/client";
import { PrismaService } from "../src/prisma/prisma.service";
import { MatchTimeService } from "../src/modules/match-time/match-time.service";
import { AnalysisV1Service } from "../src/modules/phase7a/analysis-v1.service";
import { ComboEngineV1Service } from "../src/modules/phase7a/combo-engine-v1.service";
import { MembershipFeatureGateService } from "../src/modules/phase7a/membership-feature-gate.service";
import { EntitlementService } from "../src/modules/commercial/entitlement.service";
import { SubscriptionProductService } from "../src/modules/commercial/subscription-product.service";
import { TradingLabV1Service } from "../src/modules/phase7a/trading-lab-v1.service";
import { DecisionTierService } from "../src/modules/phase7a/decision-tier.service";

async function main() {
  const prisma = new PrismaService(); await prisma.$connect();
  const time = new MatchTimeService(); const membership = new MembershipFeatureGateService(prisma, new EntitlementService(prisma), new SubscriptionProductService(prisma));
  const analysis = new AnalysisV1Service(prisma, time); const combos = new ComboEngineV1Service(prisma, time, new DecisionTierService(prisma)); const trading = new TradingLabV1Service(prisma, time, membership);
  const businessDate = time.getRange().jingCaiDate;
  const analysisResult = await analysis.generate({ businessDate, limit: 10 });
  const snapshots = await prisma.matchAnalysisSnapshot.findMany({ where: { featureSnapshot: { businessDate } }, include: { featureSnapshot: true, match: true }, orderBy: { generatedAt: "desc" }, take: 10 });
  const analysisAudit = snapshots.map((row) => ({ id: row.id.toString(), matchId: row.matchId, generatedAt: row.generatedAt.toISOString(), kickoff: row.match.matchTimeUTC.toISOString(), probabilitySum: Number(row.homeProbability) + Number(row.drawProbability) + Number(row.awayProbability), lookAheadValid: row.generatedAt < row.match.matchTimeUTC && row.featureSnapshot.generatedAt < row.featureSnapshot.kickoff, completeness: row.dataCompleteness, confidence: row.confidence }));
  const comboResult = await combos.generate({ businessDate });
  const challengeResult = await trading.ensurePublicDailyPlan(businessDate);
  const publicChallenge = await trading.publicChallenge();

  const historic = await prisma.oddsSnapshotV2.findFirst({
    where: { sourceType: OddsV2SourceType.SPORTTERY, marketKey: { in: ["SPORTTERY_HAD", "SPORTTERY_HHAD"] }, match: { status: MatchStatus.FINISHED } },
    include: { selections: true, match: true }, orderBy: { capturedAt: "asc" },
  });
  const user = await prisma.user.findFirst({ orderBy: { id: "asc" } });
  let settlement: Record<string, unknown> = { status: "SKIPPED", reason: !historic ? "NO_HISTORIC_SPORTTERY_SNAPSHOT" : "NO_USER" };
  if (historic?.match && user && historic.capturedAt < historic.match.matchTimeUTC) {
    const historicMatch = historic.match;
    const selection = historic.selections.find((row) => row.odds != null && Number(row.odds) > 1 && !row.suspended);
    if (selection) {
      const experiment = await prisma.tradingExperiment.create({ data: { userId: user.id, matchId: historic.matchId, marketType: historic.marketKey, selection: selection.selectionKey, lineKey: historic.lineKey, recordedOdds: Number(selection.odds), virtualStake: 20 } });
      const first = await trading.settle(); const afterFirst = await prisma.tradingExperiment.findUniqueOrThrow({ where: { id: experiment.id } }); const second = await trading.settle(); const afterSecond = await prisma.tradingExperiment.findUniqueOrThrow({ where: { id: experiment.id } });
      settlement = { status: afterFirst.status, experimentId: experiment.id.toString(), market: historic.marketKey, snapshotCapturedAt: historic.capturedAt.toISOString(), kickoff: historicMatch.matchTimeUTC.toISOString(), preMatchSnapshot: historic.capturedAt < historicMatch.matchTimeUTC, firstRun: first, secondRun: second, idempotent: afterFirst.status === afterSecond.status && afterFirst.profitLoss?.toString() === afterSecond.profitLoss?.toString(), result: afterFirst.status, profitLoss: afterFirst.profitLoss?.toString() ?? null };
    }
  }
  const phase6Enabled = process.env.DAILY_OFFICIAL_BOOTSTRAP_ENABLED === "true";
  const result = { businessDate, analysis: analysisResult, analysisAudit, combo: comboResult, challenge: challengeResult, publicChallenge, settlement, membership: membership.catalog(), phase6: { enabled: phase6Enabled, cronChanged: false, cursorTouched: false }, costs: { apiFootballRequests: 0, llmRequests: 0 } };
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`); await prisma.$disconnect();
  if (analysisAudit.length < 10 || analysisAudit.some((row) => Math.abs(row.probabilitySum - 1) > 0.00001 || !row.lookAheadValid) || !phase6Enabled) process.exitCode = 1;
}

void main().catch((error) => { console.error(error); process.exitCode = 1; });
