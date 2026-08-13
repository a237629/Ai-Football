import 'reflect-metadata';
import { PrismaService } from '../src/prisma/prisma.service';
import { normalizeTeamName } from '../src/modules/team-identity/team-name-normalizer';

async function main() {
  const businessDate = process.argv[2] ?? '2026-08-10';
  const prisma = new PrismaService();
  await prisma.$connect();
  try {
    const entries = await prisma.officialMarketEntry.findMany({
      where: { businessDate },
      include: { match: { include: { homeTeam: true, awayTeam: true } } },
      orderBy: [{ marketType: 'asc' }, { kickoffTime: 'asc' }, { officialCode: 'asc' }],
    });
    const officialNames = [...new Set(entries.flatMap((entry) => [entry.homeTeamName, entry.awayTeamName]))];
    const aliases = await prisma.teamAlias.findMany({
      where: { normalizedAlias: { in: officialNames.map(normalizeTeamName) } },
      include: { team: true },
      orderBy: [{ normalizedAlias: 'asc' }, { verified: 'desc' }],
    });
    const statusDistribution: Record<string, number> = {};
    const uniqueMatches = new Map<number, string>();
    for (const entry of entries) {
      if (entry.match) uniqueMatches.set(entry.match.id, entry.match.status);
    }
    for (const status of uniqueMatches.values()) statusDistribution[status] = (statusDistribution[status] ?? 0) + 1;
    console.log(JSON.stringify({
      businessDate,
      officialEntries: entries.map((entry) => ({
        officialMarketEntryId: entry.id,
        marketType: entry.marketType,
        officialCode: entry.officialCode,
        league: entry.leagueName,
        officialHomeTeam: entry.homeTeamName,
        officialAwayTeam: entry.awayTeamName,
        officialKickoff: entry.kickoffTime.toISOString(),
        matchStatus: entry.matchStatus,
        matchReason: entry.matchReason,
        matchId: entry.matchId,
        fixtureId: entry.matchedFixtureId,
        confidence: entry.matchConfidence,
        canonicalStatus: entry.match?.status ?? null,
        canonicalHomeTeamId: entry.match?.homeTeam.id ?? null,
        canonicalHomeTeamName: entry.match?.homeTeam.name ?? null,
        canonicalAwayTeamId: entry.match?.awayTeam.id ?? null,
        canonicalAwayTeamName: entry.match?.awayTeam.name ?? null,
      })),
      officialUniqueTeamCount: officialNames.length,
      aliasSummary: {
        rows: aliases.length,
        verified: aliases.filter((alias) => alias.verified).length,
        conflicts: officialNames.filter((name) => new Set(aliases.filter((alias) => alias.normalizedAlias === normalizeTeamName(name) && alias.verified).map((alias) => alias.apiTeamId)).size > 1),
        aliases: aliases.map((alias) => ({ officialName: alias.alias, canonicalTeamId: alias.teamId, canonicalTeamName: alias.team.name, apiTeamId: alias.apiTeamId, verified: alias.verified, confidence: alias.confidence, source: alias.source })),
      },
      uniqueMatchedMatches: uniqueMatches.size,
      statusDistribution,
      externalApiRequests: 0,
    }, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : String(error));
  process.exitCode = 1;
});
