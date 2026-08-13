const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { PrismaClient } = require("../../node_modules/@prisma/client");

for (const raw of readFileSync(resolve(process.cwd(), ".env"), "utf8").split(/\r?\n/)) {
  const line = raw.trim(); if (!line || line.startsWith("#")) continue;
  const index = line.indexOf("="); if (index < 1) continue;
  const key = line.slice(0, index).trim(); if (process.env[key] !== undefined) continue;
  let value = line.slice(index + 1).trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
  process.env[key] = value;
}

async function main() {
const prisma = new PrismaClient();
try {
  const cronLogs = await prisma.syncLog.findMany({
    where: { provider: "API_FOOTBALL", type: "ODDS_PREMATCH_CRON" },
    orderBy: { createdAt: "desc" }, take: 10,
  });
  const success = cronLogs.find((log) => {
    try { return JSON.parse(log.message).resultStatus === "SUCCESS"; } catch { return false; }
  });
  if (!success) throw new Error("No successful automatic PREMATCH cron log found");
  const payload = JSON.parse(success.message);
  const startedAt = new Date(payload.startedAt); const finishedAt = new Date(payload.finishedAt);
  const executeLogs = await prisma.syncLog.findMany({
    where: { provider: "API_FOOTBALL", type: "ODDS_PREMATCH_EXECUTE", createdAt: { gte: startedAt, lte: finishedAt } },
    orderBy: { createdAt: "asc" }, select: { createdAt: true, requestCount: true, successCount: true, failedCount: true, message: true },
  });
  const unrelatedExternalLogs = await prisma.syncLog.findMany({
    where: {
      createdAt: { gte: startedAt, lte: finishedAt },
      type: { in: ["MATCH", "LIVE_STATUS_V2", "ODDS", "SPORTTERY_ODDS_V2"] },
    },
    select: { type: true, provider: true, requestCount: true, createdAt: true },
  });
  const [bookmakers, snapshots, selections, latest, cursors, manualReview, sportterySnapshots, sportteryLatest] = await Promise.all([
    prisma.bookmakerV2.count({ where: { provider: "API_FOOTBALL" } }),
    prisma.oddsSnapshotV2.count({ where: { provider: "API_FOOTBALL", sourceType: "BOOKMAKER", phase: "PRE_MATCH" } }),
    prisma.oddsSelectionV2.count({ where: { snapshot: { provider: "API_FOOTBALL", sourceType: "BOOKMAKER", phase: "PRE_MATCH" } } }),
    prisma.oddsLatestV2.count({ where: { snapshot: { provider: "API_FOOTBALL", sourceType: "BOOKMAKER", phase: "PRE_MATCH" } } }),
    prisma.oddsSyncCursorV2.count({ where: { provider: "API_FOOTBALL", phase: "PRE_MATCH" } }),
    prisma.officialMarketEntry.findMany({
      where: { businessDate: "2026-08-10", officialCode: { in: ["26083-0289-B53714", "26083-0290-B110532"] } },
      select: { officialCode: true, matchId: true, matchStatus: true, matchedFixtureId: true }, orderBy: { officialCode: "asc" },
    }),
    prisma.oddsSnapshotV2.count({ where: { sourceType: "SPORTTERY" } }),
    prisma.oddsLatestV2.count({ where: { snapshot: { sourceType: "SPORTTERY" } } }),
  ]);
  const noDue = cronLogs.find((log) => {
    try { return JSON.parse(log.message).resultStatus === "NO_DUE_PLAN" && log.createdAt > success.createdAt; } catch { return false; }
  });
  console.log(JSON.stringify({
    status: "PHASE4_CRON_AUDIT_PASS",
    automaticRun: payload,
    executeLogCount: executeLogs.length,
    executeRequestCost: executeLogs.reduce((sum, log) => sum + log.requestCount, 0),
    executeLogs,
    nextMinuteDuplicateProtection: noDue ? { status: "NO_DUE_PLAN", requestCount: noDue.requestCount, createdAt: noDue.createdAt.toISOString() } : null,
    unrelatedExternalLogs,
    database: { bookmakers, snapshots, selections, latest, cursors, sportterySnapshots, sportteryLatest },
    manualReview,
  }, null, 2));
} finally {
  await prisma.$disconnect();
}
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
