import "dotenv/config";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../src/app.module";
import { OfficialMatchListService } from "../src/modules/match/official-match-list.service";

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ["error"] });
  try {
    const service = app.get(OfficialMatchListService);
    const [all, jc, bd] = await Promise.all([service.activeResponse("all", "2026-08-12"), service.activeResponse("jingcai", "2026-08-12"), service.activeResponse("beidan", "2026-08-12")]);
    const psg = all.data.filter((item) => item.homeTeam.nameZh.includes("巴黎") && item.awayTeam.nameZh.includes("维拉"));
    const palmeiras = all.data.find((item) => item.homeTeam.nameZh === "帕尔梅拉斯");
    const overlap = all.data.find((item) => item.markets.jingcai && item.markets.beidan);
    const pureBd = all.data.find((item) => item.markets.beidan && !item.markets.jingcai);
    const jcWithoutOdds = all.data.find((item) => item.markets.jingcai && !item.oddsAvailable);
    const ascending = (values: Array<string | undefined>) => values.every((value, index) => index === 0 || Number(values[index - 1]) <= Number(value));
    const checks = {
      psgDeduplicated: psg.length === 1,
      palmeirasLogo: Boolean(palmeiras?.homeTeam.logo && palmeiras.homeTeam.logoStatus === "REAL"),
      mergedLotteryDisplay: overlap?.displayCode === "竞彩001 | 北单0014",
      jcFilterCodesOnly: jc.data.every((item) => item.lotteryCodes.some((code) => code.type === "JC") && item.officialNumbers.jingcai && !item.displayCode.includes("北单")),
      bdFilterCodesOnly: bd.data.every((item) => item.lotteryCodes.some((code) => code.type === "BD") && item.officialNumbers.beidan && !item.displayCode.includes("竞彩")),
      jcSorted: ascending(jc.data.map((item) => item.officialNumbers.jingcai)),
      bdSorted: ascending(bd.data.map((item) => item.officialNumbers.beidan)),
      pureBdNoOdds: Boolean(pureBd && pureBd.oddsSource === null && !pureBd.oddsAvailable && pureBd.sportteryOdds.length === 0),
      jcMissingExplicit: jcWithoutOdds == null || (!jcWithoutOdds.oddsAvailable && jcWithoutOdds.sportteryOdds.length === 0),
      newApiFields: all.data.every((item) => Array.isArray(item.lotteryCodes) && typeof item.displayCode === "string" && "logoStatus" in item),
    };
    const pass = Object.values(checks).every(Boolean);
    console.log(JSON.stringify({ phase: "7F.2.1", result: pass ? "PASS" : "FAIL", aggregation: all.aggregation, psg, palmeiras, overlap, pureBd, jcCodes: jc.data.map((item) => item.officialNumbers.jingcai), bdCodes: bd.data.map((item) => item.officialNumbers.beidan), jcOdds: jc.data.map((item) => ({ code: item.officialNumbers.jingcai, oddsAvailable: item.oddsAvailable, markets: item.sportteryOdds.length })), checks }, null, 2));
    if (!pass) process.exitCode = 1;
  } finally { await app.close(); }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
