import { PrismaClient } from "@prisma/client";
import { OfficialMarketOverlapResolver, type OverlapEntry, type OverlapMatch } from "../src/modules/match/official-market-overlap-resolver.service";

const prisma = new PrismaClient();
const resolver = new OfficialMarketOverlapResolver(prisma as never);
const base = (input: Partial<OverlapEntry>): OverlapEntry => ({ id: 1, businessDate: "2026-08-13", marketType: "JINGCAI", officialCode: "001", leagueName: "测试联赛", homeTeamName: "主队", awayTeamName: "客队", kickoffTime: new Date("2026-08-13T12:00:00Z"), matchId: null, matchedFixtureId: null, externalFixtureId: null, ...input });
const resolved = (entry: OverlapEntry, home: number | null, away: number | null, fixtureId: string | null = null, match: OverlapMatch | null = null) => ({ entry, canonicalHomeTeamId: home, canonicalAwayTeamId: away, canonicalLeagueId: 1, competitionStage: "常规赛", fixtureId, match });

function assert(condition: unknown, message: string) { if (!condition) throw new Error(message); }

async function main() {
  const aliasJc = resolved(base({ id: 1, homeTeamName: "萨尔茨堡", awayTeamName: "帕福斯" }), 153, 154);
  const aliasBd = resolved(base({ id: 2, marketType: "BEIDAN", officialCode: "26084-0014-A97482", homeTeamName: "FC萨尔茨堡", awayTeamName: "帕福斯", kickoffTime: new Date("2026-08-13T12:05:00Z") }), 153, 154);
  assert(resolver.same(aliasJc, aliasBd), "alias-different overlap should merge through canonical team identity");

  const exactJc = resolved(base({ id: 3 }), 10, 20);
  const exactBd = resolved(base({ id: 4, marketType: "BEIDAN", officialCode: "0042", kickoffTime: new Date("2026-08-13T12:08:00Z") }), 10, 20);
  assert(resolver.same(exactJc, exactBd), "same canonical teams and kickoff tolerance should merge");

  const sameNameDifferentTeam = resolved(base({ id: 5, homeTeamName: "竞技队" }), 30, 40);
  const conflicting = resolved(base({ id: 6, marketType: "BEIDAN", homeTeamName: "竞技队", kickoffTime: new Date("2026-08-13T12:03:00Z") }), 31, 40);
  assert(!resolver.same(sameNameDifferentTeam, conflicting), "same raw name with different canonical team must not merge");

  const list = await fetch("http://localhost:3001/matches/today?date=2026-08-13").then((response) => response.json()) as any;
  const ids = list.data.map((item: any) => item.detailMatchId);
  const detailStatuses = await Promise.all(ids.map(async (id: number) => (await fetch(`http://localhost:3001/api/matches/${id}`)).status));
  assert(list.stats.unionCount === list.stats.jingcaiCount + list.stats.beidanCount - list.stats.overlapCount, "count invariant failed");
  assert(detailStatuses.every((status) => status === 200), "a visible detail route did not return 200");
  console.log(JSON.stringify({ status: "PASS", tests: ["alias-different overlap", "same canonical teams", "same raw name different canonical team"], counts: { jc: list.stats.jingcaiCount, bd: list.stats.beidanCount, overlap: list.stats.overlapCount, union: list.stats.unionCount }, detail200: detailStatuses.length, autoExecution: false }, null, 2));
}

main().finally(() => prisma.$disconnect());
