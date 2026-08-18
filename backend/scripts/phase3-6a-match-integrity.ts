import 'reflect-metadata';
import { PrismaService } from '../src/prisma/prisma.service';
import { TeamIdentityService } from '../src/modules/team-identity/team-identity.service';
import { LeagueIdentityService } from '../src/modules/team-identity/league-identity.service';
import { OfficialMatchMatcherService } from '../src/modules/official-match/official-match-matcher.service';
import { OfficialMatchService } from '../src/modules/official-match/official-match.service';
import { OfficialMatchIntegrityService } from '../src/modules/official-match/official-match-integrity.service';
import type { OfficialMarketType } from '../src/modules/official-match/dto/official-market-match.input';

async function main() {
  const businessDate = process.argv[2] ?? '2026-08-10';
  const prisma = new PrismaService();
  await prisma.$connect();
  try {
    const matcher = new OfficialMatchMatcherService(
      prisma,
      new TeamIdentityService(prisma),
      new LeagueIdentityService(prisma),
    );
    const importer = new OfficialMatchService(prisma, matcher);
    const integrityService = new OfficialMatchIntegrityService(prisma);
    const entries = await prisma.officialMarketEntry.findMany({
      where: { businessDate },
      orderBy: [{ marketType: 'asc' }, { kickoffTime: 'asc' }, { officialCode: 'asc' }],
    });
    const result = await importer.importMany(entries.map((entry) => ({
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
    })));
    const current = await prisma.officialMarketEntry.findMany({
      where: { businessDate },
      select: {
        marketType: true,
        matchId: true,
        matchedFixtureId: true,
        matchStatus: true,
        kickoffTime: true,
        homeTeamName: true,
        awayTeamName: true,
        match: { select: { status: true, matchTimeUTC: true } },
      },
    });
    const unique = new Map<string, typeof current[number]>();
    for (const entry of current) {
      const key = entry.matchedFixtureId
        ? `FIXTURE:${entry.matchedFixtureId}`
        : `${entry.kickoffTime.toISOString()}|${entry.homeTeamName}|${entry.awayTeamName}`;
      unique.set(key, entry);
    }
    const statuses: Record<string, number> = {
      SCHEDULED: 0,
      LIVE: 0,
      FINISHED: 0,
      POSTPONED: 0,
      CANCELLED: 0,
      MATCH_MISSING: 0,
    };
    for (const entry of unique.values()) {
      const status = entry.match?.status ?? 'MATCH_MISSING';
      statuses[status] = (statuses[status] ?? 0) + 1;
    }
    const now = new Date();
    const scheduledMatchedFixtures = [...unique.values()].filter((entry) =>
      entry.matchStatus === 'MATCHED' &&
      entry.matchedFixtureId &&
      entry.match?.status === 'SCHEDULED' &&
      entry.match.matchTimeUTC > now,
    ).length;
    const integrity = await integrityService.audit(businessDate);
    console.log(JSON.stringify({
      businessDate,
      matcher: {
        officialEntries: entries.length,
        matchedEntries: result.matched,
        unmatchedEntries: result.unmatched,
        ambiguousEntries: result.ambiguous,
        matchRate: entries.length ? result.matched / entries.length : 0,
      },
      uniqueOfficialMatches: unique.size,
      integrity,
      statusDistribution: statuses,
      futureScheduledMatchedFixtures: scheduledMatchedFixtures,
      now: now.toISOString(),
    }, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : String(error));
  process.exitCode = 1;
});
