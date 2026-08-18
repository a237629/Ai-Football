import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { OfficialMatchListService } from "../match/official-match-list.service";
import { MatchAnalysisDetailService } from "./match-analysis-detail.service";
import { DecisionTierService, type DecisionTier } from "./decision-tier.service";
import { DailyPipelineMetricsService } from "../operational-health/daily-pipeline-metrics.service";

const VERSION = "analysis-v3";
const json = (value: unknown) => value as Prisma.InputJsonValue;
@Injectable()
export class AIDecisionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly detail: MatchAnalysisDetailService,
    private readonly official: OfficialMatchListService,
    private readonly tiers: DecisionTierService,
    private readonly metrics: DailyPipelineMetricsService,
  ) {}

  async get(aggregatedMatchId: number, options: { force?: boolean; analysis?: any } = {}) {
    const analysis = options.analysis ?? await this.detail.get(aggregatedMatchId);
    const cached = options.force ? null : await this.prisma.matchAnalysisDetailSnapshot.findFirst({ where: { aggregatedMatchId, businessDate: analysis.businessDate, analysisVersion: VERSION }, orderBy: { createdAt: "desc" } });
    const row = cached ?? await this.create(analysis);
    return this.dto(row, Boolean(cached));
  }

  async picks(businessDate?: string, access: "FREE" | "ALL" = "FREE") {
    const response = await this.official.activeResponse("all", businessDate);
    const candidates = response.data.filter((match) => match.aggregatedMatchId != null);
    const cachedRows = await this.prisma.matchAnalysisDetailSnapshot.findMany({
      where: { businessDate: response.range.jingCaiDate, analysisVersion: VERSION, aggregatedMatchId: { in: candidates.map((match) => match.aggregatedMatchId!) } },
      orderBy: { createdAt: "desc" },
    });
    const cachedByMatch = new Map<number, typeof cachedRows[number]>();
    for (const row of cachedRows) if (!cachedByMatch.has(row.aggregatedMatchId)) cachedByMatch.set(row.aggregatedMatchId, row);
    const attempted = await Promise.allSettled(candidates.map(async (match) => {
      const cached = cachedByMatch.get(match.aggregatedMatchId!);
      return { match, decision: cached ? this.dto(cached, true) : await this.get(match.aggregatedMatchId!) };
    }));
    const decisions = attempted.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
    const pipelineMetrics = await this.metrics.snapshot(response.range.jingCaiDate);
    const ordered = decisions.sort((a, b) => b.decision.score - a.decision.score);
    const mapPick = ({ match, decision }: typeof ordered[number], level: Exclude<DecisionTier, "NONE">) => ({
      matchId: match.aggregatedMatchId, league: match.league.nameZh, home: match.homeTeam.nameZh, away: match.awayTeam.nameZh,
      kickoffTimeBeijing: match.kickoffTimeBeijing, displayCode: match.displayCode, grade: decision.grade,
      score: decision.score, confidence: decision.confidence, direction: decision.direction, summary: decision.summary,
      level, reasons: decision.reasons, risks: decision.risks,
      dataCompleteness: decision.components?.dataCompleteness ?? 0, riskLevel: decision.components?.riskControl >= 80 ? "LOW" : decision.components?.riskControl >= 50 ? "MEDIUM" : "HIGH",
      whyNotFormal: level === "FORMAL" ? null : this.notFormalReason(decision),
    });
    const formalPicks = ordered.filter((row) => this.tiers.fromGrade(row.decision.grade) === "FORMAL").slice(0, 5).map((row) => mapPick(row, "FORMAL"));
    const observationPool = ordered.filter((row) => this.tiers.fromGrade(row.decision.grade) === "OBSERVATION").slice(0, 5).map((row) => mapPick(row, "OBSERVATION"));
    const dailyCandidatePool = ordered.filter((row) => this.tiers.fromGrade(row.decision.grade) === "DAILY_CANDIDATE").slice(0, 5).map((row) => mapPick(row, "DAILY_CANDIDATE"));
    const observationPicks = access === "ALL" ? observationPool : observationPool.slice(0, 3).map((pick) => ({ ...pick, reasons: pick.reasons.slice(0, 1), risks: pick.risks.slice(0, 1) }));
    const dailyCandidatePicks = access === "ALL" ? dailyCandidatePool : dailyCandidatePool.slice(0, 3).map((pick) => ({ ...pick, reasons: pick.reasons.slice(0, 1), risks: pick.risks.slice(0, 1) }));
    const displayed = [...formalPicks, ...observationPicks, ...dailyCandidatePicks].slice(0, 5);
    return {
      businessDate: response.range.jingCaiDate,
      count: displayed.length,
      formalPicks,
      observationPicks,
      dailyCandidatePicks,
      access,
      summary: { officialMatches: response.stats.unionCount, analyzableMatches: pipelineMetrics.analyzedMatches, scannedMatches: pipelineMetrics.scannedMatches, decisionReadyMatches: pipelineMetrics.decisionReadyMatches, featuredMatches: pipelineMetrics.featuredMatches, failedMatches: pipelineMetrics.excludedMatches, runtimeFailedMatches: attempted.length - decisions.length, formalCount: formalPicks.length, observationCount: observationPicks.length, dailyCandidateCount: dailyCandidatePicks.length, observationPoolCount: observationPool.length, dailyCandidatePoolCount: dailyCandidatePool.length },
      pipelineMetrics,
      nextRefreshAt: this.nextRefreshAt(),
      data: displayed,
      autoExecution: false,
    };
  }

  private notFormalReason(decision: any) {
    const components = decision.components ?? {};
    const reasons = [decision.confidence < 70 ? "AI 可信度尚未达到正式精选要求" : null, components.dataCompleteness < 75 ? "数据完整度仍需补全" : null, components.riskControl < 65 ? "当前风险信号偏高" : null].filter(Boolean);
    return reasons.join("；") || "综合指数尚未达到正式精选标准";
  }

  private nextRefreshAt() { const next = new Date(); next.setMinutes(Math.ceil(next.getMinutes() / 10) * 10, 0, 0); return next.toISOString(); }

  private async create(analysis: any) {
    const completeness = Math.round(((analysis.confidence?.breakdown?.dataCompleteness ?? 0) / 40) * 100);
    const windows = [...(analysis.historicalForm?.home?.windows ?? []), ...(analysis.historicalForm?.away?.windows ?? [])];
    const historicalStability = windows.length
      ? Math.round(windows.reduce((sum: number, row: any) => sum + Math.min(1, row.matches / row.windowSize), 0) / windows.length * 100)
      : 0;
    const riskScore = ({ LOW: 100, MEDIUM: 65, HIGH: 30, UNKNOWN: 45 } as Record<string, number>)[analysis.riskLevel] ?? 45;
    const confidence = analysis.confidence?.score ?? 0;
    const score = Math.round(confidence * 0.4 + completeness * 0.25 + riskScore * 0.2 + historicalStability * 0.15);
    const { grade } = this.tiers.classify({ analysisDataLevel: analysis.analysisDataLevel, score, confidence, completeness, riskLevel: analysis.riskLevel });
    const direction = this.direction(analysis);
    const decision = {
      grade,
      score,
      direction,
      confidence,
      summary: grade === "C" ? `当前数据支持度有限，建议继续观察${direction === "暂无明确方向" ? "" : `；现有信号${direction}`}` : `综合现有状态、赔率与风险信息，AI观点${direction}`,
      reasons: (analysis.advantages ?? []).slice(0, 5),
      risks: (analysis.risks ?? []).slice(0, 5),
      observation: analysis.observation ?? null,
      components: { confidence, dataCompleteness: completeness, riskControl: riskScore, historicalStability },
      probability: false,
      autoExecution: false,
    };
    return this.prisma.matchAnalysisDetailSnapshot.create({ data: {
      aggregatedMatchId: analysis.aggregatedMatchId,
      businessDate: analysis.businessDate,
      historicalScore: analysis.historicalScore,
      oddsSnapshot: json(analysis.odds),
      formSnapshot: json(analysis.historicalForm),
      scoreSnapshot: json({ decision }),
      opportunitiesJson: json(analysis.opportunities ?? []),
      observationJson: analysis.observation ? json(analysis.observation) : Prisma.JsonNull,
      riskLevel: analysis.riskLevel,
      analysisVersion: VERSION,
      dataUpdatedAt: new Date(), sourceCoverage: json(analysis.sourceCoverage ?? {}), analysisDataLevel: analysis.analysisDataLevel ?? "BASIC",
    } });
  }

  private direction(analysis: any) {
    const home = analysis.teamComparison?.home, away = analysis.teamComparison?.away;
    let signal = 0;
    if (home?.winRate != null && away?.winRate != null) signal += home.winRate > away.winRate ? 2 : home.winRate < away.winRate ? -2 : 0;
    for (const market of analysis.oddsTrend?.markets ?? []) for (const selection of market.selections ?? []) {
      if (selection.selectionKey === "HOME" && selection.direction === "DOWN") signal += 1;
      if (selection.selectionKey === "AWAY" && selection.direction === "DOWN") signal -= 1;
    }
    return signal >= 2 ? "偏向主队方向" : signal <= -2 ? "偏向客队方向" : "暂无明确方向";
  }

  private dto(row: any, cacheHit: boolean) {
    const decision = row.scoreSnapshot?.decision;
    if (!decision) throw new NotFoundException("DECISION_SNAPSHOT_INVALID");
    return { matchId: row.aggregatedMatchId, aggregatedMatchId: row.aggregatedMatchId, businessDate: row.businessDate, analysisVersion: row.analysisVersion, cache: { hit: cacheHit, key: `${row.aggregatedMatchId}:${row.businessDate}:${row.analysisVersion}` }, ...decision };
  }
}
