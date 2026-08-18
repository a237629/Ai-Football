import 'reflect-metadata';
import { PrismaService } from '../src/prisma/prisma.service';
import { TeamIdentityService } from '../src/modules/team-identity/team-identity.service';
import { LeagueIdentityService } from '../src/modules/team-identity/league-identity.service';
import { OfficialMatchMatcherService } from '../src/modules/official-match/official-match-matcher.service';
import { OfficialMatchService } from '../src/modules/official-match/official-match.service';
import { OfficialMatchIntegrityService } from '../src/modules/official-match/official-match-integrity.service';
import { OfficialMarketSyncService } from '../src/modules/official-match/official-market-sync.service';
import { SportteryJingcaiProvider } from '../src/modules/official-match/providers/sporttery-jingcai.provider';
import { BeijingDanchangProvider } from '../src/modules/official-match/providers/beijing-danchang.provider';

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
    const jingcaiProvider = new SportteryJingcaiProvider();
    const beidanProvider = new BeijingDanchangProvider();
    const integrity = new OfficialMatchIntegrityService(prisma);
    const service = new OfficialMarketSyncService(
      prisma,
      importer,
      jingcaiProvider,
      beidanProvider,
      integrity,
    );

    const before = await prisma.officialMarketEntry.findMany({
      where: { businessDate },
      select: { id: true, marketType: true, officialCode: true },
    });
    const beforeKey = new Set(before.map((item) => `${item.marketType}:${item.officialCode}`));

    const jingcai = await service.syncJingcai(businessDate);
    const jingcaiSnapshot = await prisma.officialMarketSnapshot.findFirst({
      where: { businessDate, marketType: 'JINGCAI' },
      orderBy: { fetchedAt: 'desc' },
      select: { id: true, fetchedAt: true },
    });
    const afterJingcai = await prisma.officialMarketEntry.findMany({
      where: { businessDate, marketType: 'JINGCAI' },
      select: { officialCode: true },
    });
    const jingcaiCreated = afterJingcai.filter((item) => !beforeKey.has(`JINGCAI:${item.officialCode}`)).length;
    const jingcaiExisting = afterJingcai.length - jingcaiCreated;

    const beidan = await (service as any).syncProvider('BEIDAN', businessDate, beidanProvider);
    await integrity.auditAndWarn('OFFICIAL_MARKET_SYNC_BEIDAN', businessDate);
    const beidanSnapshot = await prisma.officialMarketSnapshot.findFirst({
      where: { businessDate, marketType: 'BEIDAN' },
      orderBy: { fetchedAt: 'desc' },
      select: { id: true, fetchedAt: true },
    });
    const afterBeidan = await prisma.officialMarketEntry.findMany({
      where: { businessDate, marketType: 'BEIDAN' },
      select: { officialCode: true },
    });
    const beidanCreated = afterBeidan.filter((item) => !beforeKey.has(`BEIDAN:${item.officialCode}`)).length;
    const beidanExisting = afterBeidan.length - beidanCreated;

    const entries = await prisma.officialMarketEntry.findMany({
      where: { businessDate },
      select: {
        id: true,
        marketType: true,
        officialCode: true,
        matchId: true,
        matchedFixtureId: true,
        kickoffTime: true,
        homeTeamName: true,
        awayTeamName: true,
      },
    });
    const jingcaiMatchIds = new Set(entries.filter((item) => item.marketType === 'JINGCAI' && item.matchId).map((item) => item.matchId));
    const beidanMatchIds = new Set(entries.filter((item) => item.marketType === 'BEIDAN' && item.matchId).map((item) => item.matchId));
    const overlap = [...jingcaiMatchIds].filter((id) => beidanMatchIds.has(id)).length;
    const uniqueKeys = new Set(entries.map((item) =>
      item.matchedFixtureId
        ? `FIXTURE:${item.matchedFixtureId}`
        : `${item.kickoffTime.toISOString()}|${item.homeTeamName}|${item.awayTeamName}`,
    ));

    console.log(JSON.stringify({
      businessDate,
      jingcai: {
        ...jingcai,
        feedMatches: jingcai.official,
        businessWindowMatches: jingcai.official,
        createdEntries: jingcaiCreated,
        updatedEntries: jingcaiExisting,
        existingEntries: jingcaiExisting,
        officialSnapshotId: jingcaiSnapshot?.id?.toString() ?? null,
        snapshotCreatedAt: jingcaiSnapshot?.fetchedAt.toISOString() ?? null,
      },
      beidan: {
        ...beidan,
        feedMatches: beidan.official,
        businessWindowMatches: beidan.official,
        createdEntries: beidanCreated,
        updatedEntries: beidanExisting,
        existingEntries: beidanExisting,
        officialSnapshotId: beidanSnapshot?.id?.toString() ?? null,
        snapshotCreatedAt: beidanSnapshot?.fetchedAt.toISOString() ?? null,
      },
      officialMarketEntries: {
        jingcai: entries.filter((item) => item.marketType === 'JINGCAI').length,
        beidan: entries.filter((item) => item.marketType === 'BEIDAN').length,
        overlap,
        uniqueOfficialMatches: uniqueKeys.size,
      },
    }, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : String(error));
  process.exitCode = 1;
});
