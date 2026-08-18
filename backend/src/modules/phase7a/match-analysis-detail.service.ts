import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { OfficialMatchListService } from "../match/official-match-list.service";
import { AIAnalysisExplanationService } from "./ai-analysis-explanation.service";
import { HistoricalTeamIdentityResolver } from "./historical-team-identity-resolver.service";

const VERSION = "analysis-v2";
const json = (value: unknown) => value as Prisma.InputJsonValue;

@Injectable()
export class MatchAnalysisDetailService {
  constructor(private readonly prisma: PrismaService, private readonly official: OfficialMatchListService, private readonly explanation: AIAnalysisExplanationService, private readonly historicalIdentities: HistoricalTeamIdentityResolver) {}

  async get(aggregatedMatchId: number, options: { force?: boolean } = {}) {
    const aggregated = aggregatedMatchId > 0 ? await this.official.detailForMatch(aggregatedMatchId) : await this.official.detailForOfficialEntry(-aggregatedMatchId);
    const identityMatches = aggregatedMatchId > 0
      ? aggregated?.aggregatedMatchId === aggregatedMatchId
      : aggregated?.officialEntryIds.includes(-aggregatedMatchId);
    if (!aggregated || !identityMatches) throw new NotFoundException("AGGREGATED_MATCH_NOT_FOUND");
    const cached = options.force ? null : await this.prisma.matchAnalysisDetailSnapshot.findFirst({
      where: { aggregatedMatchId, businessDate: aggregated.businessDate, analysisVersion: VERSION }, orderBy: { createdAt: "desc" },
    });
    const row = cached ?? (aggregatedMatchId > 0 ? await this.create(aggregatedMatchId, aggregated.businessDate, aggregated) : await this.createBasic(aggregatedMatchId, aggregated.businessDate, aggregated));
    return this.dto(row, Boolean(cached));
  }

  private createBasic(aggregatedMatchId: number, businessDate: string, aggregated: NonNullable<Awaited<ReturnType<OfficialMatchListService["detailForOfficialEntry"]>>>) {
    const sourceCoverage = { teamIdentity: false, historicalForm: false, odds: aggregated.oddsAvailable, risk: false, coreAnalysis: false };
    return this.prisma.matchAnalysisDetailSnapshot.create({ data: {
      aggregatedMatchId, businessDate, historicalScore: null,
      oddsSnapshot: json({ source: aggregated.oddsSource, available: aggregated.oddsAvailable, markets: aggregated.sportteryOdds }),
      formSnapshot: json({ available: false, home: { teamId: null, name: aggregated.homeTeam.nameZh, windows: [] }, away: { teamId: null, name: aggregated.awayTeam.nameZh, windows: [] } }),
      scoreSnapshot: json({ home: null, away: null, overall: null, status: "WAITING_FOR_DATA", explanation: { advantages: [], risks: ["球队身份与历史状态数据仍在补全"], confidence: { score: 10, note: "仅具备官方赛事基础信息，不代表预测胜率" } } }),
      opportunitiesJson: json([{ type: "INFO", text: aggregated.oddsAvailable ? "官方赔率已同步，球队数据仍在补全" : "赔率维度暂未纳入，等待数据完善" }]),
      observationJson: Prisma.JsonNull, riskLevel: "UNKNOWN", analysisVersion: VERSION,
      dataUpdatedAt: new Date(), sourceCoverage: json(sourceCoverage), analysisDataLevel: "BASIC",
    } });
  }

  private async create(aggregatedMatchId: number, businessDate: string, aggregated: Awaited<ReturnType<OfficialMatchListService["detailForMatch"]>>) {
    if (!aggregated) throw new NotFoundException("AGGREGATED_MATCH_NOT_FOUND");
    const match = await this.prisma.match.findUnique({ where: { id: aggregatedMatchId }, select: { homeTeamId: true, awayTeamId: true, homeTeamNameZh: true, awayTeamNameZh: true, homeTeam: { select: { name: true } }, awayTeam: { select: { name: true } }, analyses: { select: { risk: true }, orderBy: { score: "desc" }, take: 1 } } });
    if (!match) throw new NotFoundException("MATCH_NOT_FOUND");
    const identities = await this.historicalIdentities.resolveMany([match.homeTeamId, match.awayTeamId]);
    const historicalTeamIds = identities.flatMap((row) => row.historicalTeamId == null ? [] : [row.historicalTeamId]);
    const [core, forms, observations] = await Promise.all([
      this.prisma.matchAnalysisSnapshot.findFirst({ where: { matchId: aggregatedMatchId }, orderBy: { generatedAt: "desc" }, include: { featureSnapshot: true } }),
      this.prisma.historicalFormSnapshot.findMany({ where: { businessDate, teamId: { in: historicalTeamIds }, windowSize: { in: [5, 10] } }, orderBy: [{ teamId: "asc" }, { windowSize: "asc" }] }),
      this.prisma.observationCombo.findMany({ where: { businessDate, status: "OBSERVING" } }),
    ]);
    const form = (teamId: number) => { const historicalTeamId = identities.find((row) => row.canonicalTeamId === teamId)?.historicalTeamId; return [5, 10].map((windowSize) => {
      const value = forms.find((item) => item.teamId === historicalTeamId && item.windowSize === windowSize);
      return value ? { windowSize, matches: value.matches, won: value.won, drawn: value.drawn, lost: value.lost, goalsFor: value.goalsFor, goalsAgainst: value.goalsAgainst, trend: this.trend(value.won, value.drawn, value.lost), source: value.source } : { windowSize, matches: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, trend: "WAITING", source: null };
    }); };
    const homeForm = form(match.homeTeamId), awayForm = form(match.awayTeamId);
    const observation = observations.find((item) => this.inSelection(item.selection, match.homeTeamId, match.awayTeamId));
    const riskFlags = Array.isArray(core?.riskFlagsJson) ? core.riskFlagsJson.map(String) : [];
    const existingRisk = match.analyses[0]?.risk;
    const riskLevel = existingRisk && ["LOW", "MEDIUM", "HIGH"].includes(existingRisk) ? existingRisk : "UNKNOWN";
    const probabilities = core ? { home: Number(core.homeProbability), draw: Number(core.drawProbability), away: Number(core.awayProbability) } : null;
    const score = probabilities ? { home: Math.round(probabilities.home * 100), away: Math.round(probabilities.away * 100), overall: core!.confidence, status: "READY" } : { home: null, away: null, overall: null, status: "WAITING_FOR_DATA" };
    const historicalScore = this.historicalScore(homeForm, awayForm);
    const oddsSource = aggregated.oddsSource ?? (aggregated.markets.beidan ? "BD" : null);
    const odds = { source: oddsSource, available: aggregated.oddsAvailable, markets: oddsSource === "JC" ? aggregated.sportteryOdds.map((market) => ({ ...market, opening: market.selections, current: market.selections, direction: "UNCHANGED" })) : [] };
    const opportunities = this.opportunities(homeForm, awayForm, aggregated.oddsAvailable, riskFlags, score.status === "READY");
    const observationDto = observation ? { tier: /70/.test(observation.comboId) ? "70" : /60/.test(observation.comboId) ? "60" : null, comboId: observation.comboId, status: observation.status } : null;
    const explanation = await this.explanation.explain({ aggregated, homeTeamId: match.homeTeamId, awayTeamId: match.awayTeamId, homeForm, awayForm, riskLevel, observation: observationDto });
    const formReady = homeForm.some((row) => row.windowSize === 5 && row.matches > 0) && awayForm.some((row) => row.windowSize === 5 && row.matches > 0);
    const sourceCoverage = { teamIdentity: true, historicalIdentity: { home: identities.find((row) => row.canonicalTeamId === match.homeTeamId), away: identities.find((row) => row.canonicalTeamId === match.awayTeamId) }, historicalForm: formReady, odds: aggregated.oddsAvailable, risk: riskLevel !== "UNKNOWN", coreAnalysis: Boolean(core) };
    const analysisDataLevel = formReady && aggregated.oddsAvailable && sourceCoverage.risk ? "FULL" : formReady ? "PARTIAL" : "BASIC";
    return this.prisma.matchAnalysisDetailSnapshot.create({ data: {
      aggregatedMatchId, businessDate, historicalScore, oddsSnapshot: json(odds),
      formSnapshot: json({ available: forms.length > 0, home: { teamId: match.homeTeamId, name: match.homeTeamNameZh ?? match.homeTeam.name, windows: homeForm }, away: { teamId: match.awayTeamId, name: match.awayTeamNameZh ?? match.awayTeam.name, windows: awayForm } }),
      scoreSnapshot: json({ ...score, explanation }), opportunitiesJson: json(opportunities), observationJson: observationDto ? json(observationDto) : Prisma.JsonNull,
      riskLevel, analysisVersion: VERSION,
      dataUpdatedAt: new Date(), sourceCoverage: json(sourceCoverage), analysisDataLevel,
    } });
  }

  private dto(row: any, cacheHit: boolean) { const explanation = row.scoreSnapshot?.explanation ?? {}; return { matchId: row.aggregatedMatchId, aggregatedMatchId: row.aggregatedMatchId, businessDate: row.businessDate, analysisVersion: row.analysisVersion, snapshotId: row.id.toString(), createdAt: row.createdAt.toISOString(), dataUpdatedAt: row.dataUpdatedAt.toISOString(), analysisDataLevel: row.analysisDataLevel, sourceCoverage: row.sourceCoverage, cache: { hit: cacheHit, key: `${row.aggregatedMatchId}:${row.businessDate}:${row.analysisVersion}` }, score: { home: row.scoreSnapshot?.home ?? null, away: row.scoreSnapshot?.away ?? null, overall: row.scoreSnapshot?.overall ?? null, status: row.scoreSnapshot?.status }, advantages: explanation.advantages ?? [], risks: explanation.risks ?? [], oddsTrend: explanation.oddsTrend ?? {}, teamComparison: explanation.teamComparison ?? {}, headToHead: explanation.headToHead ?? {}, confidence: explanation.confidence ?? {}, historicalScore: row.historicalScore == null ? null : Number(row.historicalScore), historicalForm: row.formSnapshot, odds: row.oddsSnapshot, riskLevel: row.riskLevel, opportunities: row.opportunitiesJson, observation: row.observationJson, status: row.analysisDataLevel === "BASIC" ? "WAITING_FOR_DATA" : "READY", message: row.analysisDataLevel === "BASIC" ? "正在等待数据完善" : row.analysisDataLevel === "PARTIAL" ? "赔率维度暂未纳入" : null, autoExecution: false }; }
  private trend(won: number, drawn: number, lost: number) { return won > lost ? "UP" : lost > won ? "DOWN" : drawn ? "STABLE" : "WAITING"; }
  private historicalScore(home: any[], away: any[]) { const rows = [...home, ...away].filter((item) => item.matches > 0); if (!rows.length) return null; return Number((rows.reduce((sum, item) => sum + (item.won * 3 + item.drawn) / (item.matches * 3) * 100, 0) / rows.length).toFixed(4)); }
  private inSelection(selection: Prisma.JsonValue, home: number, away: number) { return Array.isArray(selection) && selection.some((item: any) => item && [home, away].includes(Number(item.teamId))); }
  private opportunities(home: any[], away: any[], odds: boolean, flags: string[], scoreReady: boolean) { const items: Array<{ type: "ADVANTAGE" | "RISK" | "INFO"; text: string }> = []; const h = home.find((x) => x.windowSize === 5), a = away.find((x) => x.windowSize === 5); if (h?.matches) items.push({ type: h.won >= h.lost ? "ADVANTAGE" : "RISK", text: `主队近5场 ${h.won}胜${h.drawn}平${h.lost}负，进${h.goalsFor}球失${h.goalsAgainst}球` }); if (a?.matches) items.push({ type: a.lost > a.won ? "ADVANTAGE" : "INFO", text: `客队近5场 ${a.won}胜${a.drawn}平${a.lost}负，进${a.goalsFor}球失${a.goalsAgainst}球` }); items.push({ type: odds ? "INFO" : "RISK", text: odds ? "竞彩官方赔率已接入，可结合赔率方向观察" : "当前无可用官方赔率，市场信号有限" }); if (flags.length) items.push({ type: "RISK", text: `既有风险模型标记：${flags.slice(0, 2).join("、")}` }); if (!scoreReady) items.push({ type: "INFO", text: "核心分析快照尚未生成，正在等待数据完善" }); return items.slice(0, 5); }
}
