import "dotenv/config";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../src/app.module";
import { MatchService } from "../src/modules/match/match.service";
import { OfficialMatchListService } from "../src/modules/match/official-match-list.service";

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ["error"] });
  try {
    const list = app.get(OfficialMatchListService);
    const matches = app.get(MatchService);
    const today = await list.activeResponse("all", "2026-08-12");
    const overlap = today.data.find((item) => item.markets.jingcai && item.markets.beidan && item.matchId != null);
    const pureBd = today.data.find((item) => item.markets.beidan && !item.markets.jingcai && item.matchId != null);
    if (!overlap?.matchId || !pureBd?.matchId) throw new Error("PHASE_7F2_2_FIXTURES_NOT_FOUND");
    const overlapDetail = await list.detailForMatch(overlap.matchId);
    const pureBdDetail = await list.detailForMatch(pureBd.matchId);
    const base = await matches.findOne(overlap.matchId);
    const checks = {
      detailResolvedFromAggregation: overlapDetail?.matchId === overlap.matchId,
      lotteryDisplay: overlapDetail?.displayCode === "竞彩001 | 北单0014",
      normalizedCodes: overlapDetail?.lotteryCodes.some((item) => item.type === "JC" && item.code === "001") && overlapDetail.lotteryCodes.some((item) => item.type === "BD" && item.code === "0014"),
      jcOddsSource: overlapDetail?.oddsSource === "JC" && overlapDetail.oddsAvailable && overlapDetail.sportteryOdds.some((market) => market.marketKey === "SPORTTERY_HAD"),
      aiBinding: base.id === overlap.matchId,
      pureBdNoOdds: pureBdDetail?.oddsSource === null && !pureBdDetail.oddsAvailable && pureBdDetail.sportteryOdds.length === 0,
    };
    const pass = Object.values(checks).every(Boolean);
    console.log(JSON.stringify({ phase: "7F.2.2", result: pass ? "PASS" : "FAIL", overlap: { matchId: overlap.matchId, displayCode: overlapDetail?.displayCode, lotteryCodes: overlapDetail?.lotteryCodes, oddsSource: overlapDetail?.oddsSource, oddsAvailable: overlapDetail?.oddsAvailable, sportteryMarkets: overlapDetail?.sportteryOdds.map((item) => item.marketKey) }, pureBd: { matchId: pureBd.matchId, displayCode: pureBdDetail?.displayCode, oddsSource: pureBdDetail?.oddsSource, oddsAvailable: pureBdDetail?.oddsAvailable }, checks }, null, 2));
    if (!pass) process.exitCode = 1;
  } finally { await app.close(); }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
