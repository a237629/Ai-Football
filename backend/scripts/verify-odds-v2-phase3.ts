import "reflect-metadata";
import { OddsV2SourceType } from "@prisma/client";
import { PrismaService } from "../src/prisma/prisma.service";
import { MatchTimeService } from "../src/modules/match-time/match-time.service";
import { OddsBudgetGuard } from "../src/modules/odds-v2/odds-budget-guard.service";
import { OddsPreMatchRequestPlanner } from "../src/modules/odds-v2/odds-prematch-request-planner.service";
import { ApiFootballPreMatchOddsClient } from "../src/modules/odds-v2/api-football-prematch-odds.client";
import { ApiFootballPreMatchOddsAdapterV2 } from "../src/modules/odds-v2/adapters/api-football-prematch-odds.adapter-v2";
import { OddsPreMatchWorkerService } from "../src/modules/odds-v2/odds-prematch-worker.service";

async function main() {
  const prisma = new PrismaService();
  await prisma.$connect();
  try {
    const budget = new OddsBudgetGuard(prisma);
    const time = new MatchTimeService();
    const planner = new OddsPreMatchRequestPlanner(prisma, time, budget);
    const businessDate = process.argv[2] ?? "2026-08-09";
    const quota = await budget.current();
    const plan = await planner.planForExecution({ businessDate });
    const [sportterySnapshots, sportteryLatest, bookmakerSnapshots, bookmakerSelections, bookmakerLatest, bookmakers, bookmakerCursors, recentQuotaLogs] = await Promise.all([
      prisma.oddsSnapshotV2.count({ where: { sourceType: OddsV2SourceType.SPORTTERY } }),
      prisma.oddsLatestV2.count({ where: { snapshot: { sourceType: OddsV2SourceType.SPORTTERY } } }),
      prisma.oddsSnapshotV2.count({ where: { sourceType: OddsV2SourceType.BOOKMAKER } }),
      prisma.oddsSelectionV2.count({ where: { snapshot: { sourceType: OddsV2SourceType.BOOKMAKER } } }),
      prisma.oddsLatestV2.count({ where: { snapshot: { sourceType: OddsV2SourceType.BOOKMAKER } } }),
      prisma.bookmakerV2.count({ where: { provider: "API_FOOTBALL" } }),
      prisma.oddsSyncCursorV2.count({ where: { provider: "API_FOOTBALL", phase: "PRE_MATCH" } }),
      prisma.syncLog.findMany({ where: { provider: { contains: "API", mode: "insensitive" }, apiRemaining: { not: null } }, orderBy: { createdAt: "desc" }, take: 10, select: { provider: true, type: true, status: true, requestCount: true, apiRemaining: true, createdAt: true } }),
    ]);
    const ratio = quota.dailyLimit > 0 ? quota.dailyRemaining / quota.dailyLimit : 0;
    const gateProbe = ratio < 0.1 && plan.planned[0]
      ? await new OddsPreMatchWorkerService(prisma, planner, budget, new ApiFootballPreMatchOddsClient(budget), new ApiFootballPreMatchOddsAdapterV2(), time)
        .execute({ businessDate, fixtureIds: [plan.planned[0].fixtureId] })
      : null;
    console.log(JSON.stringify({
      businessDate,
      quota: { ...quota, remainingRatio: Number(ratio.toFixed(4)) },
      canaryDecision: ratio < 0.1 ? "QUOTA_TOO_LOW_FOR_CANARY" : ratio < 0.2 ? "SINGLE_CANARY_ONLY" : "UP_TO_FIVE_CANARY_ALLOWED",
      planner: { approvedCount: plan.plannedRequests, approved: plan.planned.slice(0, 5) },
      gateProbe,
      database: { sportterySnapshots, sportteryLatest, bookmakerSnapshots, bookmakerSelections, bookmakerLatest, bookmakers, bookmakerCursors },
      recentQuotaLogs,
      externalRequests: 0,
    }, null, 2));
  } finally { await prisma.$disconnect(); }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
