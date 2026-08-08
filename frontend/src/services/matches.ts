import type { MatchDetailData, MarketRow, TrendChart } from "@/components/match-detail/types";
import type { LeagueCategory, MatchListItem, MatchStatus, RiskLevel, TrendDirection } from "@/components/match/types";
import { http } from "@/services/http";

type TeamApi = { id: number; name: string; logo: string | null; logoUrl?: string | null; country: string; ranking: number | null };
type OddsApi = { id?: number; type: string; company: string; home: number; draw: number | null; away: number; createdAt: string };
type HandicapApi = { id?: number; market: string; line: number; homeOdds: number; awayOdds: number; changeType: string; createdAt?: string };
export type MatchApi = { id: number; league: string; leagueId: number | null; competitionId: number | null; competitionCategory: string; competitionNameZh: string; homeTeam: TeamApi; awayTeam: TeamApi; matchTimeUTC: string; matchTimeBeijing: string; status: string; statusLabel?: string; statusDetail?: string | null; lastLiveSyncAt?: string | null; dataFreshness?: "LIVE" | "STALE" | "CACHE" | "UNKNOWN"; homeScore: number; awayScore: number; minute: number | null; aiScore: number; recommendation: string; confidence: number | null; risk: string; handicap: HandicapApi | null; odds: OddsApi | null; isJczq: boolean; isBjd: boolean; jczqType: string | null; isRealData: boolean };
type TodayMatchesResponse = { success: boolean; message?: string; range?: { jingCaiDate?: string }; data: MatchApi[] };
export type MatchDetailApi = MatchApi & { oddsHistory: OddsApi[]; handicapHistory: HandicapApi[]; aiAnalysis: { score: number; recommendation: string; confidence: number; risk: string; reason: string } | null; news: Array<{ type: string; title: string; content: string; importance: number }>; riskWarnings: Array<{ type: string; title: string; content: string; importance: number }> };
export type OddsHistoryApi = { id: number; time: string; market: string; marketType: "EUROPEAN_ODDS" | "ASIAN_HANDICAP" | "OVER_UNDER" | "RESULT"; company: string; line: string | null; lineValue: number | null; homeOdds: number; drawOdds: number | null; awayOdds: number; createdAt: string };

const status = (value: string): MatchStatus => value === "LIVE" ? "live" : value === "FINISHED" ? "finished" : "upcoming";
const risk = (value: string): RiskLevel => value === "HIGH" ? "high" : value === "LOW" ? "low" : "medium";
const riskZh = (value: string): "低" | "中" | "高" => value === "HIGH" ? "高" : value === "LOW" ? "低" : "中";
const trend = (value?: string): TrendDirection => value === "DOWN" ? "down" : value === "UP" ? "up" : "stable";
const category = (league: string): LeagueCategory => league.includes("欧冠") ? "champions" : league.includes("亚洲") ? "asia" : ["英格兰", "西班牙", "德国", "意大利", "法国"].some((name) => league.includes(name)) ? "top" : "other";
const shortLeague = (league: string) => league.replace("英格兰超级联赛", "英超").replace("西班牙甲级联赛", "西甲").replace("德国甲级联赛", "德甲");
const line = (item: HandicapApi | null) => item ? `${item.market === "TOTALS" ? "大小 " : item.line < 0 ? "主 " : "客 +"}${item.line}` : "暂无";
const labels = (length: number) => length > 1 ? Array.from({ length }, (_, index) => `节点${index + 1}`) : ["初始", "当前"];
const ensure = (values: number[]) => values.length > 1 ? values : values.length ? [values[0], values[0]] : [0, 0];

export const toMatchListItem = (item: MatchApi): MatchListItem => ({
  id: item.id,
  league: shortLeague(item.league),
  leagueId: item.leagueId,
  competitionId: item.competitionId ?? item.leagueId,
  competitionCategory: item.competitionCategory ?? item.league,
  leagueCategory: category(item.league),
  time: item.matchTimeBeijing?.split(" ").at(-1) ?? "--:--",
  minute: item.minute ? `${item.minute}'` : undefined,
  home: item.homeTeam.name,
  away: item.awayTeam.name,
  homeLogo: item.homeTeam.logoUrl ?? item.homeTeam.logo ?? undefined,
  awayLogo: item.awayTeam.logoUrl ?? item.awayTeam.logo ?? undefined,
  score: item.status === "SCHEDULED" ? undefined : `${item.homeScore} : ${item.awayScore}`,
  aiScore: item.aiScore,
  recommendation: item.recommendation,
  handicap: line(item.handicap),
  euroOdds: item.odds ? `${item.odds.home} / ${item.odds.draw ?? "—"} / ${item.odds.away}` : undefined,
  trend: trend(item.handicap?.changeType),
  risk: risk(item.risk),
  status: status(item.status),
  hot: item.aiScore >= 85,
  featured: item.aiScore >= 90,
  isJczq: item.isJczq,
  isBjd: item.isBjd,
  jczqType: item.jczqType ?? undefined,
  isRealData: item.isRealData,
});

async function getMatchList(endpoint: "/matches/today" | "/matches/jingcai" | "/matches/beidan", date?: string) {
  try {
    const { data } = await http.get<TodayMatchesResponse>(endpoint, { params: date ? { date } : undefined });
    if (!data.success) throw new Error(data.message || "暂无实时赛事数据");
    return { matches: data.data.map(toMatchListItem), jingCaiDate: data.range?.jingCaiDate ?? date ?? "" };
  } catch (error) {
    if (error instanceof Error && !/Network Error|ECONN|timeout/i.test(error.message)) throw error;
    throw new Error("赛事服务暂时不可用，请稍后重试");
  }
}

export function getMatches(date?: string) { return getMatchList("/matches/today", date); }
export function getJingcaiMatches(date: string) { return getMatchList("/matches/jingcai", date); }
export function getBeidanMatches(date: string) { return getMatchList("/matches/beidan", date); }

export async function getOddsHistory(id: string) {
  const { data } = await http.get<OddsHistoryApi[]>(`/matches/${id}/odds-history`);
  return data;
}

export async function getMatch(id: string) {
  const { data } = await http.get<MatchDetailApi>(`/matches/${id}`);
  const analysis = data.aiAnalysis;
  const european = data.oddsHistory.filter((item) => item.type === "EUROPEAN" || item.type === "THREE_WAY");
  const asian = data.handicapHistory.filter((item) => item.market === "ASIAN_HANDICAP");
  const totals = data.handicapHistory.filter((item) => item.market === "TOTALS");
  const latestAsian = asian.at(-1) ?? null;
  const match: MatchDetailData = {
    id: data.id, league: data.league, venue: `${data.homeTeam.country} · 数据终端`, home: data.homeTeam.name, away: data.awayTeam.name,
    homeEn: `世界排名 ${data.homeTeam.ranking ?? "—"}`, awayEn: `世界排名 ${data.awayTeam.ranking ?? "—"}`,
    score: `${data.homeScore} : ${data.awayScore}`, minute: data.minute ? `${data.minute}'` : "", live: data.status === "LIVE" && data.dataFreshness === "LIVE", statusLabel: data.statusLabel ?? (data.status === "LIVE" ? "进行中" : data.status === "FINISHED" ? "完场" : "未开始"), dataFreshness: data.dataFreshness ?? "UNKNOWN",
    aiScore: analysis?.score ?? data.aiScore, risk: riskZh(analysis?.risk ?? data.risk), confidence: analysis?.confidence ?? data.confidence ?? 0,
    recommendation: analysis?.recommendation ?? data.recommendation, reason: analysis?.reason ?? "暂无AI分析", currentHandicap: line(latestAsian),
    homeRanking: data.homeTeam.ranking, awayRanking: data.awayTeam.ranking, news: data.news,
  };
  const direction = (value?: string): "up" | "down" | "flat" => value === "UP" ? "up" : value === "DOWN" ? "down" : "flat";
  const changeLabel = (value?: string) => value === "UP" ? "升盘" : value === "DOWN" ? "降盘" : "稳定";
  const marketRows: MarketRow[] = [
    { market: "亚洲盘", opening: asian[0] ? `${asian[0].line} / ${asian[0].homeOdds}` : "暂无", current: latestAsian ? `${latestAsian.line} / ${latestAsian.homeOdds}` : "暂无", change: changeLabel(latestAsian?.changeType), direction: direction(latestAsian?.changeType) },
    { market: "欧洲赔率", opening: european[0] ? `${european[0].home} / ${european[0].draw ?? "—"} / ${european[0].away}` : "暂无", current: european.at(-1) ? `${european.at(-1)!.home} / ${european.at(-1)!.draw ?? "—"} / ${european.at(-1)!.away}` : "暂无", change: european.length > 1 ? "赔率变化" : "数据稳定", direction: european.length > 1 ? "down" : "flat" },
    { market: "大小球", opening: totals[0] ? `${totals[0].line} / ${totals[0].homeOdds}` : "暂无", current: totals.at(-1) ? `${totals.at(-1)!.line} / ${totals.at(-1)!.homeOdds}` : "暂无", change: changeLabel(totals.at(-1)?.changeType), direction: direction(totals.at(-1)?.changeType) },
  ];
  const charts: TrendChart[] = [
    { id: "european", label: "欧赔走势", code: "European Odds", labels: labels(european.length), series: [{ name: "主胜", data: ensure(european.map((x) => x.home)), color: "#22d3ee" }, { name: "平局", data: ensure(european.map((x) => x.draw ?? 0)), color: "#f59e0b" }, { name: "客胜", data: ensure(european.map((x) => x.away)), color: "#818cf8" }] },
    { id: "asian", label: "亚盘走势", code: "Asian Handicap", labels: labels(asian.length), series: [{ name: "主队水位", data: ensure(asian.map((x) => x.homeOdds)), color: "#34d399" }, { name: "客队水位", data: ensure(asian.map((x) => x.awayOdds)), color: "#fb7185" }] },
    { id: "total", label: "大小球走势", code: "Over / Under", labels: labels(totals.length), series: [{ name: "大球水位", data: ensure(totals.map((x) => x.homeOdds)), color: "#22d3ee" }, { name: "小球水位", data: ensure(totals.map((x) => x.awayOdds)), color: "#a78bfa" }] },
  ];
  return { match, marketRows, charts, riskWarnings: data.riskWarnings };
}
