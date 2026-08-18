import 'reflect-metadata';
import { PrismaService } from '../src/prisma/prisma.service';
import { LeagueIdentityService } from '../src/modules/team-identity/league-identity.service';
import { apiTeamIdFromLogo, normalizeTeamName } from '../src/modules/team-identity/team-name-normalizer';

async function main() {
  const businessDate = process.argv[2] ?? '2026-08-10';
  const prisma = new PrismaService();
  await prisma.$connect();
  try {
    const leagues = new LeagueIdentityService(prisma);
    const providers = await prisma.dataProviderConfig.findMany({
      where: { providerType: 'API_FOOTBALL' },
      select: { name: true },
    });
    const providerNames = providers.map((item) => item.name);
    const entries = await prisma.officialMarketEntry.findMany({
      where: { businessDate },
      orderBy: [{ marketType: 'asc' }, { kickoffTime: 'asc' }, { officialCode: 'asc' }],
    });
    const uniqueTeamNames = [...new Set(entries.flatMap((item) => [item.homeTeamName, item.awayTeamName]))].sort();
    const aliasRows = await prisma.teamAlias.findMany({
      where: { normalizedAlias: { in: uniqueTeamNames.map(normalizeTeamName) } },
      include: { team: true },
      orderBy: [{ normalizedAlias: 'asc' }, { verified: 'desc' }, { confidence: 'desc' }],
    });
    const aliasesByName = new Map<string, typeof aliasRows>();
    for (const row of aliasRows) {
      aliasesByName.set(row.normalizedAlias, [...(aliasesByName.get(row.normalizedAlias) ?? []), row]);
    }
    const rows = [];
    for (const entry of entries) {
      const margin = 30 * 60_000;
      const candidates = await prisma.match.findMany({
        where: {
          matchTimeUTC: {
            gte: new Date(entry.kickoffTime.getTime() - margin),
            lte: new Date(entry.kickoffTime.getTime() + margin),
          },
          dataSources: { some: { providerName: { in: providerNames } } },
        },
        include: {
          homeTeam: true,
          awayTeam: true,
          dataSources: { where: { providerName: { in: providerNames } }, select: { providerName: true, externalId: true } },
        },
        orderBy: [{ matchTimeUTC: 'asc' }, { id: 'asc' }],
      });
      const evaluated = [];
      for (const candidate of candidates) {
        const league = await leagues.compare(entry.leagueName, candidate.league, candidate.leagueId);
        const homeTranslationExact = [candidate.homeTeam.name, candidate.homeTeamNameZh]
          .filter(Boolean)
          .some((name) => normalizeTeamName(name!) === normalizeTeamName(entry.homeTeamName));
        const awayTranslationExact = [candidate.awayTeam.name, candidate.awayTeamNameZh]
          .filter(Boolean)
          .some((name) => normalizeTeamName(name!) === normalizeTeamName(entry.awayTeamName));
        evaluated.push({
          candidateMatchId: candidate.id,
          fixtureId: candidate.dataSources[0]?.externalId ?? null,
          candidateKickoff: candidate.matchTimeUTC.toISOString(),
          timeDiffMinutes: Math.abs(candidate.matchTimeUTC.getTime() - entry.kickoffTime.getTime()) / 60_000,
          apiHomeTeamId: apiTeamIdFromLogo(candidate.homeTeam.logoUrl ?? candidate.homeTeam.logo),
          canonicalHomeTeamId: candidate.homeTeam.id,
          apiHomeTeamName: candidate.homeTeam.name,
          storedHomeNameZh: candidate.homeTeamNameZh,
          apiAwayTeamId: apiTeamIdFromLogo(candidate.awayTeam.logoUrl ?? candidate.awayTeam.logo),
          canonicalAwayTeamId: candidate.awayTeam.id,
          apiAwayTeamName: candidate.awayTeam.name,
          storedAwayNameZh: candidate.awayTeamNameZh,
          league: candidate.league,
          leagueId: candidate.leagueId,
          leagueMatched: league.matched,
          leagueEvidence: league.evidence,
          homeTranslationExact,
          awayTranslationExact,
          roleConsistent: homeTranslationExact && awayTranslationExact,
        });
      }
      const homeAliases = aliasesByName.get(normalizeTeamName(entry.homeTeamName)) ?? [];
      const awayAliases = aliasesByName.get(normalizeTeamName(entry.awayTeamName)) ?? [];
      rows.push({
        officialMarketEntryId: entry.id,
        marketType: entry.marketType,
        officialCode: entry.officialCode,
        league: entry.leagueName,
        officialHomeTeam: entry.homeTeamName,
        officialAwayTeam: entry.awayTeamName,
        officialKickoff: entry.kickoffTime.toISOString(),
        currentMatchStatus: entry.matchStatus,
        currentMatchReason: entry.matchReason,
        aliases: {
          home: homeAliases.map((alias) => ({ alias: alias.alias, canonicalTeamId: alias.teamId, canonicalTeamName: alias.team.name, apiTeamId: alias.apiTeamId, verified: alias.verified, confidence: alias.confidence, source: alias.source })),
          away: awayAliases.map((alias) => ({ alias: alias.alias, canonicalTeamId: alias.teamId, canonicalTeamName: alias.team.name, apiTeamId: alias.apiTeamId, verified: alias.verified, confidence: alias.confidence, source: alias.source })),
        },
        candidateCount: evaluated.length,
        leagueCandidateCount: evaluated.filter((candidate) => candidate.leagueMatched).length,
        exactRoleCandidateCount: evaluated.filter((candidate) => candidate.roleConsistent).length,
        candidates: evaluated,
      });
    }
    const compact = process.argv.includes('--compact');
    const summary = process.argv.includes('--summary');
    const codeFilter = process.argv.find((item) => item.startsWith('--code='))?.slice('--code='.length);
    const outputRows = codeFilter ? rows.filter((row) => row.officialCode === codeFilter) : rows;
    console.log(JSON.stringify({
      businessDate,
      officialEntries: entries.length,
      officialUniqueTeamCount: uniqueTeamNames.length,
      officialUniqueTeamNames: uniqueTeamNames,
      existingAliasNames: uniqueTeamNames.filter((name) => (aliasesByName.get(normalizeTeamName(name)) ?? []).length > 0),
      missingAliasNames: uniqueTeamNames.filter((name) => (aliasesByName.get(normalizeTeamName(name)) ?? []).length === 0),
      rows: compact || summary ? outputRows.map((row) => ({
        officialMarketEntryId: row.officialMarketEntryId,
        marketType: row.marketType,
        officialCode: row.officialCode,
        league: row.league,
        officialHomeTeam: row.officialHomeTeam,
        officialAwayTeam: row.officialAwayTeam,
        officialKickoff: row.officialKickoff,
        currentMatchStatus: row.currentMatchStatus,
        currentMatchReason: row.currentMatchReason,
        aliases: row.aliases,
        candidateCount: row.candidateCount,
        leagueCandidateCount: row.leagueCandidateCount,
        exactRoleCandidateCount: row.exactRoleCandidateCount,
        candidates: (summary ? row.candidates : row.candidates.filter((candidate) => candidate.leagueMatched)).map((candidate) => ({
          candidateMatchId: candidate.candidateMatchId,
          fixtureId: candidate.fixtureId,
          candidateKickoff: candidate.candidateKickoff,
          timeDiffMinutes: candidate.timeDiffMinutes,
          apiHomeTeamId: candidate.apiHomeTeamId,
          canonicalHomeTeamId: candidate.canonicalHomeTeamId,
          apiHomeTeamName: candidate.apiHomeTeamName,
          apiAwayTeamId: candidate.apiAwayTeamId,
          canonicalAwayTeamId: candidate.canonicalAwayTeamId,
          apiAwayTeamName: candidate.apiAwayTeamName,
          league: candidate.league,
          leagueId: candidate.leagueId,
          leagueMatched: candidate.leagueMatched,
          leagueEvidence: candidate.leagueEvidence,
        })),
      })) : outputRows,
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
