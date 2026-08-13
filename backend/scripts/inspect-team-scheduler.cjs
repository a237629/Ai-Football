const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

async function main() {
  const logs = await prisma.syncLog.findMany({
    where: {
      type: {
        in: [
          "TEAM_INTELLIGENCE_STANDINGS_CRON",
          "TEAM_INTELLIGENCE_AVAILABILITY_CRON",
          "TEAM_INTELLIGENCE_STANDINGS",
          "TEAM_INTELLIGENCE_AVAILABILITY",
        ],
      },
    },
    orderBy: { createdAt: "desc" },
    take: 12,
    select: { id: true, createdAt: true, type: true, status: true, requestCount: true, message: true },
  });

  console.log(JSON.stringify(logs.map((log) => {
    const message = JSON.parse(log.message || "{}");
    return {
      id: log.id,
      createdAt: log.createdAt,
      type: log.type,
      status: log.status,
      requestCount: log.requestCount,
      resultStatus: message.resultStatus ?? message.status,
      runId: message.runId,
      businessDate: message.businessDate,
      planned: message.planned ?? message.requestedLeagueCount,
      executed: message.executed ?? message.leagueResults?.length,
      cost: message.requestCost ?? message.totalRequests,
      rows: message.mappedRows ?? message.storedCount,
      unmappedRows: message.unmappedRows ?? message.mappingRequiredCount,
      duplicates: message.duplicateKeys,
      quotaBefore: message.quotaBefore?.dailyRemaining,
      quotaAfter: message.quotaAfter?.dailyRemaining,
      quotaWindowKey: message.quotaWindowKey,
      leagueResults: message.leagueResults?.map((league) => ({
        leagueId: league.leagueId,
        status: league.status,
        rawCount: league.rawCount,
        storedCount: league.storedCount,
        unmapped: league.mappingRequiredCount,
      })),
    };
  }), null, 2));
}

main().finally(() => prisma.$disconnect());
