import { NestFactory } from "@nestjs/core";
import { AppModule } from "../src/app.module";
import { MatchTimeService } from "../src/modules/match-time/match-time.service";
import { TeamAssetResolver } from "../src/modules/team-identity/team-asset-resolver.service";
import { HistoricalFormDailyPipeline } from "../src/modules/phase7a/historical-form-daily-pipeline.service";
import { AnalysisV1Service } from "../src/modules/phase7a/analysis-v1.service";
import { AnalysisCoverageBackfillService } from "../src/modules/phase7a/analysis-coverage-backfill.service";
import { DailyAIReportService } from "../src/modules/phase7a/daily-ai-report.service";
import { ComboEngineV1Service } from "../src/modules/phase7a/combo-engine-v1.service";
import { TradingLabV1Service } from "../src/modules/phase7a/trading-lab-v1.service";

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ["error", "warn"] });
  try {
    const args = process.argv.slice(2);
    const date = args.find((value) => /^\d{4}-\d{2}-\d{2}$/.test(value)) ?? app.get(MatchTimeService).getRange().jingCaiDate;
    const analysisOnly = args.includes("--analysis-only");
    const skipAssets = args.includes("--skip-assets");
    const stages: Record<string, unknown> = {};
    if (!analysisOnly) {
      if (!skipAssets) stages.teamAssets = await app.get(TeamAssetResolver).resolveBusinessDate(date);
      stages.historicalForms = await app.get(HistoricalFormDailyPipeline).execute(date, "SCHEDULED_TEST");
    }
    stages.analysisV1 = await app.get(AnalysisV1Service).generate({ businessDate: date, limit: 100 });
    stages.analysisCoverage = await app.get(AnalysisCoverageBackfillService).run(date, { force: !analysisOnly });
    stages.dailyReport = await app.get(DailyAIReportService).generate(date);
    stages.combos = await app.get(ComboEngineV1Service).generate({ businessDate: date });
    stages.challenge = await app.get(TradingLabV1Service).ensurePublicDailyPlan(date);
    console.log(JSON.stringify({ status: "COMPLETE", businessDate: date, stages }, (_, value) => typeof value === "bigint" ? value.toString() : value, 2));
  } finally {
    await app.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
