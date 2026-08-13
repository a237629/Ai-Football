const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

async function main() {
  const [identities, logs, entries] = await Promise.all([
    prisma.officialLeagueIdentity.findMany({ orderBy: { id: "asc" } }),
    prisma.syncLog.findMany({
      where: { type: { in: ["BOOTSTRAP_LEAGUE_IDENTITY_RESOLVER", "BOOTSTRAP_TEAM_IDENTITY_RESOLVER"] } },
      orderBy: { id: "desc" },
      take: 6,
      select: { id: true, type: true, status: true, requestCount: true, successCount: true, failedCount: true, recordCount: true, message: true, createdAt: true },
    }),
    prisma.officialMarketEntry.findMany({
      where: { id: { in: [1127, 1129, 1132, 1146, 1147, 1148] } },
      orderBy: { id: "asc" },
      select: { id: true, marketType: true, officialCode: true, leagueName: true, homeTeamName: true, awayTeamName: true, kickoffTime: true, matchId: true, matchStatus: true, matchReason: true, matchConfidence: true, matchedFixtureId: true },
    }),
  ]);
  const provider = await prisma.dataProviderConfig.findFirst({ where: { providerType: "API_FOOTBALL" }, orderBy: { priority: "desc" } });
  const candidateAudit = [];
  for (const entry of entries) {
    const matches = await prisma.match.findMany({
      where: {
        matchTimeUTC: { gte: new Date(entry.kickoffTime.getTime() - 30 * 60_000), lte: new Date(entry.kickoffTime.getTime() + 30 * 60_000) },
        ...(provider ? { dataSources: { some: { providerName: provider.name } } } : {}),
      },
      include: { homeTeam: true, awayTeam: true, dataSources: true },
      orderBy: [{ matchTimeUTC: "asc" }, { id: "asc" }],
    });
    const candidates = matches.map((match) => ({
      matchId: match.id,
      fixtureId: (match.dataSources.find((source) => !provider || source.providerName === provider.name) || match.dataSources[0])?.externalId || null,
      kickoff: match.matchTimeUTC,
      timeDiffMinutes: Math.abs(match.matchTimeUTC.getTime() - entry.kickoffTime.getTime()) / 60_000,
      apiLeagueId: match.leagueId,
      apiLeagueName: match.league,
      apiSeason: null,
      homeCanonicalTeam: { id: match.homeTeam.id, name: match.homeTeam.name },
      awayCanonicalTeam: { id: match.awayTeam.id, name: match.awayTeam.name },
    }));
    const leagueGroups = Object.values(candidates.reduce((acc, candidate) => {
      const key = `${candidate.apiLeagueId}:${candidate.apiLeagueName}`;
      acc[key] ||= { apiLeagueId: candidate.apiLeagueId, apiLeagueName: candidate.apiLeagueName, count: 0 };
      acc[key].count += 1;
      return acc;
    }, {}));
    candidateAudit.push({ entryId: entry.id, officialCode: entry.officialCode, officialLeague: entry.leagueName, officialHome: entry.homeTeamName, officialAway: entry.awayTeamName, officialKickoff: entry.kickoffTime, candidateCount: candidates.length, leagueGroups, candidates });
  }
  console.log(JSON.stringify({ identities, logs, entries, candidateAudit }, null, 2));
}

main().finally(() => prisma.$disconnect());
