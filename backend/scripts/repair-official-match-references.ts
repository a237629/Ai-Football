import "dotenv/config";
import { PrismaService } from "../src/prisma/prisma.service";
import { ProviderFactory } from "../src/modules/data-source/provider.factory";
import { MockFootballProvider } from "../src/modules/data-provider/providers/mock-football.provider";
import { MockFootballAdapter } from "../src/modules/data-provider/adapters/mock-football.adapter";
import { ApiFootballProvider } from "../src/modules/data-provider/providers/api-football.provider";
import { ApiFootballAdapter } from "../src/modules/data-provider/adapters/api-football.adapter";
import { LeagueTranslationService } from "../src/modules/translation/league-translation.service";
import { TeamTranslationService } from "../src/modules/translation/team-translation.service";
import { TranslationService } from "../src/modules/translation/translation.service";
import { MatchTimeService } from "../src/modules/match-time/match-time.service";
import { SyncMatchService } from "../src/modules/data-provider/services/sync-match.service";
import { OfficialMatchIntegrityService } from "../src/modules/official-match/official-match-integrity.service";
import { TeamIdentityService } from "../src/modules/team-identity/team-identity.service";
import { LeagueIdentityService } from "../src/modules/team-identity/league-identity.service";

const prisma = new PrismaService();
const businessDate = process.argv.find((value) => /^\d{4}-\d{2}-\d{2}$/.test(value)) ?? "2026-08-08";
const shouldSync = process.argv.includes("--sync");
const shouldApply = process.argv.includes("--apply");

async function main() {
  await prisma.$connect();
  const integrity = new OfficialMatchIntegrityService(prisma);
  const before = await integrity.audit(businessDate);
  const sportteryBefore = await sportteryCounts();
  let matchSync: unknown = null;

  if (shouldSync) {
    const factory = new ProviderFactory(prisma, new MockFootballProvider(), new MockFootballAdapter(), new ApiFootballProvider(), new ApiFootballAdapter());
    const translations = new TranslationService(new LeagueTranslationService(prisma), new TeamTranslationService(prisma));
    const sync = new SyncMatchService(factory, prisma, translations, new MatchTimeService(), integrity);
    matchSync = await sync.syncMatches(businessDate, { forceApiFootball: true, exactDate: true });
  }

  const entries = await prisma.officialMarketEntry.findMany({
    where: { businessDate, matchStatus: "MATCHED", matchId: { not: null }, matchedFixtureId: { not: null } },
    orderBy: [{ kickoffTime: "asc" }, { marketType: "asc" }, { officialCode: "asc" }],
  });
  const oldMatchIds = [...new Set(entries.flatMap((entry) => entry.matchId == null ? [] : [entry.matchId]))];
  const existingOld = new Set((await prisma.match.findMany({ where: { id: { in: oldMatchIds } }, select: { id: true } })).map((match) => match.id));
  const stale = entries.filter((entry) => !existingOld.has(entry.matchId!));
  const apiProviders = (await prisma.dataProviderConfig.findMany({ where: { providerType: "API_FOOTBALL" }, select: { name: true } })).map((row) => row.name);
  const teams = new TeamIdentityService(prisma);
  const leagues = new LeagueIdentityService(prisma);
  const evidence = [];

  for (const entry of stale) {
    const sources = await prisma.dataSource.findMany({
      where: { externalId: entry.matchedFixtureId!, providerName: { in: apiProviders } },
      include: { match: { include: { homeTeam: true, awayTeam: true } } },
    });
    const source = sources.length === 1 ? sources[0] : null;
    const match = source?.match ?? null;
    const home = match ? await teams.compare(entry.homeTeamName, match.homeTeam) : null;
    const away = match ? await teams.compare(entry.awayTeamName, match.awayTeam) : null;
    const reversedHome = match ? await teams.compare(entry.homeTeamName, match.awayTeam) : null;
    const reversedAway = match ? await teams.compare(entry.awayTeamName, match.homeTeam) : null;
    const league = match ? await leagues.compare(entry.leagueName, match.league, match.leagueId) : null;
    const deltaMinutes = match ? Math.abs(entry.kickoffTime.getTime() - match.matchTimeUTC.getTime()) / 60_000 : null;
    const safe = Boolean(
      source && match && source.externalId === entry.matchedFixtureId &&
      home?.eligibleForAutoMatch && away?.eligibleForAutoMatch &&
      !(reversedHome?.eligibleForAutoMatch && reversedAway?.eligibleForAutoMatch) &&
      deltaMinutes != null && deltaMinutes <= 30,
    );
    evidence.push({
      officialEntryId: entry.id, marketType: entry.marketType, officialCode: entry.officialCode,
      oldMatchId: entry.matchId, fixtureId: entry.matchedFixtureId,
      dataSourceCount: sources.length, recoveredMatchId: match?.id ?? null,
      official: { league: entry.leagueName, home: entry.homeTeamName, away: entry.awayTeamName, kickoff: entry.kickoffTime.toISOString() },
      api: match ? { league: match.league, leagueId: match.leagueId, home: match.homeTeam.name, away: match.awayTeam.name, kickoff: match.matchTimeUTC.toISOString(), status: match.status } : null,
      identity: { home: home?.level ?? null, away: away?.level ?? null, reversedHome: reversedHome?.level ?? null, reversedAway: reversedAway?.level ?? null, leagueMatched: league?.matched ?? null, leagueEvidence: league?.evidence ?? null, deltaMinutes },
      classification: "SYNC_LIFECYCLE_BUG",
      safeToRebind: safe,
    });
  }

  if (shouldApply) {
    const unsafe = evidence.filter((row) => !row.safeToRebind || row.recoveredMatchId == null);
    if (unsafe.length) throw new Error(`Refusing repair: ${unsafe.length} references are not proven safe`);
    await prisma.$transaction(evidence.map((row) => prisma.officialMarketEntry.update({ where: { id: row.officialEntryId }, data: { matchId: row.recoveredMatchId! } })));
  }

  const after = await integrity.audit(businessDate);
  const sportteryAfter = await sportteryCounts();
  console.log(JSON.stringify({ businessDate, mode: { shouldSync, shouldApply }, before, matchSync, evidence, after, sporttery: { before: sportteryBefore, after: sportteryAfter, unchanged: JSON.stringify(sportteryBefore) === JSON.stringify(sportteryAfter) } }, null, 2));
}

async function sportteryCounts() {
  return {
    snapshots: await prisma.oddsSnapshotV2.count({ where: { sourceType: "SPORTTERY" } }),
    latest: await prisma.oddsLatestV2.count({ where: { snapshot: { sourceType: "SPORTTERY" } } }),
  };
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.stack : error);
  process.exitCode = 1;
}).finally(async () => prisma.$disconnect());
