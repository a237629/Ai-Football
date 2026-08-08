import "dotenv/config";
import { DataFreshness, PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const businessDate = process.argv[2] ?? "2026-08-08";

async function main() {
  const entry = await prisma.officialMarketEntry.findFirst({ where: { businessDate, matchId: { not: null } }, select: { matchId: true }, orderBy: { id: "desc" } });
  if (!entry?.matchId) throw new Error("No matched official entry available");
  const original = await prisma.match.findUniqueOrThrow({ where: { id: entry.matchId }, select: { status: true, statusDetail: true, minute: true, lastLiveSyncAt: true, dataFreshness: true } });
  try {
    await prisma.match.update({ where: { id: entry.matchId }, data: { status: "LIVE", statusDetail: "2H", minute: 37, lastLiveSyncAt: new Date(Date.now() - 20 * 60_000), dataFreshness: DataFreshness.STALE } });
    const response = await fetch(`http://localhost:3001/matches/today?date=${businessDate}`).then((result) => result.json()) as { data: Array<{ matchId: number; status: string; statusDisplay: string; minute: number | null; dataFreshness: string }> };
    const dto = response.data.find((item) => item.matchId === entry.matchId);
    const passed = dto?.status === "LIVE" && dto.statusDisplay === "DATA_DELAYED" && dto.minute == null && dto.dataFreshness === "STALE";
    console.log(JSON.stringify({ matchId: entry.matchId, constructed: { status: "LIVE", minute: 37, lastLiveSyncAt: "20 minutes ago" }, dto, passed }, null, 2));
    if (!passed) throw new Error("Stale LIVE protection failed");
  } finally { await prisma.match.update({ where: { id: entry.matchId }, data: original }); }
}

main().finally(() => prisma.$disconnect());
