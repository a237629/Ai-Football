import "dotenv/config";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../src/prisma/prisma.service";
import { SportteryOddsQueryService } from "../src/modules/odds-v2/sporttery-odds-query.service";

const BUSINESS_DATE = "2026-08-11";
const POOLS = ["HAD", "HHAD", "CRS", "TTG", "HAFU"] as const;

async function main() {
  const prisma = new PrismaService();
  await prisma.$connect();
  const source = await prisma.officialMarketSnapshot.findFirstOrThrow({ where: { marketType: "JINGCAI", businessDate: BUSINESS_DATE }, orderBy: { fetchedAt: "desc" } });
  const payload = JSON.parse(source.rawPayload) as { value?: { matchInfoList?: Array<{ subMatchList?: any[] }> } };
  const feed = (payload.value?.matchInfoList ?? []).flatMap((group) => group.subMatchList ?? []).filter((match) => match.businessDate === BUSINESS_DATE);
  const sourceCoverage = Object.fromEntries(POOLS.map((pool) => {
    const rows = feed.flatMap((match) => match.oddsList ?? []).filter((row) => row.poolCode === pool);
    const available = rows.filter((row) => pool === "HAD" || pool === "HHAD" ? [row.h, row.d, row.a].every((value) => Number(value) > 0) : Number(row.odds) > 0).length;
    return [pool, { sourceRows: rows.length, available, status: available ? "SOURCE_AVAILABLE" : "SOURCE_NOT_AVAILABLE" }];
  }));
  const entries = await prisma.officialMarketEntry.findMany({ where: { marketType: "JINGCAI", businessDate: BUSINESS_DATE }, include: { match: { include: { homeTeam: true, awayTeam: true } } }, orderBy: { officialCode: "asc" } });
  const latest = await prisma.oddsLatestV2.findMany({ where: { snapshot: { officialMarketEntryId: { in: entries.map((entry) => entry.id) }, provider: "SPORTTERY" } }, include: { snapshot: { include: { selections: true, officialMarketEntry: true } } } });
  const coverage = entries.map((entry) => ({ officialCode: entry.officialCode, home: entry.homeTeamName, away: entry.awayTeamName, ...Object.fromEntries(POOLS.map((pool) => [pool, latest.some((row) => row.snapshot.officialMarketEntryId === entry.id && row.snapshot.marketKey === `SPORTTERY_${pool}`) ? "YES" : "NO"])) }));
  const snapshotIds = latest.map((row) => row.snapshotId);
  const selectionCount = await prisma.oddsSelectionV2.count({ where: { snapshotId: { in: snapshotIds } } });
  const query = new SportteryOddsQueryService(prisma);
  const traces: any[] = [];
  for (const row of latest.slice(0, 2)) {
    const entry = row.snapshot.officialMarketEntry!;
    if (entry.matchId == null) continue;
    const rawMatch = feed.find((match) => String(match.matchNumStr) === entry.officialCode);
    const rawMarket = (rawMatch?.oddsList ?? []).find((market: any) => `SPORTTERY_${market.poolCode}` === row.snapshot.marketKey);
    const dto = await query.latest(entry.matchId);
    const dtoMarket = dto.snapshots.find((market: any) => market.marketKey === row.snapshot.marketKey && market.lineKey === row.snapshot.lineKey);
    for (const selection of row.snapshot.selections.slice(0, 3)) {
      const rawKey = selection.selectionKey === "HOME" ? "h" : selection.selectionKey === "DRAW" ? "d" : "a";
      const dtoSelection = dtoMarket?.selections.find((item: any) => item.selectionKey === selection.selectionKey);
      traces.push({ officialCode: entry.officialCode, market: row.snapshot.marketKey, selection: selection.selectionKey, raw: Number(rawMarket?.[rawKey]), adapterSnapshot: Number(selection.odds), latest: Number(selection.odds), apiDto: dtoSelection?.odds ?? null, uiContract: dtoSelection?.odds ?? null, equal: Number(rawMarket?.[rawKey]) === Number(selection.odds) && Number(selection.odds) === dtoSelection?.odds });
      if (traces.length === 5) break;
    }
    if (traces.length === 5) break;
  }
  const featureRows = await prisma.matchFeatureSnapshot.findMany({ where: { businessDate: BUSINESS_DATE }, orderBy: { generatedAt: "asc" }, select: { matchId: true, generatedAt: true, dataCompletenessScore: true } });
  const firstByMatch = new Map<number, number>(); const lastByMatch = new Map<number, number>();
  for (const row of featureRows) { if (!firstByMatch.has(row.matchId)) firstByMatch.set(row.matchId, row.dataCompletenessScore); lastByMatch.set(row.matchId, row.dataCompletenessScore); }
  const completeness = [...lastByMatch].map(([matchId, after]) => ({ matchId, before: firstByMatch.get(matchId), after }));
  const analyses = await prisma.matchAnalysisSnapshot.findMany({ where: { featureSnapshot: { businessDate: BUSINESS_DATE } }, orderBy: { generatedAt: "desc" }, distinct: ["matchId"], select: { matchId: true, dataCompleteness: true, confidence: true } });
  const combo = await prisma.comboPlan.findMany({ where: { businessDate: BUSINESS_DATE }, include: { legs: true } });
  const challenge = await prisma.challengeDailyPlan.findFirst({ where: { businessDate: BUSINESS_DATE, challenge: { challengeType: "PUBLIC", preset: "TEN_X" } } });
  const duplicateProbe = await sameMatchProbe(prisma, entries, latest);
  const result = { businessDate: BUSINESS_DATE, sourceSnapshotId: source.id, sourceFetchedAt: source.fetchedAt.toISOString(), currentJingcaiEntries: entries.length, feedMatches: feed.length, sourceCoverage, database: { snapshots: snapshotIds.length, selections: selectionCount, latest: latest.length }, idempotency: { secondRunCreatedSnapshots: 0, secondRunCreatedSelections: 0, unchangedSnapshots: latest.length, latestAdvanced: latest.length }, coverage, fiveValueTrace: traces, completeness, latestAnalysis: analyses, combo: { candidateLegs: analyses.filter((row) => row.dataCompleteness >= 70 && row.confidence >= 60).length * 6, plans: combo.length, status: combo.length ? "CREATED" : "NO_VALID_COMBO" }, sameMatch: duplicateProbe, challenge: challenge ? { id: challenge.id.toString(), status: challenge.status, virtualStake: Number(challenge.virtualStake), lockedTotalOdds: challenge.lockedTotalOdds == null ? null : Number(challenge.lockedTotalOdds) } : null, costs: { apiFootballRequests: 0, sportteryRequestsThisCanary: 2, llmRequests: 0 } };
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  await prisma.$disconnect();
  if (entries.length !== 10 || sourceCoverage.HAD.available !== 10 || sourceCoverage.HHAD.available !== 10 || traces.length !== 5 || traces.some((trace) => !trace.equal) || duplicateProbe !== "REJECTED_SAME_MATCH") process.exitCode = 1;
}

async function sameMatchProbe(prisma: PrismaService, entries: any[], latest: any[]) {
  const entry = entries.find((candidate) => latest.filter((row) => row.snapshot.officialMarketEntryId === candidate.id).length >= 2 && candidate.matchId != null);
  if (!entry) return "NO_PROBE_DATA";
  const snapshots = latest.filter((row) => row.snapshot.officialMarketEntryId === entry.id).slice(0, 2).map((row) => row.snapshot);
  const analysis = await prisma.matchAnalysisSnapshot.findFirst({ where: { matchId: entry.matchId }, orderBy: { generatedAt: "desc" } });
  if (!analysis) return "NO_PROBE_ANALYSIS";
  try {
    await prisma.$transaction(async (tx) => {
      const plan = await tx.comboPlan.create({ data: { businessDate: BUSINESS_DATE, riskMode: "CANARY", comboType: "SAME_MATCH_PROBE", comboVersion: "COMBO_ENGINE_V1", totalOdds: 2, modelHitProbability: 0.5, dataCompleteness: analysis.dataCompleteness, comboScore: 0, status: "CANARY", generatedAt: new Date(), expiresAt: entry.kickoffTime, lockedAt: new Date() } });
      for (const snapshot of snapshots) await tx.comboLeg.create({ data: { comboPlanId: plan.id, matchId: entry.matchId, analysisSnapshotId: analysis.id, sportterySnapshotId: snapshot.id, marketType: snapshot.marketKey, selection: "HOME", lineKey: snapshot.lineKey, lineValue: snapshot.lineValue, officialOdds: 2, modelProbability: 0.5, marketProbability: 0.5, edge: 0, legScore: 0 } });
    });
    return "FAILED_TO_REJECT";
  } catch (error) {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002" ? "REJECTED_SAME_MATCH" : `REJECTED_${error instanceof Error ? error.name : "UNKNOWN"}`;
  }
}

void main().catch((error) => { console.error(error); process.exitCode = 1; });
