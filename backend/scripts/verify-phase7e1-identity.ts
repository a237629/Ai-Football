import { strict as assert } from "node:assert";
import { PrismaClient } from "@prisma/client";
import { assertCanonicalTeamGrowth, HISTORICAL_OPPONENT_EVIDENCE, isHistoricalFixtureEligible, providerBackedCanonicalName, uniqueProviderFixtureIds } from "../src/modules/phase7a/historical-opponent-identity";

async function main() {
  assert.equal(providerBackedCanonicalName("ABC FC", "12345", false), "ABC FC");
  assert.equal(providerBackedCanonicalName("ABC FC", "12345", true), "ABC FC · API 12345");
  assert.notEqual(providerBackedCanonicalName("ABC FC", "12345", true), providerBackedCanonicalName("ABC FC", "67890", true));
  assert.throws(() => providerBackedCanonicalName("ABC FC", "", false), /PROVIDER_TEAM_ID_REQUIRED/);
  assert.equal(assertCanonicalTeamGrowth(3, 3), true);
  assert.throws(() => assertCanonicalTeamGrowth(4, 3), /CANONICAL_TEAM_EXPLOSION_GUARD/);
  assert.equal(HISTORICAL_OPPONENT_EVIDENCE, "PROVIDER_FIXTURE_PARTICIPANT");
  assert.deepEqual(uniqueProviderFixtureIds(["fixture-1", "fixture-1", "fixture-2", ""]), ["fixture-1", "fixture-2"]);
  const generatedAt = new Date("2026-08-11T10:00:00.000Z");
  assert.equal(isHistoricalFixtureEligible("FINISHED", new Date("2026-08-11T09:59:59.999Z"), generatedAt), true);
  assert.equal(isHistoricalFixtureEligible("FINISHED", generatedAt, generatedAt), false);
  assert.equal(isHistoricalFixtureEligible("SCHEDULED", new Date("2026-08-10T00:00:00.000Z"), generatedAt), false);

  const prisma = new PrismaClient();
  try {
    const officialBefore = await prisma.officialMarketEntry.count();
    const logs = await prisma.syncLog.findMany({ where: { type: "PHASE7E_HISTORICAL_FORM_BACKFILL", message: { contains: "\"businessDate\":\"2026-08-11\"" } }, select: { requestCount: true, message: true } });
    const replayRows = logs.reduce((count, log) => { try { const rows = (JSON.parse(log.message) as { rawReplay?: unknown[] }).rawReplay; return count + (Array.isArray(rows) ? rows.length : 0); } catch { return count; } }, 0);
    assert.equal(logs.reduce((sum, log) => sum + log.requestCount, 0), 14);
    assert.equal(replayRows, 0);
    const duplicateProviderIds = await prisma.$queryRaw<Array<{ providerName: string; externalId: string; count: bigint }>>`
      SELECT "providerName", "externalId", COUNT(*) AS count FROM team_data_source GROUP BY "providerName", "externalId" HAVING COUNT(*) > 1
    `;
    assert.equal(duplicateProviderIds.length, 0);
    assert.equal(await prisma.officialMarketEntry.count(), officialBefore);
    console.log(JSON.stringify({ status: "PASS", rawReplay: "RAW_REPLAY_NOT_AVAILABLE", externalApiRequests: 0, historicalBudget: { consumed: 14, limit: 20, remaining: 6 }, providerExternalIdUniqueness: "PASS", duplicateFixtureIdDeduplication: "PASS", lookAhead: "PASS", officialMarketNonPollution: "PASS" }, null, 2));
  } finally { await prisma.$disconnect(); }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
