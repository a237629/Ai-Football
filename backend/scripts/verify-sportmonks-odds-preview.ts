import "dotenv/config";
import { PrismaService } from "../src/prisma/prisma.service";
import { SportmonksOddsAdapter } from "../src/modules/odds-v2/providers/sportmonks/sportmonks-odds.adapter";
import { SportmonksOddsClient } from "../src/modules/odds-v2/providers/sportmonks/sportmonks-odds.client";
import { SportmonksOddsPreviewService } from "../src/modules/odds-v2/providers/sportmonks/sportmonks-odds-preview.service";

async function main() {
  const businessDate = process.argv[2] ?? "2026-08-08";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(businessDate)) throw new Error("businessDate must be YYYY-MM-DD");
  const prisma = new PrismaService();
  try {
    await prisma.$connect();
    const service = new SportmonksOddsPreviewService(prisma, new SportmonksOddsClient(), new SportmonksOddsAdapter());
    const result = await service.audit(businessDate);
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
  process.exitCode = 1;
});
