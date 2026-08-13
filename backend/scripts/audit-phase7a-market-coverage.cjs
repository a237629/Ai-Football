const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

async function main() {
  const businessDate = process.argv[2] || "2026-08-11";
  const entries = await prisma.officialMarketEntry.findMany({
    where: { businessDate, matchId: { not: null } },
    select: { id: true, matchId: true },
  });
  const entryIds = entries.map((entry) => entry.id);
  const officialMatchIds = [...new Set(entries.map((entry) => entry.matchId).filter(Boolean))];
  const latest = await prisma.oddsLatestV2.findMany({
    where: { snapshot: { OR: [{ officialMarketEntryId: { in: entryIds } }, { matchId: { in: officialMatchIds } }] } },
    include: { snapshot: { include: { bookmaker: true } } },
  });
  const markets = ["SPORTTERY_HAD", "SPORTTERY_HHAD", "SPORTTERY_CRS", "SPORTTERY_TTG", "SPORTTERY_HAFU"];
  const sporttery = Object.fromEntries(markets.map((marketKey) => {
    const rows = latest.filter((row) => row.snapshot.sourceType === "SPORTTERY" && row.snapshot.marketKey === marketKey);
    return [marketKey, { latestRows: rows.length, matchesWithLatest: new Set(rows.map((row) => row.snapshot.matchId).filter(Boolean)).size, officialEntriesWithLatest: new Set(rows.map((row) => row.snapshot.officialMarketEntryId).filter(Boolean)).size }];
  }));
  const bookmaker = Object.fromEntries(["MATCH_WINNER", "ASIAN_HANDICAP", "OVER_UNDER"].map((marketKey) => {
    const rows = latest.filter((row) => row.snapshot.sourceType === "BOOKMAKER" && row.snapshot.marketKey === marketKey);
    return [marketKey, { latestRows: rows.length, matchesWithLatest: new Set(rows.map((row) => row.snapshot.matchId).filter(Boolean)).size, bookmakers: [...new Set(rows.map((row) => row.snapshot.bookmaker?.name).filter(Boolean))].sort() }];
  }));
  console.log(JSON.stringify({ businessDate, matchedOfficialEntries: entries.length, officialUniqueMatches: officialMatchIds.length, sporttery, bookmaker, externalApiRequests: 0 }, null, 2));
}

main().finally(() => prisma.$disconnect());
