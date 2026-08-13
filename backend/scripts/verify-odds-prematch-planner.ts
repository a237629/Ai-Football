import "dotenv/config";
import { OddsV2SourceType } from "@prisma/client";
import { MatchTimeService } from "../src/modules/match-time/match-time.service";
import { OddsBudgetGuard } from "../src/modules/odds-v2/odds-budget-guard.service";
import { OddsPreMatchRequestPlanner } from "../src/modules/odds-v2/odds-prematch-request-planner.service";
import { SportteryOddsAdapter } from "../src/modules/odds-v2/adapters/sporttery-odds.adapter";
import { SportteryOddsSchedulerService } from "../src/modules/odds-v2/sporttery-odds-scheduler.service";
import { SportteryOddsWriterService } from "../src/modules/odds-v2/sporttery-odds-writer.service";
import { OfficialMarketSyncService } from "../src/modules/official-match/official-market-sync.service";
import { OfficialMatchMatcherService } from "../src/modules/official-match/official-match-matcher.service";
import { OfficialMatchService } from "../src/modules/official-match/official-match.service";
import { OfficialMatchIntegrityService } from "../src/modules/official-match/official-match-integrity.service";
import { BeijingDanchangProvider } from "../src/modules/official-match/providers/beijing-danchang.provider";
import { SportteryJingcaiProvider } from "../src/modules/official-match/providers/sporttery-jingcai.provider";
import { LeagueIdentityService } from "../src/modules/team-identity/league-identity.service";
import { TeamIdentityService } from "../src/modules/team-identity/team-identity.service";
import { PrismaService } from "../src/prisma/prisma.service";

const prisma = new PrismaService();
const simulationDate = process.argv[2] ?? "2026-08-08";

async function main() {
  await prisma.$connect();
  const time = new MatchTimeService();
  const budgetGuard = new OddsBudgetGuard(prisma);
  const planner = new OddsPreMatchRequestPlanner(prisma, time, budgetGuard);
  const beforePlanner = await isolationCounts();

  const pointPlan = await planner.plan({ businessDate: simulationDate, simulateAt: `${simulationDate}T02:00:00.000Z` });
  const simulation = await planner.simulateBusinessDay(simulationDate);
  const afterPlanner = await isolationCounts();
  if (simulation.theoreticalMaxNodes > 780) throw new Error(`Planner bug: theoretical max ${simulation.theoreticalMaxNodes} exceeds 780`);
  if (simulation.duplicateNodeCount !== 0) throw new Error(`Planner bug: ${simulation.duplicateNodeCount} duplicate nodes`);
  if (simulation.externalRequests !== 0) throw new Error("Dry run performed external requests");
  if (beforePlanner.bookmakerSnapshots !== afterPlanner.bookmakerSnapshots || beforePlanner.bookmakers !== afterPlanner.bookmakers) {
    throw new Error("Planner changed BOOKMAKER storage");
  }

  const currentBusinessDate = time.getRange().jingCaiDate;
  const currentKnown = await prisma.officialMarketEntry.count({ where: { businessDate: currentBusinessDate, marketType: "JINGCAI" } });
  const identities = new TeamIdentityService(prisma);
  const leagues = new LeagueIdentityService(prisma);
  const matcher = new OfficialMatchMatcherService(prisma, identities, leagues);
  const importer = new OfficialMatchService(prisma, matcher);
  const jingcaiProvider = new SportteryJingcaiProvider();
  const officialSync = new OfficialMarketSyncService(prisma, importer, jingcaiProvider, new BeijingDanchangProvider(), new OfficialMatchIntegrityService(prisma));
  const writer = new SportteryOddsWriterService(prisma, new SportteryOddsAdapter());
  const scheduler = new SportteryOddsSchedulerService(prisma, time, officialSync, writer);

  // The live feed discovers the current business day once when it has not yet
  // been imported. Scheduler itself still honors the no-known-events no-request rule.
  const discovery = currentKnown === 0 ? await officialSync.syncJingcai(currentBusinessDate) : null;
  const sportteryBefore = await sportteryCounts();
  const latestBefore = await newestLastSeen();
  const firstScheduler = await scheduler.run({ businessDate: currentBusinessDate, force: true });
  const latestAfterFirst = await newestLastSeen();
  const secondScheduler = await scheduler.run({ businessDate: currentBusinessDate, force: true });
  const latestAfterSecond = await newestLastSeen();
  const sportteryAfter = await sportteryCounts();

  console.log(JSON.stringify({
    simulationDate,
    dryRunEndpointEquivalent: pointPlan,
    fullBusinessDay: { ...simulation, planned: undefined },
    pagingTotalHistorical20FixtureSample: { distribution: { "1": 20 }, samples: 20, expectedCostPerFixture: 1, source: "previous real API-Football audit" },
    plannerIsolation: { before: beforePlanner, after: afterPlanner, unchanged: JSON.stringify(beforePlanner) === JSON.stringify(afterPlanner) },
    sportteryScheduler: {
      businessDate: currentBusinessDate,
      currentKnownBeforeDiscovery: currentKnown,
      discovery,
      firstScheduler,
      secondScheduler,
      countsBefore: sportteryBefore,
      countsAfter: sportteryAfter,
      newestLastSeen: { before: latestBefore, afterFirst: latestAfterFirst, afterSecond: latestAfterSecond, advanced: Boolean(latestAfterSecond && latestBefore !== latestAfterSecond) },
    },
  }, null, 2));
}

async function isolationCounts() {
  return {
    bookmakers: await prisma.bookmakerV2.count(),
    bookmakerSnapshots: await prisma.oddsSnapshotV2.count({ where: { sourceType: OddsV2SourceType.BOOKMAKER } }),
    allSnapshots: await prisma.oddsSnapshotV2.count(),
    selections: await prisma.oddsSelectionV2.count(),
    latest: await prisma.oddsLatestV2.count(),
  };
}

async function sportteryCounts() {
  return {
    sourceSnapshots: await prisma.officialMarketSnapshot.count({ where: { marketType: "JINGCAI" } }),
    snapshots: await prisma.oddsSnapshotV2.count({ where: { sourceType: OddsV2SourceType.SPORTTERY } }),
    latest: await prisma.oddsLatestV2.count({ where: { snapshot: { sourceType: OddsV2SourceType.SPORTTERY } } }),
  };
}

async function newestLastSeen() {
  const row = await prisma.oddsLatestV2.findFirst({ where: { snapshot: { sourceType: OddsV2SourceType.SPORTTERY } }, orderBy: { lastSeenAt: "desc" }, select: { lastSeenAt: true } });
  return row?.lastSeenAt.toISOString() ?? null;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.stack : error);
  process.exitCode = 1;
}).finally(async () => prisma.$disconnect());
