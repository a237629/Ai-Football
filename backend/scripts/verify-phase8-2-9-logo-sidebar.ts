import { PrismaClient } from "@prisma/client";
import { TeamAssetResolver } from "../src/modules/team-identity/team-asset-resolver.service";
import { OfficialTeamIdentityResolver } from "../src/modules/team-identity/official-team-identity-resolver.service";

async function main() {
  const prisma = new PrismaClient();
  try {
    const latest = await prisma.officialMarketEntry.findFirst({ orderBy: { businessDate: "desc" }, select: { businessDate: true } });
    if (!latest) throw new Error("NO_OFFICIAL_MARKETS");
    const result = await new TeamAssetResolver(prisma as never, new OfficialTeamIdentityResolver(prisma as never)).resolveBusinessDate(latest.businessDate);
    const pass = result.realLogoCoverageRate >= .9 && result.visualCoverageRate === 1;
    console.log(JSON.stringify({ status: pass ? "PASS" : "FAIL", ...result }, null, 2));
    if (!pass) process.exitCode = 1;
  } finally { await prisma.$disconnect(); }
}
void main();
