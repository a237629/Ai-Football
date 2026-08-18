import "dotenv/config";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma/prisma.service";
import { HistoricalFormDailyPipeline } from "../src/modules/phase7a/historical-form-daily-pipeline.service";

const businessDate = "2026-08-13";

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ["error"] });
  const pipeline = app.get(HistoricalFormDailyPipeline);
  const prisma = app.get(PrismaService);
  try {
    const scheduler = await pipeline.runScheduledTest(businessDate);
    const status = await pipeline.status(businessDate);
    const run = await prisma.historicalPipelineRun.findFirstOrThrow({ where: { businessDate, phase: "7F.1" }, orderBy: { createdAt: "desc" }, include: { steps: true, replayResult: true } });
    const observations = await prisma.observationCombo.findMany({ where: { businessDate }, orderBy: { comboId: "asc" } });
    const snapshots = await prisma.historicalFormSnapshot.count({ where: { businessDate } });
    const autoExecution = await prisma.observationCombo.count({ where: { businessDate, status: "AUTO_EXECUTION" } });
    const fixtureRows = await prisma.historicalFixtureRaw.count();
    const checks = {
      schedulerTriggered: scheduler.status === "SUCCESS",
      budgetReset: run.steps.find((step) => step.name === "BUDGET_RESET")?.status === "SUCCESS",
      fixturePersistence: fixtureRows >= 10 && run.steps.find((step) => step.name === "RAW_FIXTURE_PERSISTENCE")?.status === "SUCCESS",
      replayNoProvider: run.replayResult?.providerRequests === 0 && run.replayResult?.source === "DATABASE" && run.replayResult.success,
      identity: run.steps.find((step) => step.name === "TEAM_IDENTITY_RESOLVE")?.status === "SUCCESS",
      formSnapshots: snapshots > 0 && run.steps.find((step) => step.name === "RECENT_FORM_CALCULATION")?.status === "SUCCESS",
      comboEvaluation: run.steps.find((step) => step.name === "COMBO_EVALUATION")?.status === "SUCCESS",
      observations: observations.length === 2 && observations.every((item) => item.status === "OBSERVING"),
      noAutoExecution: autoExecution === 0,
      allStepsIndependent: run.steps.length === 9 && run.steps.every((step) => step.status === "SUCCESS"),
    };
    const pass = Object.values(checks).every(Boolean) && run.status === "SUCCESS";
    const output = { phase: "7F.1", businessDate, result: pass ? "PASS" : "FAIL", scheduler, status, runId: String(run.id), replay: run.replayResult, fixtures: fixtureRows, snapshots, combos: observations.map((item) => item.comboId), autoExecution, checks };
    console.log(JSON.stringify(output, (_, value) => typeof value === "bigint" ? value.toString() : value, 2));
    if (!pass) process.exitCode = 1;
  } finally { await app.close(); }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
