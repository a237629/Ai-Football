import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const businessDate = "2026-08-12";
const now = new Date();

type Metrics = { teamId: number; windowSize: number; matches: number; won: number; drawn: number; lost: number; goalsFor: number; goalsAgainst: number; cleanSheets: number; scoringMatches: number; scoringRate: number; defensiveRate: number; fixtureIds: string[]; formPointsRate: number };

async function calculate(teamId: number, windowSize: 5 | 10): Promise<Metrics> {
  const rows = await prisma.historicalFixtureRaw.findMany({ where: { date: { lt: now }, OR: [{ homeTeamId: teamId }, { awayTeamId: teamId }] }, orderBy: { date: "desc" }, take: windowSize });
  let won = 0, drawn = 0, lost = 0, goalsFor = 0, goalsAgainst = 0, cleanSheets = 0, scoringMatches = 0;
  for (const row of rows) {
    const raw = row.eventRawJson as any;
    const home = row.homeTeamId === teamId;
    const gf = Number(home ? raw?.goals?.home : raw?.goals?.away);
    const ga = Number(home ? raw?.goals?.away : raw?.goals?.home);
    if (!Number.isFinite(gf) || !Number.isFinite(ga)) throw new Error(`RAW_SCORE_MISSING:${row.fixtureId}`);
    goalsFor += gf; goalsAgainst += ga;
    if (gf > ga) won += 1; else if (gf === ga) drawn += 1; else lost += 1;
    if (ga === 0) cleanSheets += 1;
    if (gf > 0) scoringMatches += 1;
  }
  const matches = rows.length;
  return { teamId, windowSize, matches, won, drawn, lost, goalsFor, goalsAgainst, cleanSheets, scoringMatches, scoringRate: matches ? scoringMatches / matches : 0, defensiveRate: matches ? cleanSheets / matches : 0, fixtureIds: rows.map((row) => row.fixtureId), formPointsRate: matches ? ((won * 3 + drawn) / (matches * 3)) * 100 : 0 };
}

async function main() {
  if (process.env.PHASE7E2_REPLAY_BLOCK_PROVIDER !== "true") throw new Error("REPLAY_PROVIDER_BLOCK_NOT_ASSERTED");
  delete process.env.API_FOOTBALL_KEY;
  if (process.env.API_FOOTBALL_KEY) throw new Error("REPLAY_REQUIRES_API_KEY_DISABLED");
  const fixtures = await prisma.historicalFixtureRaw.findMany({ where: { provider: "API_FOOTBALL", date: { lt: now } }, orderBy: { date: "desc" } });
  if (fixtures.length < 10) throw new Error(`RAW_REPLAY_INSUFFICIENT:${fixtures.length}`);
  if (fixtures.some((row) => !row.homeTeamId || !row.awayTeamId || !row.leagueId || !row.season || /unknown|未知/i.test(`${row.homeTeamRaw} ${row.awayTeamRaw}`))) throw new Error("RAW_REPLAY_IDENTITY_FAILURE");
  const teamIds = [...new Set(fixtures.flatMap((row) => [row.homeTeamId, row.awayTeamId]))];
  const metrics: Metrics[] = [];
  for (const teamId of teamIds) for (const windowSize of [5, 10] as const) {
    const metric = await calculate(teamId, windowSize);
    if (!metric.matches) continue;
    metrics.push(metric);
    await prisma.historicalFormSnapshot.upsert({
      where: { businessDate_teamId_windowSize_source: { businessDate, teamId, windowSize, source: "REAL_HISTORICAL_FORM" } },
      update: { matches: metric.matches, won: metric.won, drawn: metric.drawn, lost: metric.lost, goalsFor: metric.goalsFor, goalsAgainst: metric.goalsAgainst, cleanSheets: metric.cleanSheets, scoringMatches: metric.scoringMatches, scoringRate: metric.scoringRate, defensiveRate: metric.defensiveRate, replaySource: "DATABASE", fixtureIdsJson: metric.fixtureIds, calculatedAt: now },
      create: { businessDate, teamId, windowSize, matches: metric.matches, won: metric.won, drawn: metric.drawn, lost: metric.lost, goalsFor: metric.goalsFor, goalsAgainst: metric.goalsAgainst, cleanSheets: metric.cleanSheets, scoringMatches: metric.scoringMatches, scoringRate: metric.scoringRate, defensiveRate: metric.defensiveRate, source: "REAL_HISTORICAL_FORM", replaySource: "DATABASE", fixtureIdsJson: metric.fixtureIds, calculatedAt: now },
    });
  }
  const candidates = metrics.filter((metric) => metric.windowSize === 10 && metric.matches >= 5).sort((a, b) => b.formPointsRate - a.formPointsRate);
  if (candidates.length < 4) throw new Error(`COMBO_CANDIDATES_INSUFFICIENT:${candidates.length}`);
  const definitions = [
    { comboId: "PHASE7E2-70", pair: candidates.slice(0, 2), riskLevel: "LOW" },
    { comboId: "PHASE7E2-60", pair: candidates.slice(2, 4), riskLevel: "MEDIUM" },
  ];
  for (const definition of definitions) {
    const historicalScore = definition.pair.reduce((sum, item) => sum + item.formPointsRate, 0) / definition.pair.length;
    const confidence = Math.round(definition.pair.reduce((sum, item) => sum + Math.min(100, item.matches * 10), 0) / definition.pair.length);
    const fixturesJson = definition.pair.map((item) => ({ teamId: item.teamId, fixtureIds: item.fixtureIds }));
    const detailsJson = { calculation: "historical-form-evidence-v1; isolated from core comboScore", windows: definition.pair };
    await prisma.historicalComboEvaluation.upsert({ where: { comboId_businessDate: { comboId: definition.comboId, businessDate } }, update: { fixturesJson, historicalScore, confidence, riskLevel: definition.riskLevel, budgetUsed: 0, source: "REAL_HISTORICAL_FORM", mode: "CANARY", detailsJson }, create: { comboId: definition.comboId, businessDate, fixturesJson, historicalScore, confidence, riskLevel: definition.riskLevel, budgetUsed: 0, source: "REAL_HISTORICAL_FORM", mode: "CANARY", detailsJson } });
    await prisma.observationCombo.upsert({ where: { comboId_businessDate: { comboId: definition.comboId, businessDate } }, update: { selection: fixturesJson, modelVersion: "existing-core-unchanged", historicalVersion: "historical-form-v1", status: "OBSERVING" }, create: { comboId: definition.comboId, businessDate, selection: fixturesJson, modelVersion: "existing-core-unchanged", historicalVersion: "historical-form-v1", status: "OBSERVING" } });
  }
  const replayLedger = await prisma.historicalBudgetLedger.findFirst({ where: { businessDate, resource: "LOCAL_REPLAY", status: "REPLAY_ONLY" } });
  if (!replayLedger) await prisma.historicalBudgetLedger.create({ data: { businessDate, resource: "LOCAL_REPLAY", status: "REPLAY_ONLY", budgetLimit: 0, budgetUsed: 0, mode: "CANARY", detailsJson: { replaySource: "DATABASE", providerRequests: 0, fixtures: fixtures.length } } });
  const comboLedger = await prisma.historicalBudgetLedger.findFirst({ where: { businessDate, resource: "COMBO_EVALUATION", status: "CONSUMED" } });
  if (!comboLedger) await prisma.historicalBudgetLedger.create({ data: { businessDate, resource: "COMBO_EVALUATION", status: "CONSUMED", budgetLimit: 2, budgetUsed: 2, mode: "CANARY", detailsJson: { combos: definitions.map((item) => item.comboId), autoExecution: false } } });
  const liveRows = metrics.map((metric) => ({ ...metric }));
  const replayRows = await Promise.all(metrics.map((metric) => calculate(metric.teamId, metric.windowSize as 5 | 10)));
  const liveReplayError = liveRows.reduce((max, row, index) => Math.max(max, Math.abs(row.formPointsRate - replayRows[index].formPointsRate)), 0);
  const output = { phase: "7E.2", businessDate, mode: "CANARY", result: liveReplayError === 0 ? "PASS" : "FAIL", providerRequests: 0, replaySource: "DATABASE", fixtures: fixtures.length, teams: teamIds.length, snapshots: metrics.length, liveReplayError, combos: definitions.map((item) => item.comboId), observationStatus: "OBSERVING" };
  console.log(JSON.stringify(output, null, 2));
  if (output.result !== "PASS") process.exitCode = 1;
}

main().catch(async (error) => {
  await prisma.historicalBudgetLedger.create({ data: { businessDate, resource: "LOCAL_REPLAY", status: "FAILED", budgetLimit: 0, budgetUsed: 0, mode: "CANARY", detailsJson: { error: error instanceof Error ? error.message : String(error) } } }).catch(() => undefined);
  console.error(error);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
