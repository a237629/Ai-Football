import "dotenv/config";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../src/app.module";
import { MatchAnalysisDetailService } from "../src/modules/phase7a/match-analysis-detail.service";
import { PrismaService } from "../src/prisma/prisma.service";

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ["error"] });
  try {
    const service = app.get(MatchAnalysisDetailService), prisma = app.get(PrismaService);
    const paris = await service.get(3458), cached = await service.get(3458), pureBd = await service.get(3473);
    const versions = await prisma.matchAnalysisDetailSnapshot.findMany({ where: { aggregatedMatchId: 3458 }, select: { analysisVersion: true } });
    const autoExecution = await prisma.observationCombo.count({ where: { status: "AUTO_EXECUTION" } });
    const forbidden = [...paris.advantages, ...paris.risks].some((text: string) => /必胜|稳赚|保证盈利/.test(text));
    const checks = {
      advantages: paris.advantages.length >= 1 && paris.advantages.length <= 5,
      risks: paris.risks.length >= 2 && paris.risks.length <= 5 && !forbidden,
      oddsTrend: paris.oddsTrend.source === "JC" && paris.oddsTrend.markets.length > 0 && paris.oddsTrend.markets.every((market: any) => market.sampleCount >= 1),
      teamComparison: paris.teamComparison.home.matches === 5 && paris.teamComparison.away.matches === 1 && typeof paris.teamComparison.difference === "string",
      h2hHonest: paris.headToHead.sample <= 5 && (!paris.headToHead.available || paris.headToHead.sample > 0),
      confidence: paris.confidence.score >= 0 && paris.confidence.score <= 100 && paris.confidence.predictionProbability === false,
      v2Cache: paris.analysisVersion === "analysis-v2" && cached.cache.hit && versions.some((row) => row.analysisVersion === "analysis-v1") && versions.some((row) => row.analysisVersion === "analysis-v2"),
      pureBdNoFalseTrend: pureBd.oddsTrend.source === "BD" && !pureBd.oddsTrend.available && pureBd.oddsTrend.markets.length === 0,
      autoExecutionDisabled: autoExecution === 0 && !paris.autoExecution,
    };
    const pass = Object.values(checks).every(Boolean);
    console.log(JSON.stringify({ phase: "7F.4", result: pass ? "PASS" : "FAIL", paris: { version: paris.analysisVersion, advantages: paris.advantages, risks: paris.risks, oddsTrend: paris.oddsTrend, teamComparison: paris.teamComparison, headToHead: paris.headToHead, confidence: paris.confidence }, pureBd: { oddsTrend: pureBd.oddsTrend, confidence: pureBd.confidence }, versions, autoExecution, checks }, null, 2));
    if (!pass) process.exitCode = 1;
  } finally { await app.close(); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
