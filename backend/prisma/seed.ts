import { PrismaClient, MatchStatus, OddsType, OddsMarketType, HandicapMarket, ChangeType, MatchNewsType } from "@prisma/client";
import * as bcrypt from "bcrypt";
import { MANUAL_TEAM_TRANSLATIONS } from "../src/modules/translation/team-translation.library";

const prisma = new PrismaClient();

async function main() {
  await prisma.$transaction([
    prisma.syncLog.deleteMany(), prisma.dataProviderConfig.deleteMany(), prisma.dataSource.deleteMany(), prisma.userFavorite.deleteMany(), prisma.aIAnalysis.deleteMany(), prisma.matchNews.deleteMany(), prisma.leagueTranslation.deleteMany(), prisma.teamTranslation.deleteMany(), prisma.footballTranslation.deleteMany(),
    prisma.oddsHistory.deleteMany(), prisma.handicap.deleteMany(), prisma.odds.deleteMany(), prisma.match.deleteMany(), prisma.team.deleteMany(),
  ]);

  await prisma.dataProviderConfig.create({ data: { name: "mock", providerType: "MOCK", enabled: process.env.ENABLE_MOCK === "true", apiBaseUrl: "mock://football", priority: 100 } });
  await prisma.dataProviderConfig.create({ data: { name: "API Football", providerType: "API_FOOTBALL", enabled: false, apiBaseUrl: process.env.API_FOOTBALL_BASE_URL ?? "https://v3.football.api-sports.io", apiKey: process.env.API_FOOTBALL_KEY || null, priority: 200 } });
  await prisma.leagueTranslation.createMany({ data: [
    { apiName: "Premier League", zhName: "英超", country: "英格兰" }, { apiName: "La Liga", zhName: "西甲", country: "西班牙" },
    { apiName: "Serie A", zhName: "意甲", country: "意大利" }, { apiName: "Bundesliga", zhName: "德甲", country: "德国" },
    { apiName: "UEFA Champions League", zhName: "欧冠", country: "欧洲" }, { apiName: "UEFA Europa League", zhName: "欧联", country: "欧洲" },
  ] });
  await prisma.teamTranslation.createMany({ data: Object.entries(MANUAL_TEAM_TRANSLATIONS).map(([nameEn, nameZh]) => ({ apiName: nameEn, nameEn, nameZh, zhName: nameZh })) });
  await prisma.footballTranslation.createMany({ data: [
    { type: "league", originalName: "Premier League", zhName: "英超", country: "英格兰" },
    { type: "league", originalName: "La Liga", zhName: "西甲", country: "西班牙" },
    { type: "league", originalName: "Serie A", zhName: "意甲", country: "意大利" },
    { type: "league", originalName: "Bundesliga", zhName: "德甲", country: "德国" },
    { type: "league", originalName: "UEFA Champions League", zhName: "欧冠", country: "欧洲" },
    { type: "league", originalName: "UEFA Europa League", zhName: "欧联杯", country: "欧洲" },
    { type: "team", originalName: "Manchester City", zhName: "曼彻斯特城", country: "英格兰" },
    { type: "team", originalName: "Chelsea", zhName: "切尔西", country: "英格兰" },
    { type: "team", originalName: "Liverpool", zhName: "利物浦", country: "英格兰" },
    { type: "team", originalName: "Arsenal", zhName: "阿森纳", country: "英格兰" },
    { type: "team", originalName: "Manchester United", zhName: "曼联", country: "英格兰" },
    { type: "team", originalName: "Real Madrid", zhName: "皇家马德里", country: "西班牙" },
    { type: "team", originalName: "Barcelona", zhName: "巴塞罗那", country: "西班牙" },
    { type: "team", originalName: "Bayern Munich", zhName: "拜仁慕尼黑", country: "德国" },
  ] });

  const teams = await Promise.all([
    ["曼彻斯特城", "英格兰", 1], ["切尔西", "英格兰", 12], ["皇家社会", "西班牙", 18],
    ["比利亚雷亚尔", "西班牙", 22], ["勒沃库森", "德国", 6], ["多特蒙德", "德国", 14],
  ].map(([name, country, ranking]) => prisma.team.create({ data: { name: String(name), country: String(country), ranking: Number(ranking), logo: `/teams/${String(name)}.png` } })));
  const [city, chelsea, sociedad, villarreal, leverkusen, dortmund] = teams;

  const cityMatch = await prisma.match.create({ data: { league: "英格兰超级联赛", homeTeamId: city.id, awayTeamId: chelsea.id, matchTimeUTC: new Date("2026-08-06T19:00:00.000Z"), status: MatchStatus.LIVE, homeScore: 2, awayScore: 1, minute: 67 } });
  const sociedadMatch = await prisma.match.create({ data: { league: "西班牙甲级联赛", homeTeamId: sociedad.id, awayTeamId: villarreal.id, matchTimeUTC: new Date("2026-08-06T19:30:00.000Z"), status: MatchStatus.LIVE, minute: 42 } });
  const leverkusenMatch = await prisma.match.create({ data: { league: "德国甲级联赛", homeTeamId: leverkusen.id, awayTeamId: dortmund.id, matchTimeUTC: new Date("2026-08-07T13:30:00.000Z"), status: MatchStatus.SCHEDULED } });

  await prisma.odds.createMany({ data: [
    { matchId: cityMatch.id, type: OddsType.EUROPEAN, company: "MockBet", home: 1.68, draw: 4.10, away: 5.90, createdAt: new Date("2026-08-06T17:00:00.000Z") },
    { matchId: cityMatch.id, type: OddsType.EUROPEAN, company: "MockBet", home: 1.42, draw: 4.80, away: 8.20, createdAt: new Date("2026-08-06T20:07:00.000Z") },
    { matchId: cityMatch.id, type: OddsType.THREE_WAY, company: "TradingLab", home: 1.44, draw: 4.75, away: 8.05 },
    { matchId: sociedadMatch.id, type: OddsType.EUROPEAN, company: "MockBet", home: 2.18, draw: 3.10, away: 3.65 },
    { matchId: leverkusenMatch.id, type: OddsType.EUROPEAN, company: "MockBet", home: 1.86, draw: 3.90, away: 4.10 },
  ] });
  await prisma.handicap.createMany({ data: [
    { matchId: cityMatch.id, market: HandicapMarket.ASIAN_HANDICAP, line: -0.50, homeOdds: 0.96, awayOdds: 0.90, changeType: ChangeType.STABLE, createdAt: new Date("2026-08-07T17:00:00.000Z") },
    { matchId: cityMatch.id, market: HandicapMarket.ASIAN_HANDICAP, line: -0.75, homeOdds: 0.84, awayOdds: 1.02, changeType: ChangeType.UP },
    { matchId: cityMatch.id, market: HandicapMarket.TOTALS, line: 3.00, homeOdds: 0.82, awayOdds: 1.04, changeType: ChangeType.UP },
    { matchId: sociedadMatch.id, market: HandicapMarket.TOTALS, line: 2.25, homeOdds: 0.94, awayOdds: 0.92, changeType: ChangeType.STABLE },
    { matchId: leverkusenMatch.id, market: HandicapMarket.ASIAN_HANDICAP, line: -0.50, homeOdds: 0.88, awayOdds: 0.98, changeType: ChangeType.UP },
  ] });

  const historyStart = new Date("2026-08-06T08:00:00.000Z").getTime();
  const lines = [-0.5, -0.5, -0.5, -0.75, -0.75, -0.75, -1, -1, -1, -1];
  await prisma.oddsHistory.createMany({ data: [
    ...lines.map((line, index) => ({ matchId: cityMatch.id, marketType: OddsMarketType.ASIAN_HANDICAP, company: "TradingLab", line, homeOdds: 0.98 - index * 0.012, awayOdds: 0.88 + index * 0.012, createdAt: new Date(historyStart + index * 45 * 60 * 1000) })),
    ...Array.from({ length: 10 }, (_, index) => ({ matchId: cityMatch.id, marketType: OddsMarketType.EUROPEAN_ODDS, company: "TradingLab", homeOdds: 1.68 - index * 0.025, drawOdds: 4.10 + index * 0.06, awayOdds: 5.90 + index * 0.22, createdAt: new Date(historyStart + index * 45 * 60 * 1000) })),
    ...Array.from({ length: 10 }, (_, index) => ({ matchId: cityMatch.id, marketType: OddsMarketType.OVER_UNDER, company: "TradingLab", line: index < 6 ? 2.75 : 3, homeOdds: 0.96 - index * 0.014, awayOdds: 0.90 + index * 0.014, createdAt: new Date(historyStart + index * 45 * 60 * 1000) })),
  ] });
  await prisma.matchNews.createMany({ data: [
    { matchId: cityMatch.id, type: MatchNewsType.INJURY, title: "中场核心缺阵", content: "主队一名中场核心因腿筋伤势缺阵。", importance: 4 },
    { matchId: cityMatch.id, type: MatchNewsType.LINEUP, title: "客队阵型调整", content: "客队下半场调整为4-2-3-1。", importance: 3 },
    { matchId: cityMatch.id, type: MatchNewsType.NEWS, title: "盘口成交放大", content: "主队方向近15分钟成交量明显增加。", importance: 5 },
  ] });
  await prisma.aIAnalysis.create({ data: { matchId: cityMatch.id, score: 91, recommendation: "曼城 -0.75", confidence: 87, risk: "MEDIUM", reason: "欧赔与亚洲盘方向一致，射门质量和预期进球持续占优。" } });
  await prisma.aIAnalysis.createMany({ data: [
    { matchId: sociedadMatch.id, score: 83, recommendation: "全场小于 2.25", confidence: 81, risk: "LOW", reason: "双方进攻节奏偏低，盘口维持稳定。" },
    { matchId: leverkusenMatch.id, score: 88, recommendation: "勒沃库森 -0.50", confidence: 84, risk: "MEDIUM", reason: "主队近期状态与进攻效率占优。" },
  ] });

  let user = await prisma.user.findFirst();
  if (!user) user = await prisma.user.create({ data: { phone: "13800000000", passwordHash: await bcrypt.hash("12345678", 10), nickname: "演示用户", username: "AI用户_00001", phoneVerified: true } });
  await prisma.userFavorite.create({ data: { userId: user.id, matchId: cityMatch.id } });
}

main().catch((error) => { console.error(error); process.exit(1); }).finally(async () => prisma.$disconnect());
