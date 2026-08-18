import { Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { MatchStatus, Prisma } from "@prisma/client";
import { appendFile, mkdir } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { PrismaService } from "../../prisma/prisma.service";
import { MatchTimeService } from "../match-time/match-time.service";
import { ProviderFactory } from "../data-source/provider.factory";
import { HISTORICAL_OPPONENT_EVIDENCE, providerBackedCanonicalName } from "./historical-opponent-identity";

const PHASE = "7F.1.1";
const REQUEST_LIMIT = 20;
const STEPS = ["BUDGET_RESET", "FIXTURE_COLLECTION", "RAW_FIXTURE_PERSISTENCE", "LOCAL_REPLAY_VALIDATION", "TEAM_IDENTITY_RESOLVE", "RECENT_FORM_CALCULATION", "COMBO_EVALUATION", "OBSERVATION_COMBO_CREATION", "DAILY_REPORT"] as const;
type StepName = typeof STEPS[number];
type Metric = { teamId: number; windowSize: 5 | 10; matches: number; won: number; drawn: number; lost: number; goalsFor: number; goalsAgainst: number; cleanSheets: number; scoringMatches: number; scoringRate: number; defensiveRate: number; fixtureIds: string[]; formPointsRate: number };

@Injectable()
export class HistoricalFormDailyPipeline {
  private readonly logger = new Logger(HistoricalFormDailyPipeline.name);
  private running = false;

  constructor(private readonly prisma: PrismaService, private readonly time: MatchTimeService, private readonly factory: ProviderFactory) {}

  @Cron("0 0 10 * * *", { timeZone: "Asia/Shanghai" })
  runScheduled() {
    if (process.env.HISTORICAL_FORM_DAILY_PIPELINE_ENABLED?.trim().toLowerCase() === "false") return { status: "BLOCKED", reason: "PIPELINE_DISABLED" };
    return this.execute(this.time.getRange().jingCaiDate, "SCHEDULED");
  }

  /** Deterministic scheduler-path test hook; production scheduling never accepts a date argument. */
  runScheduledTest(businessDate: string) { return this.execute(businessDate, "SCHEDULED_TEST"); }

  async execute(businessDate: string, trigger: "SCHEDULED" | "SCHEDULED_TEST" = "SCHEDULED") {
    this.time.getChinaLotteryBusinessWindow(businessDate);
    if (this.running) return { status: "BLOCKED", businessDate, reason: "IN_PROCESS_LOCK" };
    const successful = await this.rawOne<{ id: bigint }>(`SELECT "id" FROM "historical_pipeline_run" WHERE "businessDate"=$1 AND "phase"=$2 AND "status"='SUCCESS' ORDER BY "createdAt" DESC LIMIT 1`, businessDate, PHASE);
    if (successful) return { status: "SUCCESS", businessDate, reason: "ALREADY_COMPLETED", runId: String(successful.id) };
    this.running = true;
    const run = await this.rawOne<{ id: bigint }>(`INSERT INTO "historical_pipeline_run" ("businessDate","phase","status","startedAt") VALUES ($1,$2,'RUNNING',NOW()) RETURNING "id"`, businessDate, PHASE);
    if (!run) throw new Error("PIPELINE_RUN_CREATE_FAILED");
    const runId = run.id;
    for (const name of STEPS) await this.exec(`INSERT INTO "historical_pipeline_step" ("pipelineRunId","name","status") VALUES ($1,$2,'CREATED')`, runId, name);
    let collected: { providerRequests: number; persisted: number; reused: number } = { providerRequests: 0, persisted: 0, reused: 0 };
    let metrics: Metric[] = [];
    try {
      await this.step(runId, businessDate, "BUDGET_RESET", () => this.resetBudget(businessDate));
      collected = await this.step(runId, businessDate, "FIXTURE_COLLECTION", () => this.collectFixtures(businessDate));
      await this.step(runId, businessDate, "RAW_FIXTURE_PERSISTENCE", async () => ({ saved: collected.persisted, existing: await this.prisma.historicalFixtureRaw.count(), providerRequests: collected.providerRequests }));
      await this.step(runId, businessDate, "LOCAL_REPLAY_VALIDATION", () => this.validateReplay(runId));
      await this.step(runId, businessDate, "TEAM_IDENTITY_RESOLVE", () => this.validateIdentity());
      metrics = await this.step(runId, businessDate, "RECENT_FORM_CALCULATION", () => this.generateForms(businessDate));
      const evaluations = await this.step(runId, businessDate, "COMBO_EVALUATION", () => this.evaluateCombos(businessDate, metrics));
      await this.step(runId, businessDate, "OBSERVATION_COMBO_CREATION", () => this.createObservations(businessDate, evaluations));
      const report = await this.step(runId, businessDate, "DAILY_REPORT", () => this.dailyReport(businessDate, collected));
      await this.exec(`UPDATE "historical_pipeline_run" SET "status"='SUCCESS',"completedAt"=NOW() WHERE "id"=$1`, runId);
      await this.log("daily-pipeline.log", businessDate, "DAILY_PIPELINE", "SUCCESS", { runId: String(runId), trigger });
      return { status: "SUCCESS", businessDate, runId: String(runId), trigger, report };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.exec(`UPDATE "historical_pipeline_run" SET "status"='FAILED',"completedAt"=NOW(),"errorMessage"=$2 WHERE "id"=$1`, runId, message);
      await this.exec(`UPDATE "historical_pipeline_step" SET "status"='BLOCKED',"completedAt"=NOW(),"errorMessage"='BLOCKED_BY_PREVIOUS_FAILURE' WHERE "pipelineRunId"=$1 AND "status"='CREATED'`, runId);
      await this.log("daily-pipeline.log", businessDate, "DAILY_PIPELINE", "FAILED", { runId: String(runId), errorMessage: message });
      return { status: "FAILED", businessDate, runId: String(runId), errorMessage: message };
    } finally { this.running = false; }
  }

  async status(businessDate?: string) {
    const date = businessDate ?? this.time.getRange().jingCaiDate;
    const run = await this.rawOne<any>(`SELECT * FROM "historical_pipeline_run" WHERE "businessDate"=$1 AND "phase"=$2 ORDER BY "createdAt" DESC LIMIT 1`, date, PHASE);
    if (!run) return { businessDate: date, status: "CREATED", steps: [] };
    const steps = await this.rawMany<any>(`SELECT "name","status","durationMs","errorMessage" FROM "historical_pipeline_step" WHERE "pipelineRunId"=$1 ORDER BY "id"`, run.id);
    return { businessDate: date, status: run.status, phase: run.phase, startedAt: run.startedAt, completedAt: run.completedAt, errorMessage: run.errorMessage, steps: steps.map((step) => ({ name: step.name, status: step.status, duration: step.durationMs == null ? null : `${step.durationMs}ms`, errorMessage: step.errorMessage })) };
  }

  private async step<T>(runId: bigint, businessDate: string, name: StepName, work: () => Promise<T>): Promise<T> {
    const started = Date.now();
    await this.exec(`UPDATE "historical_pipeline_step" SET "status"='RUNNING',"startedAt"=NOW() WHERE "pipelineRunId"=$1 AND "name"=$2`, runId, name);
    try {
      const result = await work();
      const json = JSON.stringify(result, (_, value) => typeof value === "bigint" ? value.toString() : value);
      await this.exec(`UPDATE "historical_pipeline_step" SET "status"='SUCCESS',"completedAt"=NOW(),"durationMs"=$3,"resultJson"=$4::jsonb WHERE "pipelineRunId"=$1 AND "name"=$2`, runId, name, Date.now() - started, json);
      await this.log(this.logFile(name), businessDate, name, "SUCCESS", result as any);
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.exec(`UPDATE "historical_pipeline_step" SET "status"='FAILED',"completedAt"=NOW(),"durationMs"=$3,"errorMessage"=$4 WHERE "pipelineRunId"=$1 AND "name"=$2`, runId, name, Date.now() - started, message);
      await this.log(this.logFile(name), businessDate, name, "FAILED", { errorMessage: message });
      throw error;
    }
  }

  private async resetBudget(businessDate: string) {
    const current = await this.prisma.historicalBudgetLedger.findFirst({ where: { businessDate, resource: "PROVIDER_REQUEST", status: { in: ["AVAILABLE", "CONSUMED"] } }, orderBy: { id: "desc" } });
    const used = current?.budgetUsed ?? 0;
    const remaining = Math.max(0, REQUEST_LIMIT - used);
    if (!current) await this.prisma.historicalBudgetLedger.create({ data: { businessDate, resource: "PROVIDER_REQUEST", status: "AVAILABLE", budgetLimit: REQUEST_LIMIT, budgetUsed: 0, remaining: REQUEST_LIMIT, mode: "DAILY", detailsJson: { phase: PHASE, reset: true } } });
    const previous = await this.prisma.historicalBudgetLedger.findFirst({ where: { businessDate: { lt: businessDate }, resource: "PROVIDER_REQUEST" }, orderBy: [{ businessDate: "desc" }, { id: "desc" }] });
    return { previousBusinessDate: previous?.businessDate ?? null, currentBusinessDate: businessDate, limit: REQUEST_LIMIT, used, remaining, overBudget: used > REQUEST_LIMIT, status: remaining === 0 ? "EXHAUSTED_LOCAL_REPLAY_ONLY" : used ? "CONSUMED" : "AVAILABLE" };
  }

  private async collectFixtures(businessDate: string) {
    const entries = await this.prisma.officialMarketEntry.findMany({ where: { businessDate, matchId: { not: null } }, include: { match: true } });
    const teamIds = [...new Set(entries.flatMap((entry) => entry.match ? [entry.match.homeTeamId, entry.match.awayTeamId] : []))];
    const sources = await this.prisma.teamDataSource.findMany({ where: { teamId: { in: teamIds }, providerName: "API_FOOTBALL", verified: true } });
    const needed: typeof sources = [];
    const localCounts = new Map<number, number>();
    for (const source of sources) {
      const count = await this.prisma.historicalFixtureRaw.count({ where: { OR: [{ homeTeamId: source.teamId }, { awayTeamId: source.teamId }] } });
      localCounts.set(source.teamId, count);
      if (count < 10) needed.push(source);
    }
    const priority = new Map<number, number>();
    for (const entry of entries) {
      if (!entry.match) continue;
      const homeMissing = (localCounts.get(entry.match.homeTeamId) ?? 0) === 0;
      const awayMissing = (localCounts.get(entry.match.awayTeamId) ?? 0) === 0;
      const rank = homeMissing && awayMissing ? 0 : homeMissing || awayMissing ? 1 : 2;
      priority.set(entry.match.homeTeamId, Math.min(priority.get(entry.match.homeTeamId) ?? 3, rank));
      priority.set(entry.match.awayTeamId, Math.min(priority.get(entry.match.awayTeamId) ?? 3, rank));
    }
    needed.sort((a, b) => (priority.get(a.teamId) ?? 3) - (priority.get(b.teamId) ?? 3) || (localCounts.get(a.teamId) ?? 0) - (localCounts.get(b.teamId) ?? 0) || a.teamId - b.teamId);
    if (!needed.length) return { providerRequests: 0, persisted: 0, reused: await this.prisma.historicalFixtureRaw.count() };
    const ledger = await this.prisma.historicalBudgetLedger.findFirst({ where: { businessDate, resource: "PROVIDER_REQUEST" }, orderBy: { id: "desc" } });
    const remaining = ledger?.remaining ?? REQUEST_LIMIT;
    const selected = needed.slice(0, Math.max(0, remaining));
    if (!selected.length) return { providerRequests: 0, persisted: 0, reused: await this.prisma.historicalFixtureRaw.count(), pendingTeams: needed.length, budgetExhausted: needed.length > 0 };
    const active = await this.factory.getApiFootballProvider();
    if (!active.provider.getFinishedMatchesByTeam) throw new Error("TEAM_HISTORY_CAPABILITY_MISSING");
    const before = active.provider.getRequestCount?.() ?? 0;
    let persisted = 0;
    const cache = new Map<string, number>();
    for (const source of selected) for (const raw of await active.provider.getFinishedMatchesByTeam(source.externalId, 10) as any[]) {
      const item = active.adapter.normalizeMatch(raw);
      const leagueId = Number(raw?.league?.id), season = Number(raw?.league?.season);
      if (item.status !== MatchStatus.FINISHED || item.startTime >= new Date() || !Number.isInteger(leagueId) || !Number.isInteger(season)) continue;
      const homeTeamId = await this.providerTeam(raw?.teams?.home, cache), awayTeamId = await this.providerTeam(raw?.teams?.away, cache);
      await this.prisma.historicalFixtureRaw.upsert({ where: { provider_fixtureId: { provider: "API_FOOTBALL", fixtureId: item.id } }, update: { league: item.league, leagueId, season, date: item.startTime, homeTeamRaw: String(raw.teams.home.name), awayTeamRaw: String(raw.teams.away.name), homeTeamId, awayTeamId, eventRawJson: raw, lineupRawJson: raw.lineups ?? [], statRawJson: raw.statistics ?? [], oddsRawJson: raw.odds ?? [] }, create: { fixtureId: item.id, provider: "API_FOOTBALL", league: item.league, leagueId, season, date: item.startTime, homeTeamRaw: String(raw.teams.home.name), awayTeamRaw: String(raw.teams.away.name), homeTeamId, awayTeamId, eventRawJson: raw, lineupRawJson: raw.lineups ?? [], statRawJson: raw.statistics ?? [], oddsRawJson: raw.odds ?? [] } });
      persisted += 1;
    }
    const providerRequests = (active.provider.getRequestCount?.() ?? before) - before;
    await this.prisma.historicalBudgetLedger.create({ data: { businessDate, resource: "PROVIDER_REQUEST", status: "CONSUMED", budgetLimit: REQUEST_LIMIT, budgetUsed: (ledger?.budgetUsed ?? 0) + providerRequests, remaining: remaining - providerRequests, mode: "DAILY", detailsJson: { phase: PHASE, providerRequests, persisted } } });
    return { providerRequests, persisted, reused: await this.prisma.historicalFixtureRaw.count() };
  }

  private async validateReplay(runId: bigint) {
    const fixtures = await this.prisma.historicalFixtureRaw.findMany({ where: { date: { lt: new Date() } } });
    const teams = new Set(fixtures.flatMap((row) => [row.homeTeamId, row.awayTeamId]));
    const success = fixtures.length >= 10 && teams.size > 0;
    const formSnapshots = teams.size * 2;
    await this.exec(`INSERT INTO "replay_validation_result" ("pipelineRunId","fixturesLoaded","teamsResolved","formSnapshots","providerRequests","source","success") VALUES ($1,$2,$3,$4,0,'DATABASE',$5)`, runId, fixtures.length, teams.size, formSnapshots, success);
    return { fixturesLoaded: fixtures.length, teamsResolved: teams.size, formSnapshots, providerRequests: 0, source: "DATABASE", mode: "LOCAL_REPLAY", success };
  }

  private async validateIdentity() {
    const fixtures = await this.prisma.historicalFixtureRaw.findMany({ select: { homeTeamId: true, awayTeamId: true, homeTeamRaw: true, awayTeamRaw: true, leagueId: true, season: true } });
    const teamIds = [...new Set(fixtures.flatMap((row) => [row.homeTeamId, row.awayTeamId]))];
    const mapped = await this.prisma.teamDataSource.count({ where: { teamId: { in: teamIds }, providerName: "API_FOOTBALL", verified: true } });
    const unsafe = fixtures.filter((row) => !row.leagueId || !row.season || /unknown/i.test(`${row.homeTeamRaw} ${row.awayTeamRaw}`)).length;
    return { teams: teamIds.length, resolved: mapped, unsafe, unresolved: teamIds.length - mapped, success: mapped === teamIds.length && unsafe === 0 };
  }

  private async generateForms(businessDate: string) {
    const entries = await this.prisma.officialMarketEntry.findMany({ where: { businessDate, matchId: { not: null } }, include: { match: true } });
    const currentTeamIds = [...new Set(entries.flatMap((row) => row.match ? [row.match.homeTeamId, row.match.awayTeamId] : []))];
    const fixtures = await this.prisma.historicalFixtureRaw.findMany({ where: { date: { lt: new Date() }, OR: [{ homeTeamId: { in: currentTeamIds } }, { awayTeamId: { in: currentTeamIds } }] }, select: { homeTeamId: true, awayTeamId: true } });
    const fixtureTeamIds = new Set(fixtures.flatMap((row) => [row.homeTeamId, row.awayTeamId]));
    const teamIds = currentTeamIds.filter((teamId) => fixtureTeamIds.has(teamId));
    const metrics: Metric[] = [];
    for (const teamId of teamIds) for (const windowSize of [5, 10] as const) {
      const metric = await this.metric(teamId, windowSize); if (!metric.matches) continue; metrics.push(metric);
      await this.prisma.historicalFormSnapshot.upsert({ where: { businessDate_teamId_windowSize_source: { businessDate, teamId, windowSize, source: "REAL_HISTORICAL_FORM" } }, update: { matches: metric.matches, won: metric.won, drawn: metric.drawn, lost: metric.lost, goalsFor: metric.goalsFor, goalsAgainst: metric.goalsAgainst, cleanSheets: metric.cleanSheets, scoringMatches: metric.scoringMatches, scoringRate: metric.scoringRate, defensiveRate: metric.defensiveRate, replaySource: "DATABASE", fixtureIdsJson: metric.fixtureIds, calculatedAt: new Date() }, create: { businessDate, teamId, windowSize, matches: metric.matches, won: metric.won, drawn: metric.drawn, lost: metric.lost, goalsFor: metric.goalsFor, goalsAgainst: metric.goalsAgainst, cleanSheets: metric.cleanSheets, scoringMatches: metric.scoringMatches, scoringRate: metric.scoringRate, defensiveRate: metric.defensiveRate, source: "REAL_HISTORICAL_FORM", replaySource: "DATABASE", fixtureIdsJson: metric.fixtureIds } });
    }
    return metrics;
  }

  private async evaluateCombos(businessDate: string, metrics: Metric[]) {
    const candidates = metrics.filter((row) => row.windowSize === 10 && row.matches >= 5).sort((a, b) => b.formPointsRate - a.formPointsRate);
    if (candidates.length < 4) return [];
    const definitions = [{ comboId: "HISTORICAL-70", pair: candidates.slice(0, 2), riskLevel: "LOW" }, { comboId: "HISTORICAL-60", pair: candidates.slice(2, 4), riskLevel: "MEDIUM" }];
    for (const item of definitions) {
      const historicalScore = item.pair.reduce((sum, row) => sum + row.formPointsRate, 0) / 2;
      const confidence = Math.round(item.pair.reduce((sum, row) => sum + Math.min(100, row.matches * 10), 0) / 2);
      const fixturesJson = item.pair.map((row) => ({ teamId: row.teamId, fixtureIds: row.fixtureIds }));
      await this.prisma.historicalComboEvaluation.upsert({ where: { comboId_businessDate: { comboId: item.comboId, businessDate } }, update: { fixturesJson, historicalScore, confidence, riskLevel: item.riskLevel, budgetUsed: 0, source: "REAL_HISTORICAL_FORM", mode: "DAILY", detailsJson: { historicalVersion: "historical-form-v1", isolatedFromCore: true } }, create: { comboId: item.comboId, businessDate, fixturesJson, historicalScore, confidence, riskLevel: item.riskLevel, budgetUsed: 0, source: "REAL_HISTORICAL_FORM", mode: "DAILY", detailsJson: { historicalVersion: "historical-form-v1", isolatedFromCore: true } } });
    }
    return definitions.map((item) => ({ comboId: item.comboId, selection: item.pair.map((row) => ({ teamId: row.teamId, fixtureIds: row.fixtureIds })) }));
  }

  private async createObservations(businessDate: string, evaluations: Array<{ comboId: string; selection: any }>) {
    for (const item of evaluations) await this.prisma.observationCombo.upsert({ where: { comboId_businessDate: { comboId: item.comboId, businessDate } }, update: { selection: item.selection, modelVersion: "existing-core-unchanged", historicalVersion: "historical-form-v1", status: "OBSERVING" }, create: { comboId: item.comboId, businessDate, selection: item.selection, modelVersion: "existing-core-unchanged", historicalVersion: "historical-form-v1", status: "OBSERVING" } });
    const autoExecution = await this.prisma.observationCombo.count({ where: { businessDate, status: "AUTO_EXECUTION" } });
    if (autoExecution) throw new Error(`AUTO_EXECUTION_FORBIDDEN:${autoExecution}`);
    return { created: evaluations.length, status: "OBSERVING", autoExecution };
  }

  private async dailyReport(businessDate: string, collection: { providerRequests: number; persisted: number; reused: number }) {
    const [snapshots, observations, autoExecution] = await Promise.all([this.prisma.historicalFormSnapshot.count({ where: { businessDate } }), this.prisma.observationCombo.count({ where: { businessDate, status: "OBSERVING" } }), this.prisma.observationCombo.count({ where: { businessDate, status: "AUTO_EXECUTION" } })]);
    return { businessDate, fixtureSaved: collection.persisted, fixtureAvailable: collection.reused, providerRequests: collection.providerRequests, replayProviderRequests: 0, snapshots, observations, autoExecution, decision: autoExecution === 0 ? "READY" : "BLOCKED" };
  }

  private async metric(teamId: number, windowSize: 5 | 10): Promise<Metric> {
    const rows = await this.prisma.historicalFixtureRaw.findMany({ where: { date: { lt: new Date() }, OR: [{ homeTeamId: teamId }, { awayTeamId: teamId }] }, orderBy: { date: "desc" }, take: windowSize });
    let won = 0, drawn = 0, lost = 0, goalsFor = 0, goalsAgainst = 0, cleanSheets = 0, scoringMatches = 0;
    for (const row of rows) { const raw = row.eventRawJson as any, home = row.homeTeamId === teamId, gf = Number(home ? raw?.goals?.home : raw?.goals?.away), ga = Number(home ? raw?.goals?.away : raw?.goals?.home); if (!Number.isFinite(gf) || !Number.isFinite(ga)) throw new Error(`RAW_SCORE_MISSING:${row.fixtureId}`); goalsFor += gf; goalsAgainst += ga; if (gf > ga) won++; else if (gf === ga) drawn++; else lost++; if (ga === 0) cleanSheets++; if (gf > 0) scoringMatches++; }
    const matches = rows.length;
    return { teamId, windowSize, matches, won, drawn, lost, goalsFor, goalsAgainst, cleanSheets, scoringMatches, scoringRate: matches ? scoringMatches / matches : 0, defensiveRate: matches ? cleanSheets / matches : 0, fixtureIds: rows.map((row) => row.fixtureId), formPointsRate: matches ? ((won * 3 + drawn) / (matches * 3)) * 100 : 0 };
  }

  private async providerTeam(raw: any, cache: Map<string, number>) {
    const externalId = String(raw?.id ?? ""), nameRaw = String(raw?.name ?? "").trim();
    if (!externalId || !nameRaw || /unknown/i.test(nameRaw)) throw new Error(`UNSAFE_TEAM_IDENTITY:${externalId}:${nameRaw}`);
    if (cache.has(externalId)) return cache.get(externalId)!;
    const existing = await this.prisma.teamDataSource.findUnique({ where: { providerName_externalId: { providerName: "API_FOOTBALL", externalId } } });
    if (existing) { cache.set(externalId, existing.teamId); return existing.teamId; }
    const sameCanonicalNameExists = Boolean(await this.prisma.team.findUnique({ where: { name: nameRaw }, select: { id: true } }));
    const team = await this.prisma.team.create({ data: { name: providerBackedCanonicalName(nameRaw, externalId, sameCanonicalNameExists), country: String(raw?.country ?? "Provider verified"), logo: raw?.logo ?? null, logoUrl: raw?.logo ?? null } });
    try { await this.prisma.teamDataSource.create({ data: { teamId: team.id, providerName: "API_FOOTBALL", externalId, verified: true, evidenceType: HISTORICAL_OPPONENT_EVIDENCE, evidence: "Daily historical raw fixture participant" } }); }
    catch (error) { if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error; }
    const resolved = await this.prisma.teamDataSource.findUniqueOrThrow({ where: { providerName_externalId: { providerName: "API_FOOTBALL", externalId } } }); cache.set(externalId, resolved.teamId); return resolved.teamId;
  }

  private logFile(name: StepName) { if (name === "BUDGET_RESET") return "budget-reset.log"; if (name === "FIXTURE_COLLECTION" || name === "RAW_FIXTURE_PERSISTENCE") return "fixture-fetch.log"; if (name === "LOCAL_REPLAY_VALIDATION" || name === "TEAM_IDENTITY_RESOLVE") return "replay.log"; if (name === "RECENT_FORM_CALCULATION") return "form-generation.log"; if (name === "COMBO_EVALUATION" || name === "OBSERVATION_COMBO_CREATION") return "combo.log"; return "daily-pipeline.log"; }
  private async log(file: string, businessDate: string, step: string, status: string, details: any) { const cwd = process.cwd(), root = basename(cwd).toLowerCase() === "backend" ? resolve(cwd, "..") : cwd, dir = resolve(root, "logs", "phase7f1"); await mkdir(dir, { recursive: true }); await appendFile(resolve(dir, file), `${new Date().toISOString()} businessDate=${businessDate} step=${step} status=${status} details=${JSON.stringify(details, (_, value) => typeof value === "bigint" ? value.toString() : value)}\n`, "utf8"); }
  private async exec(sql: string, ...values: any[]) { return this.prisma.$executeRawUnsafe(sql, ...values); }
  private async rawMany<T>(sql: string, ...values: any[]) { return this.prisma.$queryRawUnsafe<T[]>(sql, ...values); }
  private async rawOne<T>(sql: string, ...values: any[]) { return (await this.rawMany<T>(sql, ...values))[0] ?? null; }
}
