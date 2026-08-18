import { Injectable } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { appendFile, mkdir } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { PrismaService } from "../../prisma/prisma.service";
import { MatchTimeService } from "../match-time/match-time.service";

@Injectable()
export class ObservationLoopService {
  constructor(private readonly prisma: PrismaService, private readonly time: MatchTimeService) {}

  @Cron("0 30 10 * * *", { timeZone: "Asia/Shanghai" })
  runScheduled() { return this.run(this.time.getRange().jingCaiDate, "SCHEDULED"); }

  async run(businessDate: string, trigger: "SCHEDULED" | "TEST" = "SCHEDULED") {
    this.time.getChinaLotteryBusinessWindow(businessDate);
    try {
      const cycle = await this.ensureCycle(businessDate);
      const created = await this.createResults(businessDate);
      const settlement = await this.settle(businessDate);
      const metrics = await this.performance(businessDate);
      const drift = await this.drift(businessDate);
      const autoExecution = await this.prisma.observationCombo.count({ where: { businessDate, status: "AUTO_EXECUTION" } });
      if (autoExecution) throw new Error(`AUTO_EXECUTION_FORBIDDEN:${autoExecution}`);
      await this.log("observation-loop.log", businessDate, "OBSERVATION_LOOP", "SUCCESS", { trigger, cycleId: String(cycle.id), created, settlement, drift: drift.status, autoExecution });
      return { status: "SUCCESS", businessDate, cycleId: String(cycle.id), created, settlement, metrics, drift, autoExecution: "OFF" };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.prisma.observationError.create({ data: { businessDate, step: "OBSERVATION_LOOP", error: message } });
      await this.log("observation-loop.log", businessDate, "OBSERVATION_LOOP", "FAILED", { error: message });
      return { status: "FAILED", businessDate, errorMessage: message, autoExecution: "OFF" };
    }
  }

  async dashboard(period = "7d", endDate?: string) {
    const days = Math.max(1, Math.min(90, Number(period.replace(/\D/g, "")) || 7));
    const end = endDate ?? this.time.getRange().jingCaiDate, value = new Date(`${end}T00:00:00Z`); value.setUTCDate(value.getUTCDate() - days + 1); const start = value.toISOString().slice(0, 10);
    const [rows, drift, recent] = await Promise.all([
      this.prisma.dailyObservationMetric.findMany({ where: { businessDate: { gte: start, lte: end }, tier: "ALL" } }),
      this.prisma.observationDriftStatus.findFirst({ where: { businessDate: { gte: start, lte: end } }, orderBy: { businessDate: "desc" } }),
      this.prisma.observationCombo.findMany({ where: { businessDate: { gte: start, lte: end } }, orderBy: { createdAt: "desc" }, take: 20 }),
    ]);
    const total = rows.reduce((s, r) => s + r.totalCombos, 0), settled = rows.reduce((s, r) => s + r.settledCombos, 0), wins = rows.reduce((s, r) => s + r.winCount, 0), losses = rows.reduce((s, r) => s + r.lossCount, 0);
    return { period: `${start}/${end}`, total, settled, winRate: settled ? wins / settled : 0, roiEstimate: settled ? (wins - losses) / settled : 0, driftStatus: drift?.status ?? "NORMAL", recentCombos: recent.map((r) => ({ comboId: r.comboId, businessDate: r.businessDate, status: r.status })) };
  }

  private async ensureCycle(date: string) {
    const active = await this.prisma.observationCycle.findFirst({ where: { status: "RUNNING", startDate: { lte: date }, endDate: { gte: date } } });
    if (active) return active;
    const end = new Date(`${date}T00:00:00Z`); end.setUTCDate(end.getUTCDate() + 6);
    return this.prisma.observationCycle.create({ data: { startDate: date, endDate: end.toISOString().slice(0, 10), days: 7, status: "RUNNING" } });
  }

  private async createResults(date: string) {
    const combos = await this.prisma.observationCombo.findMany({ where: { businessDate: date, status: "OBSERVING" } }); let created = 0;
    for (const combo of combos) for (const item of (Array.isArray(combo.selection) ? combo.selection as any[] : [])) {
      const ids = item.fixtureId ? [String(item.fixtureId)] : Array.isArray(item.fixtureIds) ? item.fixtureIds.map(String) : [];
      for (const fixtureId of ids) if (!await this.prisma.observationResult.findUnique({ where: { comboId_businessDate_fixtureId: { comboId: combo.comboId, businessDate: date, fixtureId } } })) {
        await this.prisma.observationResult.create({ data: { comboId: combo.comboId, businessDate: date, fixtureId, prediction: String(item.prediction ?? `TEAM_WIN:${item.teamId}`), resultStatus: "PENDING" } }); created++;
      }
    }
    return { combos: combos.length, resultsCreated: created };
  }

  private async settle(date: string) {
    const pending = await this.prisma.observationResult.findMany({ where: { businessDate: date, resultStatus: "PENDING" } }); let settled = 0, waiting = 0;
    for (const result of pending) {
      const fixture = await this.prisma.historicalFixtureRaw.findUnique({ where: { provider_fixtureId: { provider: "API_FOOTBALL", fixtureId: result.fixtureId } } });
      if (!fixture) { await this.problem(date, `FIXTURE_NOT_FOUND:${result.fixtureId}`); waiting++; continue; }
      const raw = fixture.eventRawJson as any, short = String(raw?.fixture?.status?.short ?? "");
      if (!/^(FT|AET|PEN)$/i.test(short)) { waiting++; continue; }
      const home = Number(raw?.goals?.home), away = Number(raw?.goals?.away); if (!Number.isFinite(home) || !Number.isFinite(away)) { await this.problem(date, `FINAL_SCORE_MISSING:${result.fixtureId}`); waiting++; continue; }
      const actualResult = home > away ? "HOME" : home < away ? "AWAY" : "DRAW", teamId = Number(result.prediction.split(":")[1]), expected = teamId === fixture.homeTeamId ? "HOME" : teamId === fixture.awayTeamId ? "AWAY" : "INVALID";
      const resultStatus = expected === "INVALID" ? "VOID" : expected === actualResult ? "WIN" : "LOSS";
      await this.prisma.observationResult.update({ where: { id: result.id }, data: { actualResult, resultStatus, settledAt: new Date() } }); settled++;
      await this.log("result-settlement.log", date, "RESULT_SETTLEMENT", "SUCCESS", { comboId: result.comboId, fixtureId: result.fixtureId, prediction: result.prediction, actualResult, resultStatus });
    }
    return { pendingBefore: pending.length, settled, waiting, source: "DATABASE", manualInput: false };
  }

  private async performance(date: string) {
    const combos = await this.prisma.observationCombo.findMany({ where: { businessDate: date, status: "OBSERVING" } }), evaluations = await this.prisma.historicalComboEvaluation.findMany({ where: { businessDate: date } }), results = await this.prisma.observationResult.findMany({ where: { businessDate: date } });
    const base = combos.map((combo) => { const ev = evaluations.find((e) => e.comboId === combo.comboId), statuses = results.filter((r) => r.comboId === combo.comboId).map((r) => r.resultStatus); return { comboId: combo.comboId, tier: /70/.test(combo.comboId) ? "70" : /60/.test(combo.comboId) ? "60" : "ALL", score: Number(ev?.historicalScore ?? 0), confidence: ev?.confidence ?? 0, risk: ev?.riskLevel === "HIGH" ? 3 : ev?.riskLevel === "MEDIUM" ? 2 : 1, statuses }; });
    const output = [];
    for (const tier of ["ALL", "70", "60"] as const) {
      const selected = tier === "ALL" ? base : base.filter((r) => r.tier === tier), done = selected.filter((r) => r.statuses.length && r.statuses.every((s) => s !== "PENDING")), winCount = done.filter((r) => r.statuses.every((s) => s === "WIN" || s === "VOID")).length, lossCount = done.filter((r) => r.statuses.some((s) => s === "LOSS")).length;
      const avg = (key: "score" | "confidence" | "risk") => selected.length ? selected.reduce((sum, r) => sum + r[key], 0) / selected.length : 0, winRate = done.length ? winCount / done.length : 0, calibrationError = done.length ? done.reduce((sum, r) => sum + Math.abs(r.score / 100 - (r.statuses.some((s) => s === "LOSS") ? 0 : 1)), 0) / done.length : 0;
      const data = { totalCombos: selected.length, settledCombos: done.length, winCount, lossCount, pendingCount: selected.length - done.length, winRate, roiEstimate: done.length ? (winCount - lossCount) / done.length : 0, averageConfidence: avg("confidence"), averageRisk: avg("risk"), averageScore: avg("score"), calibrationError, scoreAccuracy: done.length ? 1 - calibrationError : 0, rankingStability: done.length < 2 ? (done.length ? 1 : 0) : this.stability(done), actualResultsJson: done.map((r) => ({ comboId: r.comboId, score: r.score, result: r.statuses })) };
      await this.prisma.dailyObservationMetric.upsert({ where: { businessDate_tier: { businessDate: date, tier } }, update: data, create: { businessDate: date, tier, ...data } }); output.push({ tier, ...data });
    }
    await this.log("performance.log", date, "PERFORMANCE", "SUCCESS", output); return output;
  }

  private async drift(date: string) {
    const metrics = await this.prisma.dailyObservationMetric.findMany({ where: { businessDate: date } }), all = metrics.find((r) => r.tier === "ALL"), high = metrics.find((r) => r.tier === "70"), low = metrics.find((r) => r.tier === "60"), previous = await this.prisma.dailyObservationMetric.findFirst({ where: { businessDate: { lt: date }, tier: "ALL" }, orderBy: { businessDate: "desc" } });
    const scoreDistributionChange = previous && all ? Math.min(1, Math.abs(Number(all.averageScore) - Number(previous.averageScore)) / 100) : 0, highScoreFailureRate = high?.settledCombos ? high.lossCount / high.settledCombos : 0, lowScoreSuccessRate = low?.settledCombos ? low.winCount / low.settledCombos : 0;
    const history = await this.prisma.observationResult.findMany({ where: { resultStatus: { in: ["WIN", "LOSS"] } }, orderBy: [{ settledAt: "desc" }, { id: "desc" }] }); let consecutiveFailures = 0; for (const r of history) { if (r.resultStatus !== "LOSS") break; consecutiveFailures++; }
    const anomalous = scoreDistributionChange >= .2 || highScoreFailureRate >= .6 || lowScoreSuccessRate >= .8, status = consecutiveFailures >= 10 ? "CRITICAL" : consecutiveFailures >= 5 || anomalous ? "WARNING" : "NORMAL", detailsJson = { warningThreshold: 5, criticalThreshold: 10, anomalous, modelMutation: false };
    const row = await this.prisma.observationDriftStatus.upsert({ where: { businessDate: date }, update: { status, scoreDistributionChange, highScoreFailureRate, lowScoreSuccessRate, consecutiveFailures, detailsJson }, create: { businessDate: date, status, scoreDistributionChange, highScoreFailureRate, lowScoreSuccessRate, consecutiveFailures, detailsJson } });
    await this.log("drift.log", date, "DRIFT_DETECTION", "SUCCESS", row); return row;
  }

  private stability(rows: Array<{ score: number; statuses: string[] }>) { let pairs = 0, ok = 0; for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) { pairs++; const a = rows[i].statuses.some((s) => s === "LOSS") ? 0 : 1, b = rows[j].statuses.some((s) => s === "LOSS") ? 0 : 1; if (Math.sign(rows[i].score - rows[j].score) === Math.sign(a - b) || a === b) ok++; } return pairs ? ok / pairs : 1; }
  private async problem(date: string, error: string) { await this.prisma.observationError.create({ data: { businessDate: date, step: "RESULT_COLLECTOR", error } }); await this.log("observation-loop.log", date, "RESULT_COLLECTOR", "FAILED", { error }); }
  private async log(file: string, date: string, step: string, status: string, details: any) { const cwd = process.cwd(), root = basename(cwd).toLowerCase() === "backend" ? resolve(cwd, "..") : cwd, dir = resolve(root, "logs", "phase7f2"); await mkdir(dir, { recursive: true }); await appendFile(resolve(dir, file), `${new Date().toISOString()} businessDate=${date} step=${step} status=${status} details=${JSON.stringify(details, (_, v) => typeof v === "bigint" ? v.toString() : v)}\n`, "utf8"); }
}
