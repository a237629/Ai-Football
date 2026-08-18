import 'reflect-metadata';
import { PrismaService } from '../src/prisma/prisma.service';

async function main() {
  const prisma = new PrismaService();
  await prisma.$connect();
  try {
    const groups = await prisma.officialMarketEntry.groupBy({
      by: ['businessDate'],
      _count: { _all: true },
      _min: { kickoffTime: true },
      _max: { kickoffTime: true },
      orderBy: { businessDate: 'desc' },
    });
    const scheduled = await prisma.officialMarketEntry.findMany({
      where: {
        matchStatus: 'MATCHED',
        match: { status: 'SCHEDULED', matchTimeUTC: { gt: new Date() } },
      },
      select: {
        businessDate: true,
        matchedFixtureId: true,
        matchId: true,
        kickoffTime: true,
        match: { select: { status: true, matchTimeUTC: true } },
      },
      orderBy: { kickoffTime: 'asc' },
      take: 20,
    });
    console.log(JSON.stringify({ now: new Date().toISOString(), groups, futureScheduledMatched: scheduled }, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
