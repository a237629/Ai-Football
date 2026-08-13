require("dotenv").config({ path: "backend/.env" });
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

async function main() {
  const businessDate = process.argv[2] ?? "2026-08-10";
  const entries = await prisma.officialMarketEntry.findMany({
    where: { businessDate, matchId: { not: null } },
    include: {
      match: {
        include: {
          dataSources: true,
          homeTeam: { include: { aliases: true } },
          awayTeam: { include: { aliases: true } },
        },
      },
    },
  });
  const leagues = new Map();
  for (const entry of entries) {
    const match = entry.match;
    if (!match?.leagueId) continue;
    const source = match.dataSources.find((item) => /api.?football/i.test(item.providerName));
    const current = leagues.get(match.leagueId) ?? {
      leagueId: match.leagueId,
      name: match.leagueNameZh ?? match.league,
      entries: 0,
      fixtureId: source?.externalId ?? entry.matchedFixtureId ?? entry.externalFixtureId,
      teamIds: new Set(),
      mappedTeamIds: new Set(),
    };
    current.entries += 1;
    current.teamIds.add(match.homeTeamId);
    current.teamIds.add(match.awayTeamId);
    for (const team of [match.homeTeam, match.awayTeam]) {
      if (team.aliases.some((alias) => alias.apiTeamId && alias.verified)) current.mappedTeamIds.add(team.id);
    }
    leagues.set(match.leagueId, current);
  }
  const cron = await fetch("http://localhost:3001/admin/odds-v2/prematch/cron/status").then((response) => response.json());
  console.log(JSON.stringify({
    businessDate,
    officialMatchedEntries: entries.length,
    uniqueLeagues: leagues.size,
    leagues: [...leagues.values()].map((item) => ({ ...item, teamIds: [...item.teamIds], mappedTeamIds: [...item.mappedTeamIds] })),
    prematch: { enabled: cron.enabled, businessDate: cron.businessDate, lastRunStatus: cron.lastRunStatus },
    quota: cron.currentQuota,
    externalRequests: 0,
  }, null, 2));
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
