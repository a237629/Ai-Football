import "dotenv/config";
import { OddsV2Phase, OddsV2SourceType, type Prisma } from "@prisma/client";
import { PrismaService } from "../src/prisma/prisma.service";
import { SportteryOddsAdapter, type SportteryOddsMatch } from "../src/modules/odds-v2/adapters/sporttery-odds.adapter";
import { SportteryOddsQueryService } from "../src/modules/odds-v2/sporttery-odds-query.service";
import { SportteryOddsWriterService } from "../src/modules/odds-v2/sporttery-odds-writer.service";

const prisma = new PrismaService();
const businessDate = process.argv[2] ?? "2026-08-08";
const ROLLBACK = "EXPECTED_TEST_ROLLBACK";

async function main() {
  await prisma.$connect();
  const legacyBefore = await legacyCounts();
  const writer = new SportteryOddsWriterService(prisma, new SportteryOddsAdapter());
  const query = new SportteryOddsQueryService(prisma);
  const firstSync = await writer.sync(businessDate);
  const secondSync = await writer.sync(businessDate);

  const counts = {
    bookmakers: await prisma.bookmakerV2.count(),
    marketDefinitions: await prisma.oddsMarketDefinitionV2.count(),
    snapshots: await prisma.oddsSnapshotV2.count({ where: { sourceType: OddsV2SourceType.SPORTTERY } }),
    selections: await prisma.oddsSelectionV2.count({ where: { snapshot: { sourceType: OddsV2SourceType.SPORTTERY } } }),
    latest: await prisma.oddsLatestV2.count({ where: { snapshot: { sourceType: OddsV2SourceType.SPORTTERY } } }),
    cursors: await prisma.oddsSyncCursorV2.count({ where: { provider: "SPORTTERY" } }),
  };

  const source = await prisma.officialMarketSnapshot.findFirst({ where: { marketType: "JINGCAI", businessDate }, orderBy: { fetchedAt: "desc" } });
  if (!source) throw new Error("source snapshot missing after sync");
  const payload = JSON.parse(source.rawPayload) as { value?: { matchInfoList?: Array<{ subMatchList?: SportteryOddsMatch[] }> } };
  const rawMatches = (payload.value?.matchInfoList ?? []).flatMap((group) => group.subMatchList ?? []);
  const rawByCode = new Map(rawMatches.map((match) => [String(match.matchNumStr ?? ""), match]));
  const latestRows = await prisma.oddsLatestV2.findMany({
    where: { snapshot: { sourceType: OddsV2SourceType.SPORTTERY } },
    include: { snapshot: { include: { selections: { orderBy: { selectionKey: "asc" } }, officialMarketEntry: true } } },
    orderBy: { snapshot: { officialMarketEntryId: "asc" } },
  });
  const sampleRows = [];
  const sampledEntries = new Set<number>();
  for (const row of latestRows) {
    const entryId = row.snapshot.officialMarketEntryId;
    if (entryId === null || sampledEntries.has(entryId)) continue;
    sampleRows.push(row);
    sampledEntries.add(entryId);
    if (sampleRows.length === 5) break;
  }
  const samples = sampleRows.map((latest) => {
    const snapshot = latest.snapshot;
    const entry = snapshot.officialMarketEntry!;
    const raw = rawByCode.get(entry.officialCode);
    const poolCode = snapshot.marketKey.replace("SPORTTERY_", "");
    const rawOdds = raw?.oddsList?.find((item) => item.poolCode === poolCode);
    const actual = Object.fromEntries(snapshot.selections.map((selection) => [selection.selectionKey, Number(selection.odds)]));
    const expected = { HOME: Number(rawOdds?.h), DRAW: Number(rawOdds?.d), AWAY: Number(rawOdds?.a) };
    const expectedLine = poolCode === "HHAD" ? String(Number(rawOdds?.goalLine)) : "NO_LINE";
    return {
      officialCode: entry.officialCode,
      match: `${entry.homeTeamName} vs ${entry.awayTeamName}`,
      market: snapshot.marketKey,
      line: snapshot.lineKey,
      HOME: actual.HOME,
      DRAW: actual.DRAW,
      AWAY: actual.AWAY,
      capturedAt: snapshot.capturedAt.toISOString(),
      sourceUpdatedAt: snapshot.sourceUpdatedAt?.toISOString() ?? null,
      snapshotId: snapshot.id.toString(),
      latestSnapshotId: latest.snapshotId.toString(),
      rawExpected: expected,
      rawExpectedLine: expectedLine,
      consistent: actual.HOME === expected.HOME && actual.DRAW === expected.DRAW && actual.AWAY === expected.AWAY && snapshot.lineKey === expectedLine && latest.snapshotId === snapshot.id,
    };
  });

  const firstHad = latestRows.find((row) => row.snapshot.marketKey === "SPORTTERY_HAD");
  if (!firstHad?.snapshot.matchId) throw new Error("no matched HAD row available for query verification");
  const latestStarted = performance.now();
  const latestResponse = await query.latest(firstHad.snapshot.matchId);
  const latestDurationMs = performance.now() - latestStarted;
  const historyResponse = await query.history(firstHad.snapshot.matchId, { marketKey: "SPORTTERY_HAD", lineKey: "NO_LINE", page: "1", pageSize: "20" });
  const constraints = await constraintTests();
  const legacyAfter = await legacyCounts();
  const sourceUpdatedKnown = latestRows.filter((row) => row.snapshot.sourceUpdatedAt !== null).length;

  console.log(JSON.stringify({
    businessDate,
    firstSync,
    secondSync,
    counts,
    samples,
    sampleConsistency: `${samples.filter((sample) => sample.consistent).length}/${samples.length}`,
    sourceUpdatedAt: { known: sourceUpdatedKnown, null: latestRows.length - sourceUpdatedKnown },
    latestQuery: { durationMs: Number(latestDurationMs.toFixed(3)), status: latestResponse.status, snapshotCount: latestResponse.snapshots.length, primaryIndexes: ["OddsLatestV2_identityHash_key", "OddsLatestV2_snapshotId_key", "OddsSnapshotV2_matchId_sourceType_phase_marketKey_capturedAt_idx"] },
    historyQuery: { status: historyResponse.status, total: historyResponse.total, returned: historyResponse.snapshots.length },
    constraints,
    legacyIsolation: { before: legacyBefore, after: legacyAfter, unchanged: JSON.stringify(legacyBefore) === JSON.stringify(legacyAfter) },
  }, null, 2));
}

async function constraintTests() {
  const entry = await prisma.officialMarketEntry.findFirst({ where: { marketType: "JINGCAI" } });
  const match = await prisma.match.findFirst();
  if (!entry || !match) throw new Error("constraint fixtures unavailable");
  const base = {
    matchId: match.id,
    officialMarketEntryId: entry.id,
    fixtureId: "CONSTRAINT_TEST",
    provider: "CONSTRAINT_TEST",
    phase: OddsV2Phase.PRE_MATCH,
    marketKey: "CONSTRAINT_TEST",
    providerMarketId: "TEST",
    providerMarketName: "Constraint Test",
    lineKey: "NO_LINE",
    identityHash: "a".repeat(64),
    capturedAt: new Date("2099-01-01T00:00:00Z"),
    freshnessThresholdSecs: 60,
    payloadHash: "b".repeat(64),
  };
  const sportteryWithBookmaker = await rejected("SPORTTERY_WITH_BOOKMAKER", async (tx) => {
    const bookmaker = await tx.bookmakerV2.create({ data: { provider: "CONSTRAINT_TEST", externalBookmakerId: "SPORTTERY", name: "Constraint Test", normalizedName: "CONSTRAINT_TEST" } });
    await tx.oddsSnapshotV2.create({ data: { ...base, sourceType: OddsV2SourceType.SPORTTERY, bookmakerId: bookmaker.id } });
  });
  const bookmakerWithoutBookmaker = await rejected("BOOKMAKER_WITHOUT_BOOKMAKER", (tx) => tx.oddsSnapshotV2.create({ data: { ...base, sourceType: OddsV2SourceType.BOOKMAKER, officialMarketEntryId: null, bookmakerId: null, identityHash: "c".repeat(64) } }));
  const liveWithBookmaker = await rejected("LIVE_AGGREGATED_WITH_BOOKMAKER", async (tx) => {
    const bookmaker = await tx.bookmakerV2.create({ data: { provider: "CONSTRAINT_TEST", externalBookmakerId: "LIVE", name: "Constraint Test", normalizedName: "CONSTRAINT_TEST" } });
    await tx.oddsSnapshotV2.create({ data: { ...base, sourceType: OddsV2SourceType.LIVE_AGGREGATED, phase: OddsV2Phase.LIVE, officialMarketEntryId: null, bookmakerId: bookmaker.id, identityHash: "d".repeat(64) } });
  });
  const sportteryWithoutEntry = await rejected("SPORTTERY_WITHOUT_OFFICIAL_ENTRY", (tx) => tx.oddsSnapshotV2.create({ data: { ...base, sourceType: OddsV2SourceType.SPORTTERY, officialMarketEntryId: null, bookmakerId: null, identityHash: "e".repeat(64) } }));
  let normalSporttery = false;
  try {
    await prisma.$transaction(async (tx) => {
      await tx.oddsSnapshotV2.create({ data: { ...base, sourceType: OddsV2SourceType.SPORTTERY, bookmakerId: null, identityHash: "f".repeat(64) } });
      throw new Error(ROLLBACK);
    });
  } catch (error) { normalSporttery = error instanceof Error && error.message === ROLLBACK; }
  return { sportteryWithBookmaker, bookmakerWithoutBookmaker, liveWithBookmaker, sportteryWithoutEntry, normalSportteryAccepted: normalSporttery };
}

async function rejected(name: string, operation: (tx: Prisma.TransactionClient) => Promise<unknown>) {
  try {
    await prisma.$transaction(operation);
    return { name, rejected: false, constraint: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { name, rejected: true, constraint: message.match(/OddsSnapshotV2_[A-Za-z0-9_]+_check/)?.[0] ?? "DATABASE_CHECK" };
  }
}

async function legacyCounts() {
  return { odds: await prisma.odds.count(), handicaps: await prisma.handicap.count(), oddsHistory: await prisma.oddsHistory.count() };
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.stack : error);
  process.exitCode = 1;
}).finally(async () => prisma.$disconnect());
