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

const prisma = new PrismaClient();
const parse = (value) => { try { return JSON.parse(value); } catch { return {}; } };
const nodes = ["FIRST_CAPTURED", "MID_12H", "MID_9H", "MID_6H_OR_3H", "NEAR_90M", "FINAL_15M"];

async function main() {
  const businessDate = "2026-08-10";
  const start = new Date("2026-08-10T02:00:00.000Z");
  const end = new Date("2026-08-11T02:00:00.000Z");
  const observationStart = new Date("2026-08-10T14:30:00.000Z");
  const now = new Date();
  const [entries, cronLogs, executeLogs, latestRows, historyGroups, hiddenLogs, manualReview] = await Promise.all([
    prisma.officialMarketEntry.findMany({ where: { businessDate }, select: { id: true, matchId: true, matchStatus: true, matchedFixtureId: true, officialCode: true } }),
    prisma.syncLog.findMany({ where: { provider: "API_FOOTBALL", type: "ODDS_PREMATCH_CRON", createdAt: { gte: start, lt: end } }, orderBy: { createdAt: "asc" } }),
    prisma.syncLog.findMany({ where: { provider: "API_FOOTBALL", type: "ODDS_PREMATCH_EXECUTE", createdAt: { gte: start, lt: end } }, orderBy: { createdAt: "asc" } }),
    prisma.oddsLatestV2.findMany({ where: { snapshot: { provider: "API_FOOTBALL", sourceType: "BOOKMAKER", phase: "PRE_MATCH" } }, include: { snapshot: { include: { bookmaker: true } } } }),
    prisma.oddsSnapshotV2.groupBy({ by: ["identityHash"], where: { provider: "API_FOOTBALL", sourceType: "BOOKMAKER", phase: "PRE_MATCH" }, _count: { _all: true }, orderBy: { _count: { identityHash: "desc" } } }),
    prisma.syncLog.findMany({ where: { createdAt: { gte: start, lt: end }, type: { in: ["MATCH", "LIVE_STATUS_V2", "ODDS", "SPORTTERY_ODDS_V2"] }, requestCount: { gt: 0 } }, select: { type: true, provider: true, requestCount: true, createdAt: true } }),
    prisma.officialMarketEntry.findMany({ where: { businessDate, officialCode: { in: ["26083-0289-B53714", "26083-0290-B110532"] } }, select: { officialCode: true, matchId: true, matchStatus: true, matchedFixtureId: true }, orderBy: { officialCode: "asc" } }),
  ]);
  const matchedEntries = entries.filter((item) => item.matchStatus === "MATCHED" && item.matchedFixtureId);
  const uniqueFixtures = new Set(matchedEntries.map((item) => item.matchedFixtureId));
  const matchIds = [...new Set(matchedEntries.map((item) => item.matchId).filter(Boolean))];
  const scheduledFixtures = await prisma.match.count({ where: { id: { in: matchIds }, status: "SCHEDULED" } });
  const payloads = cronLogs.map((log) => ({ log, payload: parse(log.message) }));
  const observationPayloads = payloads.filter((item) => item.log.createdAt >= observationStart);
  const nodeLogs = payloads.flatMap((item) => item.payload.nodeLogs ?? []);
  const nodeKeys = nodeLogs.map((item) => `${item.fixtureId}:${item.dueNode}`);
  const duplicateNodeRequests = nodeKeys.length - new Set(nodeKeys).size;
  const distribution = Object.fromEntries(nodes.map((node) => {
    const values = nodeLogs.filter((item) => item.dueNode === node);
    return [node, {
      planned: values.length,
      executed: values.length,
      committed: values.filter((item) => item.result === "COMMITTED").length,
      noOdds: values.filter((item) => item.result === "REQUEST_SUCCESS_NO_ODDS").length,
      failed: values.filter((item) => !["COMMITTED", "REQUEST_SUCCESS_NO_ODDS"].includes(item.result)).length,
    }];
  }));
  const fixtureByBookmaker = new Map(); const fixtureByMarket = new Map();
  let sourceKnown = 0; let current = 0; let stale = 0; let unknown = 0;
  for (const latest of latestRows) {
    const snapshot = latest.snapshot;
    const bookmaker = snapshot.bookmaker?.name ?? "UNKNOWN";
    const fixture = snapshot.fixtureId;
    if (fixture) fixtureByBookmaker.set(bookmaker, new Set([...(fixtureByBookmaker.get(bookmaker) ?? []), fixture]));
    if (fixture) fixtureByMarket.set(snapshot.marketKey, new Set([...(fixtureByMarket.get(snapshot.marketKey) ?? []), fixture]));
    if (snapshot.sourceUpdatedAt) sourceKnown++;
    if (!snapshot.sourceUpdatedAt) unknown++;
    else if ((now.getTime() - snapshot.sourceUpdatedAt.getTime()) / 1000 <= snapshot.freshnessThresholdSecs) current++;
    else stale++;
  }
  const multiHistory = historyGroups.filter((item) => item._count._all > 1).slice(0, 10);
  const historySamples = await Promise.all(multiHistory.slice(0, 3).map(async (group) => {
    const rows = await prisma.oddsSnapshotV2.findMany({ where: { identityHash: group.identityHash }, orderBy: { capturedAt: "asc" }, select: { matchId: true, fixtureId: true, marketKey: true, lineKey: true, capturedAt: true, bookmaker: { select: { externalBookmakerId: true, name: true } } } });
    return { identityHash: group.identityHash, count: group._count._all, ...rows[0], capturedAt: rows.map((row) => row.capturedAt.toISOString()) };
  }));
  const [bookmakers, snapshots, selections, latest, cursors] = await Promise.all([
    prisma.bookmakerV2.count({ where: { provider: "API_FOOTBALL" } }),
    prisma.oddsSnapshotV2.count({ where: { provider: "API_FOOTBALL", sourceType: "BOOKMAKER", phase: "PRE_MATCH" } }),
    prisma.oddsSelectionV2.count({ where: { snapshot: { provider: "API_FOOTBALL", sourceType: "BOOKMAKER", phase: "PRE_MATCH" } } }),
    prisma.oddsLatestV2.count({ where: { snapshot: { provider: "API_FOOTBALL", sourceType: "BOOKMAKER", phase: "PRE_MATCH" } } }),
    prisma.oddsSyncCursorV2.count({ where: { provider: "API_FOOTBALL", phase: "PRE_MATCH" } }),
  ]);
  const requestCost = executeLogs.reduce((sum, item) => sum + item.requestCount, 0);
  const committedObservations = executeLogs.reduce((sum, item) => sum + item.successCount, 0);
  const observationHiddenLogs = hiddenLogs.filter((item) => item.createdAt >= observationStart);
  console.log(JSON.stringify({
    status: now >= end ? "BUSINESS_DAY_COMPLETE" : "OBSERVATION_IN_PROGRESS",
    businessDate, observedAt: now.toISOString(), window: { start: start.toISOString(), end: end.toISOString(), observationStart: observationStart.toISOString() },
    official: { entries: entries.length, matchedEntries: matchedEntries.length, uniqueMatchedFixtures: uniqueFixtures.size, scheduledFixtures },
    cron: {
      totalRounds: cronLogs.length,
      phase41Rounds: observationPayloads.length,
      phase41NoDueRounds: observationPayloads.filter((item) => item.payload.resultStatus === "NO_DUE_PLAN").length,
      noDueRounds: payloads.filter((item) => item.payload.resultStatus === "NO_DUE_PLAN").length,
      lockedRounds: payloads.filter((item) => item.payload.resultStatus === "SKIPPED_LOCKED").length,
      successRounds: payloads.filter((item) => item.payload.resultStatus === "SUCCESS").length,
      plannedNodes: payloads.reduce((sum, item) => sum + Number(item.payload.plannedRequests ?? 0), 0),
      executedNodes: nodeLogs.length,
      committedNodes: nodeLogs.filter((item) => item.result === "COMMITTED").length,
      noOddsNodes: nodeLogs.filter((item) => item.result === "REQUEST_SUCCESS_NO_ODDS").length,
      failedNodes: nodeLogs.filter((item) => !["COMMITTED", "REQUEST_SUCCESS_NO_ODDS"].includes(item.result)).length,
      duplicateNodeRequests,
      distribution,
    },
    cost: { requestCost, budget: 1200, usagePercent: Number((requestCost / 1200 * 100).toFixed(2)) },
    database: {
      bookmakers, snapshots, selections, latest, cursors,
      baseline: { bookmakers: 0, snapshots: 0, selections: 0, latest: 0, cursors: 0 },
      growth: { bookmakers, snapshots, selections, latest, cursors },
      committedObservations,
      snapshotsPerCommittedFixture: committedObservations ? Number((snapshots / committedObservations).toFixed(2)) : null,
      selectionsPerCommittedFixture: committedObservations ? Number((selections / committedObservations).toFixed(2)) : null,
    },
    sourceUpdatedAt: { known: sourceKnown, total: latestRows.length, coveragePercent: latestRows.length ? Number((sourceKnown / latestRows.length * 100).toFixed(2)) : null, current, stale, unknown },
    bookmakerCoverage: Object.fromEntries(["Bet365", "Pinnacle", "SBO", "Betfair"].map((name) => [name, { fixtures: fixtureByBookmaker.get(name)?.size ?? 0, coveragePercent: uniqueFixtures.size ? Number(((fixtureByBookmaker.get(name)?.size ?? 0) / uniqueFixtures.size * 100).toFixed(2)) : 0 }])),
    marketCoverage: Object.fromEntries(["MATCH_WINNER", "ASIAN_HANDICAP", "OVER_UNDER"].map((name) => [name, { fixtures: fixtureByMarket.get(name)?.size ?? 0, coveragePercent: uniqueFixtures.size ? Number(((fixtureByMarket.get(name)?.size ?? 0) / uniqueFixtures.size * 100).toFixed(2)) : 0 }])),
    dedupe: {
      newSnapshots: executeLogs.reduce((sum, item) => sum + item.recordCount, 0),
      unchangedObservations: nodeLogs.reduce((sum, item) => sum + Math.max(0, Number(item.updatedLatest ?? 0) - Number(item.createdSnapshots ?? 0)), 0),
      multiSnapshotIdentityCount: historyGroups.filter((item) => item._count._all > 1).length,
      historySamples,
    },
    hiddenScheduler: {
      observationLogs: observationHiddenLogs,
      observationStatus: observationHiddenLogs.length ? "HIDDEN_SCHEDULER_ACTIVITY" : "PASS",
      historicalBeforeObservation: hiddenLogs.filter((item) => item.createdAt < observationStart),
    },
    manualReview,
  }, null, 2));
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
