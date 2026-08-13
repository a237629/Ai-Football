import 'reflect-metadata';
import { PrismaService } from '../src/prisma/prisma.service';
import { apiTeamIdFromLogo, detectTeamNameLanguage, normalizeTeamName } from '../src/modules/team-identity/team-name-normalizer';

type ReviewedFixture = {
  marketType: 'JINGCAI' | 'BEIDAN';
  officialCode: string;
  fixtureId: string;
  expectedLeagueId: number;
};

const REVIEWED: ReviewedFixture[] = [
  { marketType: 'BEIDAN', officialCode: '26083-0273-B105148', fixtureId: '1565210', expectedLeagueId: 283 },
  { marketType: 'BEIDAN', officialCode: '26083-0274-B97646', fixtureId: '1548989', expectedLeagueId: 119 },
  { marketType: 'BEIDAN', officialCode: '26083-0275-B52711', fixtureId: '1494239', expectedLeagueId: 113 },
  { marketType: 'BEIDAN', officialCode: '26083-0276-B52712', fixtureId: '1494240', expectedLeagueId: 113 },
  { marketType: 'BEIDAN', officialCode: '26083-0277-B108038', fixtureId: '1576441', expectedLeagueId: 95 },
  { marketType: 'BEIDAN', officialCode: '26083-0278-B108042', fixtureId: '1576444', expectedLeagueId: 95 },
  { marketType: 'BEIDAN', officialCode: '26083-0279-B51801', fixtureId: '1495905', expectedLeagueId: 104 },
  { marketType: 'BEIDAN', officialCode: '26083-0280-B52503', fixtureId: '1497652', expectedLeagueId: 114 },
  { marketType: 'BEIDAN', officialCode: '26083-0281-B99148', fixtureId: '1551746', expectedLeagueId: 89 },
  { marketType: 'BEIDAN', officialCode: '26083-0282-B99147', fixtureId: '1551745', expectedLeagueId: 89 },
  { marketType: 'BEIDAN', officialCode: '26083-0283-B105147', fixtureId: '1565212', expectedLeagueId: 283 },
  { marketType: 'BEIDAN', officialCode: '26083-0284-B102759', fixtureId: '1567409', expectedLeagueId: 48 },
  { marketType: 'BEIDAN', officialCode: '26083-0285-B107412', fixtureId: '1575453', expectedLeagueId: 94 },
  { marketType: 'BEIDAN', officialCode: '26083-0286-B54623', fixtureId: '1508831', expectedLeagueId: 164 },
  { marketType: 'BEIDAN', officialCode: '26083-0287-B110541', fixtureId: '1493049', expectedLeagueId: 128 },
  { marketType: 'BEIDAN', officialCode: '26083-0288-B55047', fixtureId: '1520805', expectedLeagueId: 72 },
  { marketType: 'JINGCAI', officialCode: '周一001', fixtureId: '1494239', expectedLeagueId: 113 },
  { marketType: 'JINGCAI', officialCode: '周一002', fixtureId: '1494240', expectedLeagueId: 113 },
  { marketType: 'JINGCAI', officialCode: '周一003', fixtureId: '1575453', expectedLeagueId: 94 },
];

async function main() {
  const businessDate = process.argv[2] ?? '2026-08-10';
  const apply = process.argv.includes('--apply');
  const prisma = new PrismaService();
  await prisma.$connect();
  try {
    const provider = await prisma.dataProviderConfig.findFirstOrThrow({
      where: { providerType: 'API_FOOTBALL' },
      orderBy: { priority: 'desc' },
      select: { name: true },
    });
    const evidenceRows: any[] = [];
    const proposed = new Map<string, {
      officialTeamName: string;
      role: 'HOME' | 'AWAY';
      teamId: number;
      apiTeamId: string;
      canonicalTeamName: string;
      sources: string[];
    }>();
    const conflicts: any[] = [];

    for (const reviewed of REVIEWED) {
      const entry = await prisma.officialMarketEntry.findFirstOrThrow({
        where: { businessDate, marketType: reviewed.marketType, officialCode: reviewed.officialCode },
      });
      const source = await prisma.dataSource.findUniqueOrThrow({
        where: { providerName_externalId: { providerName: provider.name, externalId: reviewed.fixtureId } },
        include: { match: { include: { homeTeam: true, awayTeam: true } } },
      });
      const match = source.match;
      const timeDiffMinutes = Math.abs(match.matchTimeUTC.getTime() - entry.kickoffTime.getTime()) / 60_000;
      if (timeDiffMinutes > 30) throw new Error(`${reviewed.officialCode}: time diff ${timeDiffMinutes} exceeds Matcher window`);
      if (match.leagueId !== reviewed.expectedLeagueId) throw new Error(`${reviewed.officialCode}: expected leagueId ${reviewed.expectedLeagueId}, got ${match.leagueId}`);
      const homeApiTeamId = apiTeamIdFromLogo(match.homeTeam.logoUrl ?? match.homeTeam.logo);
      const awayApiTeamId = apiTeamIdFromLogo(match.awayTeam.logoUrl ?? match.awayTeam.logo);
      if (!homeApiTeamId || !awayApiTeamId) throw new Error(`${reviewed.officialCode}: local canonical Team lacks API team identity`);

      const pair = [
        { officialTeamName: entry.homeTeamName, role: 'HOME' as const, team: match.homeTeam, apiTeamId: homeApiTeamId },
        { officialTeamName: entry.awayTeamName, role: 'AWAY' as const, team: match.awayTeam, apiTeamId: awayApiTeamId },
      ];
      for (const item of pair) {
        const normalizedAlias = normalizeTeamName(item.officialTeamName);
        const existing = await prisma.teamAlias.findMany({ where: { normalizedAlias, verified: true } });
        const conflicting = existing.filter((alias) => alias.teamId !== item.team.id || alias.apiTeamId !== item.apiTeamId);
        if (conflicting.length) {
          conflicts.push({ officialTeamName: item.officialTeamName, role: item.role, expectedTeamId: item.team.id, expectedApiTeamId: item.apiTeamId, existing: conflicting });
          continue;
        }
        const current = proposed.get(normalizedAlias);
        if (current && (current.teamId !== item.team.id || current.apiTeamId !== item.apiTeamId)) {
          conflicts.push({ officialTeamName: item.officialTeamName, role: item.role, expectedTeamId: item.team.id, expectedApiTeamId: item.apiTeamId, proposed: current });
          continue;
        }
        proposed.set(normalizedAlias, {
          officialTeamName: item.officialTeamName,
          role: item.role,
          teamId: item.team.id,
          apiTeamId: item.apiTeamId,
          canonicalTeamName: item.team.name,
          sources: [...new Set([...(current?.sources ?? []), `${reviewed.marketType}:${reviewed.officialCode}`])],
        });
      }
      evidenceRows.push({
        officialMarketEntryId: entry.id,
        marketType: entry.marketType,
        officialCode: entry.officialCode,
        league: entry.leagueName,
        officialHomeTeam: entry.homeTeamName,
        officialAwayTeam: entry.awayTeamName,
        officialKickoff: entry.kickoffTime.toISOString(),
        candidateMatchId: match.id,
        fixtureId: source.externalId,
        candidateKickoff: match.matchTimeUTC.toISOString(),
        timeDiffMinutes,
        apiHomeTeamId: homeApiTeamId,
        apiHomeTeamName: match.homeTeam.name,
        apiAwayTeamId: awayApiTeamId,
        apiAwayTeamName: match.awayTeam.name,
        apiLeague: match.league,
        apiLeagueId: match.leagueId,
        evidence: ['UNIQUE_REVIEWED_MATCHUP', 'LEAGUE_CONSISTENT', 'ROLE_CONSISTENT', 'HOME_TO_HOME', 'AWAY_TO_AWAY'],
        confidence: 95,
        decision: 'SAFE_ALIAS_CREATE',
      });
    }

    const existingAliases = [];
    const createdAliases = [];
    if (apply && conflicts.length === 0) {
      for (const value of proposed.values()) {
        const normalizedAlias = normalizeTeamName(value.officialTeamName);
        const existing = await prisma.teamAlias.findUnique({
          where: { teamId_normalizedAlias: { teamId: value.teamId, normalizedAlias } },
        });
        if (existing) {
          existingAliases.push(value);
          await prisma.teamAlias.update({
            where: { id: existing.id },
            data: { alias: value.officialTeamName, apiTeamId: value.apiTeamId, language: detectTeamNameLanguage(value.officialTeamName), source: 'OFFICIAL_TIME_ROLE_LEAGUE_REVIEW', verified: true, confidence: 95 },
          });
        } else {
          await prisma.teamAlias.create({
            data: { teamId: value.teamId, apiTeamId: value.apiTeamId, alias: value.officialTeamName, normalizedAlias, language: detectTeamNameLanguage(value.officialTeamName), source: 'OFFICIAL_TIME_ROLE_LEAGUE_REVIEW', verified: true, confidence: 95 },
          });
          createdAliases.push(value);
        }
      }
    }

    const manualReviewEntries = await prisma.officialMarketEntry.findMany({
      where: {
        businessDate,
        NOT: { OR: REVIEWED.map((item) => ({ marketType: item.marketType, officialCode: item.officialCode })) },
      },
      select: { id: true, marketType: true, officialCode: true, leagueName: true, homeTeamName: true, awayTeamName: true, kickoffTime: true },
      orderBy: [{ marketType: 'asc' }, { officialCode: 'asc' }],
    });
    console.log(JSON.stringify({
      businessDate,
      mode: apply ? 'APPLY' : 'DRY_RUN',
      evidenceRows,
      proposedAliasCount: proposed.size,
      createdAliasCount: createdAliases.length,
      existingAliasCount: existingAliases.length,
      conflictCount: conflicts.length,
      conflicts,
      createdAliases,
      existingAliases,
      manualReviewCount: manualReviewEntries.length,
      manualReviewEntries: manualReviewEntries.map((entry) => ({ ...entry, kickoffTime: entry.kickoffTime.toISOString(), decision: 'MANUAL_REVIEW_REQUIRED', evidence: ['LOCAL_MATCHUP_NOT_FOUND', 'DO_NOT_FORCE_BIND'] })),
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
