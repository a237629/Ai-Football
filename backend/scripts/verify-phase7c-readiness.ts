import "dotenv/config";
import { PrismaService } from "../src/prisma/prisma.service";
import { MatchTimeService } from "../src/modules/match-time/match-time.service";
import { Phase7ReadinessService } from "../src/modules/phase7a/phase7-readiness.service";
import { AnalysisV1Service } from "../src/modules/phase7a/analysis-v1.service";
import { ComboEngineV1Service } from "../src/modules/phase7a/combo-engine-v1.service";
import { MembershipFeatureGateService } from "../src/modules/phase7a/membership-feature-gate.service";
import { EntitlementService } from "../src/modules/commercial/entitlement.service";
import { SubscriptionProductService } from "../src/modules/commercial/subscription-product.service";
import { TradingLabV1Service } from "../src/modules/phase7a/trading-lab-v1.service";
import { DecisionTierService } from "../src/modules/phase7a/decision-tier.service";

async function main() {
  const prisma = new PrismaService(); await prisma.$connect();
  const time = new MatchTimeService(); const businessDate = "2026-08-11";
  const readiness = new Phase7ReadinessService(prisma, time);
  const analysis = new AnalysisV1Service(prisma, time);
  const combo = new ComboEngineV1Service(prisma, time, new DecisionTierService(prisma));
  const membership = new MembershipFeatureGateService(prisma, new EntitlementService(prisma), new SubscriptionProductService(prisma));
  const trading = new TradingLabV1Service(prisma, time, membership);
  const before = await readiness.get(businessDate);
  const generated = await analysis.generate({ businessDate, limit: 10 });
  const after = await readiness.get(businessDate);
  const comboResult = await combo.generate({ businessDate });
  const challenge = await trading.ensurePublicDailyPlan(businessDate);
  const beforeByMatch = new Map(before.matrix.map((row: any) => [row.matchId, row.current]));
  const changes = after.matrix.filter((row: any) => row.matchId != null).map((row: any) => ({ officialCode: row.officialCode, matchId: row.matchId, beforeCompleteness: (beforeByMatch.get(row.matchId) as any)?.dataCompletenessScore ?? 0, afterCompleteness: row.current.dataCompletenessScore, beforeConfidence: (beforeByMatch.get(row.matchId) as any)?.confidence ?? 0, afterConfidence: row.current.confidence }));
  const result = { businessDate, readinessBefore: { status: before.status, summary: before.summary, matrix: before.matrix }, analysis: generated, readinessAfter: { status: after.status, summary: after.summary, matrix: after.matrix }, changes, combo: comboResult, challenge, costs: { directApiFootballRequests: 0, sportteryRequests: 0, llmRequests: 0 } };
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  await prisma.$disconnect();
  if (after.currentJingcaiEntries !== 10 || after.identityReady !== 8 || generated.created !== 8) process.exitCode = 1;
}

void main().catch((error) => { console.error(error); process.exitCode = 1; });
