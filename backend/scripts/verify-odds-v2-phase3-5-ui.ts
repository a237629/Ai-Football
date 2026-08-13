import { OddsV2SourceType } from "@prisma/client";
import { PrismaService } from "../src/prisma/prisma.service";
import { SportteryOddsQueryService } from "../src/modules/odds-v2/sporttery-odds-query.service";

const value = (input: unknown) => input == null ? null : Number(input);

async function main() {
  const prisma = new PrismaService();
  await prisma.$connect();
  try {
    const query = new SportteryOddsQueryService(prisma);
    const candidates = await prisma.oddsSnapshotV2.findMany({
      where: { sourceType: OddsV2SourceType.SPORTTERY, matchId: { not: null } },
      distinct: ["matchId"], select: { matchId: true }, orderBy: { matchId: "asc" }, take: 5,
    });
    const comparisons = [];
    for (const candidate of candidates) {
      const matchId = candidate.matchId!;
      const dto = await query.latest(matchId);
      const database = await prisma.oddsLatestV2.findMany({
        where: { snapshot: { matchId, sourceType: OddsV2SourceType.SPORTTERY } },
        include: { snapshot: { include: { selections: { orderBy: { selectionKey: "asc" } }, officialMarketEntry: { select: { officialCode: true } } } } },
        orderBy: { identityHash: "asc" },
      });
      const dtoSnapshots = "snapshots" in dto ? dto.snapshots : [];
      const normalizedDb = database.map((row) => ({
        snapshotId: row.snapshot.id.toString(), officialCode: row.snapshot.officialMarketEntry?.officialCode,
        marketKey: row.snapshot.marketKey, lineKey: row.snapshot.lineKey,
        selections: row.snapshot.selections.map((item) => ({ selectionKey: item.selectionKey, odds: value(item.odds), handicap: item.handicap })),
      }));
      const normalizedDto = dtoSnapshots.map((row: any) => ({
        snapshotId: row.snapshotId, officialCode: row.officialCode, marketKey: row.marketKey, lineKey: row.lineKey,
        selections: row.selections.map((item: any) => ({ selectionKey: item.selectionKey, odds: item.odds, handicap: item.handicap })),
      }));
      comparisons.push({ matchId, status: JSON.stringify(normalizedDb) === JSON.stringify(normalizedDto) ? "PASS" : "FAIL", database: normalizedDb, dto: normalizedDto });
    }
    const [sportterySnapshots, sportteryLatest, bookmakerCount, bookmakerSnapshots, bookmakerSelections, bookmakerLatest] = await Promise.all([
      prisma.oddsSnapshotV2.count({ where: { sourceType: OddsV2SourceType.SPORTTERY } }),
      prisma.oddsLatestV2.count({ where: { snapshot: { sourceType: OddsV2SourceType.SPORTTERY } } }),
      prisma.bookmakerV2.count({ where: { provider: "API_FOOTBALL" } }),
      prisma.oddsSnapshotV2.count({ where: { sourceType: OddsV2SourceType.BOOKMAKER } }),
      prisma.oddsSelectionV2.count({ where: { snapshot: { sourceType: OddsV2SourceType.BOOKMAKER } } }),
      prisma.oddsLatestV2.count({ where: { snapshot: { sourceType: OddsV2SourceType.BOOKMAKER } } }),
    ]);
    console.log(JSON.stringify({
      externalApiRequests: 0,
      schedulerLoaded: false,
      sporttery: { sportterySnapshots, sportteryLatest, comparedMatches: comparisons.length, passed: comparisons.filter((item) => item.status === "PASS").length, comparisons },
      bookmaker: { bookmakerCount, bookmakerSnapshots, bookmakerSelections, bookmakerLatest },
    }, null, 2));
  } finally { await prisma.$disconnect(); }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
