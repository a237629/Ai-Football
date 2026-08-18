require("dotenv").config({ path: "backend/.env" });
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();
const API = "http://localhost:3001";
const number = (value) => value == null ? null : Number(value);
const iso = (value) => value == null ? null : new Date(value).toISOString();
const oddsMap = (items) => Object.fromEntries(items.map((item) => [item.selectionKey, number(item.odds)]));
const canonical = (value) => Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)));
const sameObject = (left, right) => JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));
const roundedChange = (latest, first) => Object.fromEntries(Object.keys(latest).map((key) => [key, latest[key] == null || first[key] == null ? null : Number((latest[key] - first[key]).toFixed(3))]));

async function main() {
  const histories = await prisma.oddsSnapshotV2.findMany({
    where: { matchId: 2914, sourceType: "BOOKMAKER", phase: "PRE_MATCH" },
    include: { selections: true, bookmaker: true },
    orderBy: { capturedAt: "asc" },
  });
  const byIdentity = new Map();
  for (const snapshot of histories) {
    const current = byIdentity.get(snapshot.identityHash) ?? [];
    current.push(snapshot);
    byIdentity.set(snapshot.identityHash, current);
  }
  const wanted = [
    ["MATCH_WINNER", "Bet365", "NO_LINE"],
    ["MATCH_WINNER", "Pinnacle", "NO_LINE"],
    ["ASIAN_HANDICAP", "Bet365", null],
    ["OVER_UNDER", "Bet365", "2.5"],
    ["OVER_UNDER", "Betfair", "1.5"],
  ];
  const selected = wanted.map(([marketKey, bookmaker, lineKey]) => [...byIdentity.values()].find((rows) => {
    const first = rows[0];
    return rows.length >= 2 && first.marketKey === marketKey && first.bookmaker?.name === bookmaker && (lineKey == null || first.lineKey === lineKey);
  })).filter(Boolean);
  if (selected.length !== 5) throw new Error(`Expected 5 validation identities, found ${selected.length}`);

  const identities = selected.map((rows) => rows[0].identityHash);
  const latestPointers = await prisma.oddsLatestV2.findMany({
    where: { identityHash: { in: identities } },
    include: { snapshot: { include: { selections: true, bookmaker: true } } },
  });
  const pointerByIdentity = new Map(latestPointers.map((item) => [item.identityHash, item]));
  const monitor = await fetch(`${API}/odds-v2/monitor/match/2914`).then((response) => response.json());
  const apiLines = Object.values(monitor.markets).flatMap((market) => market?.bookmakers ?? []).flatMap((bookmaker) => bookmaker.lines);

  const valueChecks = selected.map((rows) => {
    const first = rows[0];
    const pointer = pointerByIdentity.get(first.identityHash);
    const latest = pointer.snapshot;
    const api = apiLines.find((line) => line.identityHash === first.identityHash);
    const dbFirst = oddsMap(first.selections);
    const dbLatest = oddsMap(latest.selections);
    const expectedChange = roundedChange(dbLatest, dbFirst);
    const assertions = {
      bookmakerId: api.bookmaker.id === String(latest.bookmakerId),
      bookmakerName: api.bookmaker.name === latest.bookmaker.name,
      marketKey: api.marketKey === latest.marketKey,
      lineKey: api.lineKey === latest.lineKey,
      firstSelections: sameObject(oddsMap(api.firstSelections), dbFirst),
      latestSelections: sameObject(oddsMap(api.selections), dbLatest),
      change: sameObject(api.change, expectedChange),
      sourceUpdatedAt: api.sourceUpdatedAt === iso(latest.sourceUpdatedAt),
      latestPointer: api.snapshotId === String(pointer.snapshotId),
    };
    return {
      identityHash: first.identityHash,
      marketKey: first.marketKey,
      lineKey: first.lineKey,
      bookmaker: first.bookmaker.name,
      first: dbFirst,
      latest: dbLatest,
      change: expectedChange,
      direction: Object.fromEntries(Object.entries(expectedChange).map(([key, value]) => [key, value > 0 ? "UP" : value < 0 ? "DOWN" : "STABLE"])),
      assertions,
      pass: Object.values(assertions).every(Boolean),
    };
  });

  const sportteryDb = await prisma.oddsSnapshotV2.findMany({
    where: { matchId: 877, sourceType: "SPORTTERY" },
    include: { selections: true, latest: true },
  });
  const sportteryApi = await fetch(`${API}/matches/877/sporttery-odds`).then((response) => response.json());
  const sportteryChecks = ["SPORTTERY_HAD", "SPORTTERY_HHAD"].map((marketKey) => {
    const db = sportteryDb.find((snapshot) => snapshot.marketKey === marketKey && snapshot.latest);
    const api = sportteryApi.snapshots.find((snapshot) => snapshot.marketKey === marketKey);
    const expected = oddsMap(db.selections);
    const actual = oddsMap(api.selections);
    return { marketKey, lineKey: db.lineKey, database: expected, api: actual, pass: sameObject(expected, actual) && api.snapshotId === String(db.id) };
  });

  const officialEntries = await prisma.officialMarketEntry.findMany({
    where: { businessDate: "2026-08-10", matchId: { not: null } },
    orderBy: { id: "asc" },
    take: 5,
  });
  const detailChecks = [];
  for (const entry of officialEntries) {
    const detail = await fetch(`${API}/matches/${entry.matchId}`).then((response) => response.json());
    detailChecks.push({
      matchId: entry.matchId,
      officialEntryId: entry.id,
      league: detail.leagueNameZh === entry.leagueName,
      home: detail.homeTeamNameZh === entry.homeTeamName,
      away: detail.awayTeamNameZh === entry.awayTeamName,
      kickoff: detail.kickoff === entry.kickoffTime.toISOString(),
      pass: detail.leagueNameZh === entry.leagueName && detail.homeTeamNameZh === entry.homeTeamName && detail.awayTeamNameZh === entry.awayTeamName && detail.kickoff === entry.kickoffTime.toISOString(),
    });
  }

  const [teamTotal, teamRanked, finishedMatches, newsTotal, newsByType] = await Promise.all([
    prisma.team.count(),
    prisma.team.count({ where: { ranking: { not: null } } }),
    prisma.match.count({ where: { status: "FINISHED" } }),
    prisma.matchNews.count(),
    prisma.matchNews.groupBy({ by: ["type"], _count: { _all: true } }),
  ]);
  const result = {
    externalApiRequests: 0,
    bookmakerValueChecks: valueChecks,
    bookmakerChecksPass: valueChecks.every((item) => item.pass),
    sportteryChecks,
    sportteryChecksPass: sportteryChecks.every((item) => item.pass),
    officialDetailChecks: detailChecks,
    officialDetailChecksPass: detailChecks.every((item) => item.pass),
    teamIntelligenceAudit: {
      teamTotal,
      teamRanked,
      finishedMatches,
      matchNewsTotal: newsTotal,
      matchNewsByType: newsByType.map((item) => ({ type: item.type, count: item._count._all })),
      schemaSupport: {
        standings: "PARTIAL_TEAM_RANKING_ONLY",
        recentForm: "DERIVED_FROM_FINISHED_MATCH",
        headToHead: "DERIVED_FROM_FINISHED_MATCH",
        injuries: "MATCH_NEWS_INJURY",
        suspensions: "NO_DEDICATED_MODEL",
        lineups: "MATCH_NEWS_LINEUP",
        expectedLineups: "NO_DEDICATED_MODEL",
        teamNews: "MATCH_NEWS_NEWS",
      },
    },
  };
  console.log(JSON.stringify(result, null, 2));
  if (!result.bookmakerChecksPass || !result.sportteryChecksPass || !result.officialDetailChecksPass) process.exitCode = 1;
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
