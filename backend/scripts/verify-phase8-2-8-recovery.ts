import "dotenv/config";
import { NestFactory } from "@nestjs/core";
import { writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma/prisma.service";
import { DailyProductQualityService } from "../src/modules/daily-bootstrap/daily-product-quality.service";
import { SportteryOddsRawService } from "../src/modules/odds-v2/sporttery-odds-raw.service";
import { SportteryOddsWriterService } from "../src/modules/odds-v2/sporttery-odds-writer.service";
import { SportteryOddsReconciliationService } from "../src/modules/odds-v2/sporttery-odds-reconciliation.service";
import { AnalysisCoverageBackfillService } from "../src/modules/phase7a/analysis-coverage-backfill.service";
import { AIDecisionService } from "../src/modules/phase7a/ai-decision.service";
import { ComboEngineV1Service } from "../src/modules/phase7a/combo-engine-v1.service";
import { TradingLabV1Service } from "../src/modules/phase7a/trading-lab-v1.service";
import { TeamAssetResolver } from "../src/modules/team-identity/team-asset-resolver.service";

const BUSINESS_DATE = "2026-08-13";

async function main() {
  process.env.SPORTTERY_ODDS_CRON_ENABLED = "false";
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const prisma = app.get(PrismaService);
  const raw = app.get(SportteryOddsRawService);
  const writer = app.get(SportteryOddsWriterService);
  const reconciliation = app.get(SportteryOddsReconciliationService);
  const backfill = app.get(AnalysisCoverageBackfillService);
  const decisions = app.get(AIDecisionService);
  const combos = app.get(ComboEngineV1Service);
  const trading = app.get(TradingLabV1Service);
  const assets = app.get(TeamAssetResolver);
  const qualityService = app.get(DailyProductQualityService);

  const rawBefore = await prisma.sportteryOddsRawSnapshot.count({ where: { businessDate: BUSINESS_DATE } });
  const captured = await raw.latestReplay(BUSINESS_DATE);
  const replay = await writer.sync(BUSINESS_DATE, { localReplay: true });
  const odds = await reconciliation.reconcile(BUSINESS_DATE);
  const coverage = await backfill.run(BUSINESS_DATE);
  const picks = await decisions.picks(BUSINESS_DATE, "ALL");
  const combo = await combos.generate({ businessDate: BUSINESS_DATE });
  const comboView = await combos.today(BUSINESS_DATE, 100, "ALL");
  const challenge: any = await trading.ensurePublicDailyPlan(BUSINESS_DATE);
  const logo = await assets.resolveBusinessDate(BUSINESS_DATE);
  const quality = await qualityService.evaluate(BUSINESS_DATE, logo, odds);
  const rawAfter = await prisma.sportteryOddsRawSnapshot.count({ where: { businessDate: BUSINESS_DATE } });
  const entries = await prisma.officialMarketEntry.findMany({ where: { businessDate: BUSINESS_DATE, marketType: "JINGCAI" }, orderBy: { officialCode: "asc" }, select: { id: true, officialCode: true, homeTeamName: true, awayTeamName: true, kickoffTime: true, businessDate: true, matchId: true, matchedFixtureId: true, externalFixtureId: true } });
  const autoExecution = await prisma.observationCombo.count({ where: { businessDate: BUSINESS_DATE, status: "AUTO_EXECUTION" } });
  const result = { businessDate: BUSINESS_DATE, officialEntries: entries, raw: { before: rawBefore, after: rawAfter, id: captured.id.toString(), payloadHash: captured.payloadHash, parseStatus: (await prisma.sportteryOddsRawSnapshot.findUnique({ where: { id: captured.id } }))?.parseStatus }, replay, odds, coverage, picks: { formal: picks.formalPicks.length, observation: picks.observationPicks.length }, combo: { result: combo, formal: comboView.officialPlans.length, observation: comboView.observationPlans.length }, challenge, quality, autoExecution: autoExecution ? "ON" : "OFF" };

  const root = resolve(process.cwd(), "..");
  const logs = resolve(process.cwd(), "logs", "phase8.2.8");
  await mkdir(logs, { recursive: true });
  await writeFile(resolve(logs, "jc-official-entries.log"), entries.map((entry) => JSON.stringify({ officialMarketEntryId: entry.id, jcCode: entry.officialCode, homeTeam: entry.homeTeamName, awayTeam: entry.awayTeamName, kickoff: entry.kickoffTime.toISOString(), businessDate: entry.businessDate, aggregatedMatchId: entry.matchId, providerFixtureId: entry.matchedFixtureId ?? entry.externalFixtureId })).join("\n") + "\n", "utf8");
  const rate = (count: number) => coverage.officialMatches ? `${(count / coverage.officialMatches * 100).toFixed(2)}%` : "100.00%";
  await writeFile(resolve(root, "docs", "phase8.2.8-analysis-funnel.md"), `# Phase 8.2.8 Analysis Funnel\n\nBusiness date: ${BUSINESS_DATE}\n\n| Stage | Count | Coverage |\n|---|---:|---:|\n| officialMatches | ${coverage.officialMatches} | 100.00% |\n| aggregatedMatches | ${coverage.aggregatedMatches} | ${rate(coverage.aggregatedMatches)} |\n| canonicalIdentityReady | ${coverage.canonicalIdentityReady} | ${rate(coverage.canonicalIdentityReady)} |\n| historicalFormReady | ${coverage.historicalFormReady} | ${rate(coverage.historicalFormReady)} |\n| oddsReady | ${coverage.oddsReady} | ${rate(coverage.oddsReady)} |\n| coreAnalysisReady | ${coverage.coreAnalysisReady} | ${rate(coverage.coreAnalysisReady)} |\n| analysisV2Ready | ${coverage.analysisV2Ready} | ${rate(coverage.analysisV2Ready)} |\n| analysisV3Ready | ${coverage.analysisV3Ready} | ${rate(coverage.analysisV3Ready)} |\n| decisionReady | ${coverage.decisionReady} | ${rate(coverage.decisionReady)} |\n\n## Data Levels\n\n- BASIC: ${coverage.basic}\n- PARTIAL: ${coverage.partial}\n- FULL: ${coverage.full}\n`, "utf8");
  console.log(JSON.stringify(result, (_, value) => typeof value === "bigint" ? value.toString() : value, 2));
  await app.close();
  if ((replay as any).mode !== "LOCAL_ODDS_REPLAY" || Number((replay as any).externalRequests) !== 0 || odds.had.publishedResolvedRate < 0.95 || odds.hhad.publishedResolvedRate < 0.95 || coverage.analysisV2Ready / coverage.officialMatches < 0.9 || autoExecution) process.exitCode = 1;
}

void main().catch((error) => { console.error(error); process.exitCode = 1; });
