import "dotenv/config";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma/prisma.service";
import { HistoricalFormDailyPipeline } from "../src/modules/phase7a/historical-form-daily-pipeline.service";

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ["error"] });
  const pipeline = app.get(HistoricalFormDailyPipeline);
  const prisma = app.get(PrismaService);
  try {
    await prisma.historicalBudgetLedger.create({ data: { businessDate: "2026-08-14", resource: "PROVIDER_REQUEST", status: "CONSUMED", budgetLimit: 20, budgetUsed: 21, remaining: -1, mode: "FAILURE_TEST", detailsJson: { intentional: true } } });
    const failed = await pipeline.runScheduledTest("2026-08-14");
    const failedRun = await prisma.historicalPipelineRun.findFirstOrThrow({ where: { businessDate: "2026-08-14" }, orderBy: { createdAt: "desc" }, include: { steps: true } });
    const recovered = await pipeline.runScheduledTest("2026-08-15");
    const recoveredRun = await prisma.historicalPipelineRun.findFirstOrThrow({ where: { businessDate: "2026-08-15" }, orderBy: { createdAt: "desc" }, include: { steps: true } });
    const checks = {
      failurePersisted: failed.status === "FAILED" && failedRun.status === "FAILED" && Boolean(failedRun.errorMessage),
      failedStepRecorded: failedRun.steps.filter((step) => step.status === "FAILED").length === 1,
      downstreamBlocked: failedRun.steps.filter((step) => step.status === "BLOCKED").length === 8,
      nextBusinessDateRecovered: recovered.status === "SUCCESS" && recoveredRun.status === "SUCCESS" && recoveredRun.steps.every((step) => step.status === "SUCCESS"),
    };
    console.log(JSON.stringify({ result: Object.values(checks).every(Boolean) ? "PASS" : "FAIL", failed: { result: failed, runStatus: failedRun.status, errorMessage: failedRun.errorMessage, stepStatuses: failedRun.steps.map((step) => `${step.name}:${step.status}`) }, recovered: { result: recovered.status, runStatus: recoveredRun.status }, checks }, null, 2));
    if (!Object.values(checks).every(Boolean)) process.exitCode = 1;
  } finally { await app.close(); }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
