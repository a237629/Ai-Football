import { PrismaClient } from "@prisma/client";
import { getJingCaiDayRangeForDate } from "../src/common/time/jingcai-day";

const prisma = new PrismaClient();
const prefix = "__TIME_WINDOW_TEST__";

async function main() {
  const range = getJingCaiDayRangeForDate("2026-08-07");
  const team = await prisma.team.upsert({ where: { name: prefix }, update: {}, create: { name: prefix, country: "TEST" } });
  const samples = [
    ["before", "2026-08-07T01:59:59.999Z", false],
    ["start", "2026-08-07T02:00:00.000Z", true],
    ["midnight", "2026-08-07T16:00:00.000Z", true],
    ["morning", "2026-08-08T01:59:59.999Z", true],
    ["end", "2026-08-08T02:00:00.000Z", false],
  ] as const;

  try {
    for (const [name, time, official] of samples) {
      const match = await prisma.match.create({ data: { league: `${prefix}${name}`, homeTeamId: team.id, awayTeamId: team.id, matchTimeUTC: new Date(time), status: "SCHEDULED" } });
      if (official) {
        await prisma.jingcaiMatch.create({ data: { matchId: match.id, jingcaiCode: `${prefix}JC-${name}`, leagueName: "测试赛事", homeTeam: "测试主队", awayTeam: "测试客队", saleTime: new Date(time), playTypes: ["SPF"] } });
        await prisma.beidanMatch.create({ data: { matchId: match.id, beidanCode: `${prefix}BD-${name}`, leagueName: "测试赛事", homeTeam: "测试主队", awayTeam: "测试客队", saleTime: new Date(time) } });
      }
    }

    const where = { matchTimeUTC: { gte: range.startUTC, lt: range.endUTC }, status: { in: ["SCHEDULED", "LIVE"] as ("SCHEDULED" | "LIVE")[] } };
    const rows = await prisma.match.findMany({ where: { ...where, league: { startsWith: prefix } }, include: { jingcaiMatch: true, beidanMatch: true }, orderBy: { matchTimeUTC: "asc" } });
    const names = rows.map((row) => row.league.slice(prefix.length));
    const expected = samples.filter((item) => item[2]).map((item) => item[0]);
    if (JSON.stringify(names) !== JSON.stringify(expected)) throw new Error(`边界结果错误: ${JSON.stringify(names)}`);

    console.log(JSON.stringify({ startBeijing: range.startBeijing, endBeijing: range.endBeijing, startUTC: range.startUTC.toISOString(), endUTC: range.endUTC.toISOString(), included: names, midnightToTenIncluded: names.includes("midnight") && names.includes("morning"), jczqCount: rows.filter((row) => row.jingcaiMatch).length, beidanCount: rows.filter((row) => row.beidanMatch).length }, null, 2));
  } finally {
    await prisma.match.deleteMany({ where: { league: { startsWith: prefix } } });
    await prisma.team.deleteMany({ where: { name: prefix } });
    await prisma.$disconnect();
  }
}

void main().catch((error) => { console.error(error); process.exitCode = 1; });
