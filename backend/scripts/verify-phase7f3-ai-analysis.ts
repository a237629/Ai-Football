import "dotenv/config";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../src/app.module";
import { MatchAnalysisDetailService } from "../src/modules/phase7a/match-analysis-detail.service";
import { PrismaService } from "../src/prisma/prisma.service";

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ["error"] });
  try {
    const service = app.get(MatchAnalysisDetailService), prisma = app.get(PrismaService);
    const first = await service.get(3458), second = await service.get(3458), pureBd = await service.get(3473);
    const count = await prisma.matchAnalysisDetailSnapshot.count({ where: { aggregatedMatchId: 3458, businessDate: "2026-08-12", analysisVersion: "analysis-v1" } });
    const autoExecution = await prisma.observationCombo.count({ where: { status: "AUTO_EXECUTION" } });
    const checks = {
      aggregatedMatchId: first.aggregatedMatchId === 3458,
      analysisLoaded: Boolean(first.snapshotId && first.analysisVersion === "analysis-v1"),
      cacheOnce: count === 1 && second.cache.hit,
      historicalForm: first.historicalForm.available && first.historicalForm.home.windows.some((row: any) => row.windowSize === 5) && first.historicalForm.home.windows.some((row: any) => row.windowSize === 10),
      jcOdds: first.odds.source === "JC" && first.odds.available && first.odds.markets.some((row: any) => row.marketKey === "SPORTTERY_HAD"),
      existingRiskOnly: ["LOW", "MEDIUM", "HIGH", "UNKNOWN"].includes(first.riskLevel),
      observationShape: first.observation == null || first.observation.status === "OBSERVING",
      pureBdNoJcOdds: pureBd.odds.source === "BD" && !pureBd.odds.available && pureBd.odds.markets.length === 0,
      noAutoExecution: autoExecution === 0 && !first.autoExecution,
      waitingNotBlank: first.status === "READY" || first.message === "正在等待数据完善",
    };
    const pass = Object.values(checks).every(Boolean);
    console.log(JSON.stringify({ phase: "7F.3", result: pass ? "PASS" : "FAIL", paris: first, pureBd: { matchId: pureBd.matchId, odds: pureBd.odds, status: pureBd.status }, cacheRows: count, autoExecution, checks }, null, 2));
    if (!pass) process.exitCode = 1;
  } finally { await app.close(); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
