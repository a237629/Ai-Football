import { NestFactory } from "@nestjs/core";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma/prisma.service";
import { OfficialMatchService } from "../src/modules/official-match/official-match.service";
import type { OfficialMarketMatchInput, OfficialMarketType } from "../src/modules/official-match/dto/official-market-match.input";
import { getChinaLotteryBusinessWindow } from "../src/common/time/jingcai-day";

const BUSINESS_DATE = process.argv[2] ?? "2026-08-08";
const TEN_MINUTES = 10 * 60 * 1000;

function normalize(value: string) {
  return value.toLowerCase().replace(/football club|\bfc\b|俱乐部|足球俱乐部/g, "").replace(/[^a-z0-9\u4e00-\u9fff]/g, "");
}

function intersects(left: Set<string>, right: Set<string>) {
  return [...left].some((value) => right.has(value));
}

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const prisma = app.get(PrismaService);
  const official = app.get(OfficialMatchService);
  try {
    const entries = await prisma.officialMarketEntry.findMany({ where: { businessDate: BUSINESS_DATE }, orderBy: [{ marketType: "asc" }, { officialCode: "asc" }] });
    const inputs: OfficialMarketMatchInput[] = entries.map((entry) => ({
      marketType: entry.marketType as OfficialMarketType,
      businessDate: entry.businessDate,
      officialCode: entry.officialCode,
      leagueName: entry.leagueName,
      homeTeamName: entry.homeTeamName,
      awayTeamName: entry.awayTeamName,
      kickoffTime: entry.kickoffTime.toISOString(),
      saleStopTime: entry.saleStopTime?.toISOString() ?? null,
      playTypes: entry.playTypes,
      source: entry.source,
      externalFixtureId: entry.externalFixtureId,
    }));
    const rerun = await official.importMany(inputs);
    const window = getChinaLotteryBusinessWindow(BUSINESS_DATE);
    const midnightUtc = new Date(`${window.requestedDates[1]}T00:00:00+08:00`);
    const apiConfig = await prisma.dataProviderConfig.findFirst({ where: { providerType: "API_FOOTBALL" }, orderBy: { priority: "desc" } });
    if (!apiConfig) throw new Error("未找到 API Football 配置");
    const providerFilter = { dataSources: { some: { providerName: apiConfig.name } } };
    const [firstHalfCount, secondHalfCount, completeWindowCount] = await Promise.all([
      prisma.match.count({ where: { ...providerFilter, matchTimeUTC: { gte: window.startUtc, lt: midnightUtc } } }),
      prisma.match.count({ where: { ...providerFilter, matchTimeUTC: { gte: midnightUtc, lt: window.endUtc } } }),
      prisma.match.count({ where: { ...providerFilter, matchTimeUTC: { gte: window.startUtc, lt: window.endUtc } } }),
    ]);

    const aliasCache = new Map<string, Set<string>>();
    const teamAliases = async (name: string) => {
      const cached = aliasCache.get(name); if (cached) return cached;
      const [rows, generic] = await Promise.all([
        prisma.teamTranslation.findMany({ where: { OR: [{ apiName: name }, { zhName: name }, { nameEn: name }, { nameZh: name }] }, select: { apiName: true, zhName: true, nameEn: true, nameZh: true } }),
        prisma.footballTranslation.findMany({ where: { type: "team", OR: [{ originalName: name }, { zhName: name }] }, select: { originalName: true, zhName: true } }),
      ]);
      const aliases = new Set([normalize(name), ...rows.flatMap((row) => [row.apiName, row.zhName, row.nameEn, row.nameZh].filter(Boolean).map((value) => normalize(value!))), ...generic.flatMap((row) => [row.originalName, row.zhName].map(normalize))]);
      aliasCache.set(name, aliases); return aliases;
    };

    let timeCandidateCount = 0, bothTeamIdentityCount = 0, overnightOfficialCount = 0, overnightWithTimeCandidate = 0;
    for (const entry of entries) {
      const candidates = await prisma.match.findMany({
        where: { ...providerFilter, matchTimeUTC: { gte: new Date(entry.kickoffTime.getTime() - TEN_MINUTES), lte: new Date(entry.kickoffTime.getTime() + TEN_MINUTES) } },
        include: { homeTeam: true, awayTeam: true },
      });
      if (candidates.length > 0) timeCandidateCount++;
      const overnight = entry.kickoffTime >= midnightUtc && entry.kickoffTime < window.endUtc;
      if (overnight) { overnightOfficialCount++; if (candidates.length > 0) overnightWithTimeCandidate++; }
      const [officialHome, officialAway] = await Promise.all([teamAliases(entry.homeTeamName), teamAliases(entry.awayTeamName)]);
      let identityMatched = false;
      for (const candidate of candidates) {
        const [candidateHome, candidateAway] = await Promise.all([teamAliases(candidate.homeTeamNameZh ?? candidate.homeTeam.name), teamAliases(candidate.awayTeamNameZh ?? candidate.awayTeam.name)]);
        if (intersects(officialHome, candidateHome) && intersects(officialAway, candidateAway)) { identityMatched = true; break; }
      }
      if (identityMatched) bothTeamIdentityCount++;
    }
    const statuses = await official.status(BUSINESS_DATE);
    console.log(JSON.stringify({
      businessDate: BUSINESS_DATE,
      providerName: apiConfig.name,
      window: { ...window, startUtc: window.startUtc.toISOString(), endUtc: window.endUtc.toISOString() },
      officialTotal: entries.length,
      rerun,
      matcherStatus: statuses,
      firstHalfCount,
      secondHalfCount,
      completeWindowCount,
      timeCandidateCount,
      noTimeCandidateCount: entries.length - timeCandidateCount,
      bothTeamIdentityCount,
      matcherSuccessCount: statuses.jingcai.matched + statuses.beidan.matched,
      overnightOfficialCount,
      overnightWithTimeCandidate,
    }, null, 2));
  } finally {
    await app.close();
  }
}

void main();
