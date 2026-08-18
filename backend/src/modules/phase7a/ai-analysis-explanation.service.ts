import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import type { OfficialMatchListItemDto } from "../match/dto/official-match-list-item.dto";

type FormWindow = { windowSize: number; matches: number; won: number; drawn: number; lost: number; goalsFor: number; goalsAgainst: number; trend: string; source: string | null };

@Injectable()
export class AIAnalysisExplanationService {
  constructor(private readonly prisma: PrismaService) {}

  async explain(input: { aggregated: OfficialMatchListItemDto; homeTeamId: number; awayTeamId: number; homeForm: FormWindow[]; awayForm: FormWindow[]; riskLevel: string; observation: { tier: string | null; comboId: string; status: string } | null }) {
    const [oddsTrend, headToHead] = await Promise.all([this.oddsTrend(input.aggregated), this.headToHead(input.homeTeamId, input.awayTeamId)]);
    const teamComparison = this.teamComparison(input.homeForm, input.awayForm);
    const advantages = this.advantages(teamComparison, oddsTrend);
    const risks = this.risks(teamComparison, oddsTrend, input.riskLevel, input.aggregated.oddsSource);
    const confidence = this.confidence(input.homeForm, input.awayForm, input.aggregated.oddsAvailable, headToHead.sample, input.riskLevel);
    return { advantages, risks, oddsTrend, teamComparison, headToHead, confidence };
  }

  private async oddsTrend(aggregated: OfficialMatchListItemDto) {
    if (aggregated.oddsSource !== "JC") return { available: false, source: aggregated.markets.beidan ? "BD" : null, summary: aggregated.markets.beidan ? "北单赛事暂无官方赔率" : "暂无官方赔率", markets: [] };
    const snapshots = await this.prisma.oddsSnapshotV2.findMany({
      where: { sourceType: "SPORTTERY", phase: "PRE_MATCH", OR: [{ matchId: aggregated.matchId ?? -1 }, { officialMarketEntryId: { in: aggregated.officialEntryIds } }, ...(aggregated.providerFixtureId ? [{ fixtureId: aggregated.providerFixtureId }] : [])] },
      include: { selections: { orderBy: { selectionKey: "asc" } } }, orderBy: { capturedAt: "asc" },
    });
    const keys = [...new Set(snapshots.map((row) => row.marketKey))];
    const markets = keys.map((marketKey) => {
      const rows = snapshots.filter((row) => row.marketKey === marketKey), opening = rows[0], current = rows.at(-1)!;
      const selections = current.selections.map((selection) => { const first = opening.selections.find((item) => item.selectionKey === selection.selectionKey); const initial = first?.odds == null ? null : Number(first.odds), latest = selection.odds == null ? null : Number(selection.odds); const delta = initial == null || latest == null ? null : Number((latest - initial).toFixed(3)); return { selectionKey: selection.selectionKey, initial, current: latest, delta, direction: delta == null || delta === 0 ? "STABLE" : delta > 0 ? "UP" : "DOWN" }; });
      return { marketKey, sampleCount: rows.length, capturedFrom: opening.capturedAt.toISOString(), capturedTo: current.capturedAt.toISOString(), singlePoint: rows.length === 1, selections, summary: rows.length === 1 || selections.every((item) => item.direction === "STABLE") ? "盘口暂无明显变化" : selections.filter((item) => item.direction !== "STABLE").map((item) => `${this.selectionName(item.selectionKey)}赔率${item.direction === "UP" ? "上涨" : "下降"}`).join("，") };
    });
    return { available: markets.length > 0, source: "JC", summary: markets.length ? markets.every((item) => item.singlePoint || item.summary === "盘口暂无明显变化") ? "盘口暂无明显变化" : markets.map((item) => item.summary).join("；") : "正在等待赔率数据完善", markets };
  }

  private teamComparison(home: FormWindow[], away: FormWindow[]) { const h = home.find((row) => row.windowSize === 5)!, a = away.find((row) => row.windowSize === 5)!; const side = (row: FormWindow) => ({ matches: row.matches, won: row.won, drawn: row.drawn, lost: row.lost, winRate: row.matches ? Number((row.won / row.matches * 100).toFixed(1)) : null, goalsFor: row.goalsFor, goalsAgainst: row.goalsAgainst }); const hs = side(h), as = side(a); const difference = !hs.matches || !as.matches ? "双方历史样本不完整" : hs.winRate! > as.winRate! ? `主队近5场胜率高出 ${(hs.winRate! - as.winRate!).toFixed(1)} 个百分点` : hs.winRate! < as.winRate! ? `客队近5场胜率高出 ${(as.winRate! - hs.winRate!).toFixed(1)} 个百分点` : "双方近5场胜率相同"; return { home: hs, away: as, difference }; }
  private async headToHead(homeTeamId: number, awayTeamId: number) { const rows = await this.prisma.match.findMany({ where: { status: "FINISHED", OR: [{ homeTeamId, awayTeamId }, { homeTeamId: awayTeamId, awayTeamId: homeTeamId }] }, orderBy: { matchTimeUTC: "desc" }, take: 5 }); let won = 0, drawn = 0, lost = 0, goalsFor = 0, goalsAgainst = 0; for (const row of rows) { const homeSide = row.homeTeamId === homeTeamId, gf = homeSide ? row.homeScore : row.awayScore, ga = homeSide ? row.awayScore : row.homeScore; goalsFor += gf; goalsAgainst += ga; if (gf > ga) won++; else if (gf === ga) drawn++; else lost++; } return { available: rows.length > 0, sample: rows.length, won, drawn, lost, goalsFor, goalsAgainst, message: rows.length < 2 ? "历史交锋数据不足" : null }; }
  private confidence(home: FormWindow[], away: FormWindow[], odds: boolean, h2h: number, risk: string) { const rows = [...home, ...away], complete = rows.filter((row) => row.matches > 0).length / 4, historical = Math.min(1, rows.reduce((sum, row) => sum + Math.min(row.matches, row.windowSize), 0) / 30), oddsPart = odds ? 1 : 0, other = risk === "UNKNOWN" ? 0 : 1; const score = Math.round(complete * 40 + historical * 30 + oddsPart * 20 + other * 10); return { score, max: 100, label: "AI分析可信度", predictionProbability: false, breakdown: { dataCompleteness: Math.round(complete * 40), historicalSample: Math.round(historical * 30), oddsInformation: odds ? 20 : 0, other: other * 10, h2hSample: h2h } }; }
  private advantages(comparison: any, trend: any) { const items: string[] = []; if (comparison.home.matches) items.push(`主队近5场胜率 ${comparison.home.winRate}%`); if (comparison.home.goalsFor > comparison.home.goalsAgainst) items.push("主队近期进球数高于失球数"); if (comparison.away.matches && comparison.away.goalsAgainst > comparison.away.goalsFor) items.push("客队近期失球数高于进球数"); if (trend.available && trend.markets.some((market: any) => market.selections.some((item: any) => item.selectionKey === "HOME" && item.direction === "DOWN"))) items.push("主胜赔率出现真实下降"); if (!items.length) items.push("现有数据尚未形成明确优势信号"); return items.slice(0, 5); }
  private risks(comparison: any, trend: any, risk: string, oddsSource: string | null) { const items: string[] = []; if (!comparison.away.matches || comparison.away.matches < 3) items.push("客队近期样本较少，状态判断有限"); if (comparison.home.goalsAgainst > comparison.home.goalsFor) items.push("主队近期失球数高于进球数"); if (risk === "HIGH") items.push("既有风险模型判定为高风险"); else if (risk === "MEDIUM") items.push("既有风险模型判定为中风险"); else if (risk === "UNKNOWN") items.push("既有风险结果尚未生成"); if (oddsSource !== "JC") items.push("缺少竞彩官方赔率，盘口判断受限"); else if (trend.markets.every((market: any) => market.singlePoint)) items.push("赔率仅有单点数据，无法判断真实变化"); return items.slice(0, 5); }
  private selectionName(key: string) { return ({ HOME: "主胜", DRAW: "平局", AWAY: "客胜" } as Record<string, string>)[key] ?? key; }
}
