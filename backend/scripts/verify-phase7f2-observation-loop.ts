import "dotenv/config";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma/prisma.service";
import { ObservationLoopService } from "../src/modules/phase7a/observation-loop.service";

const businessDate = "2026-08-16";

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ["error"] });
  const prisma = app.get(PrismaService), loop = app.get(ObservationLoopService);
  try {
    const fixtures = await prisma.historicalFixtureRaw.findMany({ where: { date: { lt: new Date() } }, orderBy: { date: "desc" }, take: 3 });
    if (fixtures.length !== 3) throw new Error("THREE_REAL_FIXTURES_REQUIRED");
    const definitions = fixtures.map((fixture, index) => ({ comboId: index === 0 ? "OBS-70-A" : index === 1 ? "OBS-60-A" : "OBS-70-B", fixture, predictedTeamId: index === 2 ? fixture.awayTeamId : fixture.homeTeamId, score: index === 0 ? 74 : index === 1 ? 62 : 71, confidence: index === 1 ? 74 : 88, riskLevel: index === 1 ? "MEDIUM" : "LOW" }));
    for (const item of definitions) {
      const selection = [{ fixtureId: item.fixture.fixtureId, teamId: item.predictedTeamId, prediction: `TEAM_WIN:${item.predictedTeamId}` }];
      await prisma.historicalComboEvaluation.upsert({ where: { comboId_businessDate: { comboId: item.comboId, businessDate } }, update: { fixturesJson: selection, historicalScore: item.score, confidence: item.confidence, riskLevel: item.riskLevel, budgetUsed: 0, source: "REAL_HISTORICAL_FORM", mode: "OBSERVATION_TEST", detailsJson: { historicalVersion: "historical-form-v1", realFixture: true } }, create: { comboId: item.comboId, businessDate, fixturesJson: selection, historicalScore: item.score, confidence: item.confidence, riskLevel: item.riskLevel, budgetUsed: 0, source: "REAL_HISTORICAL_FORM", mode: "OBSERVATION_TEST", detailsJson: { historicalVersion: "historical-form-v1", realFixture: true } } });
      await prisma.observationCombo.upsert({ where: { comboId_businessDate: { comboId: item.comboId, businessDate } }, update: { selection, modelVersion: "existing-core-unchanged", historicalVersion: "historical-form-v1", status: "OBSERVING" }, create: { comboId: item.comboId, businessDate, selection, modelVersion: "existing-core-unchanged", historicalVersion: "historical-form-v1", status: "OBSERVING" } });
    }
    const result = await loop.run(businessDate, "TEST");
    const [results, metrics, drift, cycle, errors, dashboard, autoExecution, comboPlans] = await Promise.all([
      prisma.observationResult.findMany({ where: { businessDate } }), prisma.dailyObservationMetric.findMany({ where: { businessDate }, orderBy: { tier: "asc" } }), prisma.observationDriftStatus.findUnique({ where: { businessDate } }), prisma.observationCycle.findFirst({ where: { startDate: { lte: businessDate }, endDate: { gte: businessDate } } }), prisma.observationError.findMany({ where: { businessDate } }), loop.dashboard("30d", businessDate), prisma.observationCombo.count({ where: { businessDate, status: "AUTO_EXECUTION" } }), prisma.comboPlan.count({ where: { businessDate } }),
    ]);
    const checks = { created: results.length === 3, settled: results.every((row) => ["WIN", "LOSS", "VOID"].includes(row.resultStatus) && row.settledAt), fixtureIdentity: new Set(results.map((r) => r.fixtureId)).size === 3 && results.every((r) => fixtures.some((f) => f.fixtureId === r.fixtureId)), performance: metrics.length === 3, drift: Boolean(drift && ["NORMAL", "WARNING", "CRITICAL"].includes(drift.status)), dashboard: dashboard.total >= 3 && dashboard.settled >= 3, cycle: cycle?.days === 7 && cycle.status === "RUNNING", noErrors: errors.length === 0, autoExecutionOff: autoExecution === 0 && comboPlans === 0, historicalVersionFrozen: definitions.length === await prisma.observationCombo.count({ where: { businessDate, historicalVersion: "historical-form-v1" } }) };
    const pass = result.status === "SUCCESS" && Object.values(checks).every(Boolean);
    console.log(JSON.stringify({ phase: "7F.2", businessDate, result: pass ? "PASS" : "FAIL", observationLoop: result, observationResults: results, performance: metrics, drift, dashboard, cycle, errors, autoExecution, comboPlans, checks }, (_, value) => typeof value === "bigint" ? value.toString() : value, 2));
    if (!pass) process.exitCode = 1;
  } finally { await app.close(); }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
