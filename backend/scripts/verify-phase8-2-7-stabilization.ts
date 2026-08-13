import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma/prisma.service";
import { MatchTimeService } from "../src/modules/match-time/match-time.service";
import { OfficialMatchListService } from "../src/modules/match/official-match-list.service";
import { TeamAssetResolver } from "../src/modules/team-identity/team-asset-resolver.service";
import { SportteryOddsReconciliationService } from "../src/modules/odds-v2/sporttery-odds-reconciliation.service";
import { DailyProductQualityService } from "../src/modules/daily-bootstrap/daily-product-quality.service";
import { TradingLabV1Service } from "../src/modules/phase7a/trading-lab-v1.service";
import { AIDecisionService } from "../src/modules/phase7a/ai-decision.service";

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const prisma = app.get(PrismaService), time = app.get(MatchTimeService), official = app.get(OfficialMatchListService), assets = app.get(TeamAssetResolver), oddsService = app.get(SportteryOddsReconciliationService), quality = app.get(DailyProductQualityService), trading = app.get(TradingLabV1Service), decisions = app.get(AIDecisionService);
  const businessDate = time.getRange().jingCaiDate;
  const list = await official.activeResponse("all", businessDate);
  const logos = await assets.resolveBusinessDate(businessDate);
  const odds = await oddsService.reconcile(businessDate);
  const picks = await decisions.picks(businessDate);
  const diagnosis = await quality.diagnosePicks(businessDate);
  const challenge: any = await trading.publicChallenge();
  const report = await quality.evaluate(businessDate, logos, odds);
  const detailAvailable = list.data.filter((item) => Number.isInteger(item.matchId)).length;
  const previous = new Date(`${businessDate}T00:00:00Z`); previous.setUTCDate(previous.getUTCDate() - 1); const previousDate = previous.toISOString().slice(0, 10);
  const previousList = await official.activeResponse("all", previousDate);
  const crossBusinessDate = { from: previousDate, to: businessDate, previousFixtures: previousList.data.length, currentFixtures: list.data.length, detailAvailable: detailAvailable === list.data.length, logoResolverRan: logos.teamSlots >= 0, oddsReconciliationRan: odds.officialJcMatches >= 0, aiPicksReevaluated: diagnosis.businessDate === businessDate, challengeDaySynced: report.challengeCurrentDay === report.expectedChallengeDay, status: detailAvailable === list.data.length && report.challengeCurrentDay === report.expectedChallengeDay ? "PASS" : "FAIL" };
  const result = { businessDate, officialMatches: list.data.length, detailAvailable, detailAvailableRate: list.data.length ? detailAvailable / list.data.length : 1, logos, odds, diagnosis, crossBusinessDate, picks: { formal: picks.formalPicks.length, observation: picks.observationPicks.length, summary: picks.summary }, challenge: { currentDay: challenge.day ?? null, businessDate: challenge.businessDate ?? businessDate }, quality: report, autoExecution: "OFF" };
  console.log(JSON.stringify(result, null, 2));
  await app.close();
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
