import { PrismaClient } from "@prisma/client";
import { config as loadEnv } from "dotenv";
import { resolve } from "node:path";
import { getJingCaiDayRange } from "../src/common/time/jingcai-day";

loadEnv({ path: resolve(__dirname, "../.env"), quiet: true });
const prisma = new PrismaClient();
const unique = <T>(values: T[]) => [...new Set(values)];
const tier = (snapshot: any) => {
  const grade = snapshot?.scoreSnapshot?.decision?.grade;
  return grade === "A" ? "FORMAL" : grade === "B" ? "OBSERVATION" : grade === "C" ? "DAILY_CANDIDATE" : "NONE";
};

async function main() {
  const businessDate = process.argv.find((value) => /^\d{4}-\d{2}-\d{2}$/.test(value)) ?? getJingCaiDayRange().jingCaiDate;
  const entries = await prisma.officialMarketEntry.findMany({ where: { businessDate }, include: { match: { include: { homeTeam: { include: { providerSources: true } }, awayTeam: { include: { providerSources: true } } } } } });
  const matches = [...new Map(entries.flatMap((row) => row.match ? [[row.match.id, row.match] as const] : [])).values()];
  const canonicalTeams = [...new Map(matches.flatMap((row) => [[row.homeTeam.id, row.homeTeam] as const, [row.awayTeam.id, row.awayTeam] as const])).values()];
  const raw = await prisma.historicalFixtureRaw.findMany();
  const historicalTeamIds = unique(raw.flatMap((row) => [row.homeTeamId, row.awayTeamId]));
  const historicalSources = await prisma.teamDataSource.findMany({ where: { teamId: { in: historicalTeamIds }, providerName: "API_FOOTBALL", verified: true }, include: { team: true } });
  const canonicalSources = canonicalTeams.flatMap((team) => team.providerSources.filter((row) => row.providerName === "API_FOOTBALL" && row.verified).map((row) => ({ teamId: team.id, name: team.name, providerId: row.externalId })));
  const canonicalProviderIds = unique(canonicalSources.map((row) => row.providerId));
  const historicalProviderIds = unique(historicalSources.map((row) => row.externalId));
  const intersection = canonicalProviderIds.filter((id) => historicalProviderIds.includes(id));
  const v3 = await prisma.matchAnalysisDetailSnapshot.findMany({ where: { businessDate, analysisVersion: "analysis-v3" }, orderBy: { createdAt: "desc" } });
  const latestV3 = new Map<number, typeof v3[number]>(); for (const row of v3) if (!latestV3.has(row.aggregatedMatchId)) latestV3.set(row.aggregatedMatchId, row);
  const combos = await prisma.comboPlan.findMany({ where: { businessDate, status: { in: ["PUBLISHED", "EXPIRED"] } }, include: { legs: true }, orderBy: { id: "asc" } });
  const comboAudit = combos.map((combo) => {
    const legs = combo.legs.map((leg) => ({ matchId: leg.matchId, tier: tier(latestV3.get(leg.matchId)) }));
    const expected = legs.some((leg) => leg.tier === "NONE") ? "INVALID" : legs.some((leg) => leg.tier === "DAILY_CANDIDATE") ? "RESEARCH" : legs.some((leg) => leg.tier === "OBSERVATION") ? "OBSERVATION" : "FORMAL";
    return { comboId: combo.id.toString(), currentComboTier: combo.qualification, expectedComboTier: expected, legs };
  });
  const challenge = await prisma.challengeDailyPlan.findMany({ where: { businessDate }, select: { id: true, status: true, planLevel: true, comboPlanId: true, snapshotJson: true } });
  const assets = await prisma.officialTeamAsset.findMany({ where: { businessDate } });
  const levels = await prisma.matchAnalysisDetailSnapshot.findMany({ where: { businessDate, analysisVersion: "analysis-v2" }, orderBy: { createdAt: "desc" } });
  const latestLevels = new Map<number, string>(); for (const row of levels) if (!latestLevels.has(row.aggregatedMatchId)) latestLevels.set(row.aggregatedMatchId, row.analysisDataLevel);
  console.log(JSON.stringify({
    businessDate,
    current: { visibleMatches: unique(entries.map((row) => row.aggregateId?.toString() ?? String(row.id))).length, canonicalMatches: matches.length, uniqueCanonicalTeams: canonicalTeams.length, canonicalTeamsWithProviderId: canonicalSources.length, canonicalTeamsWithoutProviderId: canonicalTeams.length - canonicalSources.length },
    historical: { historicalRawFixtures: raw.length, uniqueHistoricalTeamIds: historicalTeamIds.length, historicalTeamsWithProviderIdentity: historicalSources.length },
    namespace: { canonicalProviderTeamIds: canonicalProviderIds, historicalProviderTeamIds: historicalProviderIds, intersectionCount: intersection.length, intersection, leftOnlyCount: canonicalProviderIds.filter((id) => !historicalProviderIds.includes(id)).length, rightOnlyCount: historicalProviderIds.filter((id) => !canonicalProviderIds.includes(id)).length },
    canonicalTeams: canonicalTeams.map((team) => ({ canonicalTeamId: team.id, displayName: team.name, providerIds: team.providerSources.filter((row) => row.providerName === "API_FOOTBALL" && row.verified).map((row) => row.externalId) })),
    historicalTeams: historicalSources.map((row) => ({ historicalTeamId: row.teamId, displayName: row.team.name, providerTeamId: row.externalId })),
    comboAudit,
    challenge: challenge.map((row) => ({ ...row, id: row.id.toString(), comboPlanId: row.comboPlanId?.toString() ?? null })),
    analysisLevels: Object.fromEntries(["BASIC", "PARTIAL", "FULL"].map((level) => [level, [...latestLevels.values()].filter((value) => value === level).length])),
    logos: { slots: entries.length * 2, real: assets.filter((row) => row.status === "REAL" && row.logoUrl).length, pending: assets.filter((row) => row.status !== "REAL").length },
  }, (_, value) => typeof value === "bigint" ? value.toString() : value, 2));
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
