import type { MatchDetailData } from "@/components/match-detail/types";
import type { LeagueCategory, MatchListItem, MatchStatus, RiskLevel } from "@/components/match/types";
import { http } from "@/services/http";

type TeamApi = { id: number; name: string; nameZh?: string; logo: string | null; logoUrl?: string | null; country: string; ranking: number | null };
type OddsApi = { id?: number; type: string; company: string; home: number; draw: number | null; away: number; createdAt: string };
type HandicapApi = { id?: number; market: string; line: number; homeOdds: number; awayOdds: number; changeType: string; createdAt?: string };
export type MatchApi = { id: number; matchId?: number; fixtureId?: string | null; league: string; leagueName?: string; leagueNameZh?: string; leagueLogo?: string | null; leagueId: number | null; competitionId: number | null; competitionCategory: string; competitionNameZh: string; homeTeam: TeamApi; awayTeam: TeamApi; homeTeamLogo?: string | null; awayTeamLogo?: string | null; matchTimeUTC: string; matchTimeBeijing: string; kickoffTimeBeijing?: string; status: string; statusLabel?: string; statusDisplay?: string; statusDetail?: string | null; lastLiveSyncAt?: string | null; dataFreshness?: "LIVE" | "STALE" | "CACHE" | "UNKNOWN"; homeScore: number; awayScore: number; minute: number | null; aiScore: number; recommendation: string; confidence: number | null; risk: string; handicap: HandicapApi | null; odds: OddsApi | null; isJczq: boolean; isBjd: boolean; jingcaiCode?: string | null; beidanCode?: string | null; officialMarkets?: Array<"JINGCAI" | "BEIDAN">; officialCodes?: { JINGCAI?: string; BEIDAN?: string }; jczqType: string | null; isRealData: boolean };
type IntelligenceApi = MatchDetailData["teamIntelligence"];
export type MatchDetailApi = MatchApi & { aggregatedMatchId?: number; providerFixtureId?: string | null; displayCode?: string; lotteryCodes?: Array<{ type: "JC" | "BD"; code: string }>; oddsSource?: "JC" | "BD" | null; oddsAvailable?: boolean; sportteryOdds?: Array<{ marketKey: string; label: string; lineValue: number | null; capturedAt: string; selections: Array<{ selectionKey: string; odds: number | null }> }>; oddsHistory: OddsApi[]; handicapHistory: HandicapApi[]; aiAnalysis: { score: number; recommendation: string; confidence: number; risk: string; reason: string } | null; news: Array<{ type: string; title: string; content: string; importance: number }>; riskWarnings: Array<{ type: string; title: string; content: string; importance: number }>; teamIntelligence: IntelligenceApi };
export type OddsHistoryApi = { id: number; time: string; market: string; marketType: "EUROPEAN_ODDS" | "ASIAN_HANDICAP" | "OVER_UNDER" | "RESULT"; company: string; line: string | null; lineValue: number | null; homeOdds: number; drawOdds: number | null; awayOdds: number; createdAt: string };

type OfficialListItemApi = {
  displayId: string; aggregateId: string; detailMatchId: number; aggregatedMatchId: number | null; matchId: number; officialEntryIds: number[]; fixtureId: string | null;
  lotteryCodes: Array<{ type: "JC" | "BD"; code: string }>; marketTypes: Array<"JC" | "BD">; displayCode: string;
  league: { id: number | null; nameZh: string; logo?: string | null };
  homeTeam: { id: number | null; nameZh: string; logo: string | null; logoStatus?: "REAL" | "FALLBACK" };
  awayTeam: { id: number | null; nameZh: string; logo: string | null; logoStatus?: "REAL" | "FALLBACK" };
  kickoffTimeBeijing: string; kickoffTimeUtc: string; status: string; statusDisplay: string; minute: number | null;
  score: { home: number; away: number } | null; markets: { jingcai: boolean; beidan: boolean };
  officialNumbers: { jingcai?: string; beidan?: string }; matched: boolean; dataFreshness: "LIVE" | "STALE" | "CACHE" | "UNKNOWN";
  dataAvailability: { live: boolean; odds: boolean; sporttery?: boolean; bookmaker?: boolean; ai: boolean };
  ai: { score: number; recommendation: string; confidence: number; risk: string } | null;
};
export type MatchListStats = { jingcaiCount: number; beidanCount: number; unionCount: number; overlapCount: number; matchedCount: number; unmatchedCount: number; liveCount: number; scheduledCount: number; activeCount: number };
export type BusinessDayDataState = "DATA_INITIALIZING" | "READY" | "NO_OFFICIAL_MARKETS" | "SOURCE_ERROR";
type TodayMatchesResponse = { success: boolean; message?: string; range?: { jingCaiDate?: string }; dataState: BusinessDayDataState; bootstrapStatus: string; matchCoverage: { officialUniqueMatches: number; matchedUniqueMatches: number; unmatchedEntries: number; matchRate: number; uniqueMatchRate: number }; matchQuality: "FULL" | "PARTIAL" | "NONE"; stats: MatchListStats; data: OfficialListItemApi[] };

const status = (value: string): MatchStatus => value === "LIVE" ? "live" : value === "FINISHED" ? "finished" : value === "MATCHING" ? "matching" : "upcoming";
const risk = (value: string): RiskLevel => value === "HIGH" ? "high" : value === "LOW" ? "low" : "medium";
const category = (league: string): LeagueCategory => league.includes("欧冠") ? "champions" : league.includes("亚洲") ? "asia" : "other";
const displayStatus = (value: string): MatchListItem["displayStatus"] => ({ HALFTIME: "halftime", DATA_DELAYED: "delayed", STATUS_PENDING: "pending", STATUS_STALE_AFTER_KICKOFF: "stale-after-kickoff", CACHE: "cache", MATCHING: "matching", LIVE: "live", FINISHED: "finished", SCHEDULED: "upcoming" } as const)[value] ?? "upcoming";

export function toMatchListItem(item: OfficialListItemApi | MatchApi): MatchListItem {
  if (!("displayId" in item)) return {
    id: item.id, matchId: item.id, league: item.league, leagueId: item.leagueId, competitionId: item.competitionId ?? item.leagueId,
    competitionCategory: item.competitionCategory ?? item.league, leagueCategory: category(item.league),
    kickoffTimeUtc: item.matchTimeUTC, time: item.matchTimeBeijing?.split(" ").at(-1) ?? "--:--", minute: item.minute ? `${item.minute}'` : undefined,
    home: item.homeTeam.name, away: item.awayTeam.name, homeLogo: item.homeTeam.logoUrl ?? item.homeTeam.logo ?? undefined, awayLogo: item.awayTeam.logoUrl ?? item.awayTeam.logo ?? undefined,
    score: item.status === "SCHEDULED" ? undefined : `${item.homeScore} : ${item.awayScore}`, aiScore: null, recommendation: "暂不可用", trend: "stable", risk: risk(item.risk),
    status: status(item.status), isJczq: item.isJczq, isBjd: item.isBjd, jingcaiCode: item.jingcaiCode ?? undefined, beidanCode: item.beidanCode ?? undefined,
    matched: true, dataFreshness: item.dataFreshness, isRealData: item.isRealData,
  };
  return {
  id: item.displayId, displayId: item.displayId, aggregateId: item.aggregateId, detailMatchId: item.detailMatchId, aggregatedMatchId: item.aggregatedMatchId, matchId: item.detailMatchId, officialEntryIds: item.officialEntryIds, fixtureId: item.fixtureId, lotteryCodes: item.lotteryCodes, marketTypes: item.marketTypes, displayCode: item.displayCode,
  league: item.league.nameZh, leagueLogo: item.league.logo ?? undefined, leagueId: item.league.id, competitionId: item.league.id, competitionCategory: item.league.nameZh, leagueCategory: category(item.league.nameZh),
  kickoffTimeUtc: item.kickoffTimeUtc, time: item.kickoffTimeBeijing.split(" ").at(-1) ?? "--:--", minute: item.minute ? `${item.minute}'` : undefined,
  home: item.homeTeam.nameZh, away: item.awayTeam.nameZh, homeLogo: item.homeTeam.logo ?? undefined, awayLogo: item.awayTeam.logo ?? undefined, homeLogoStatus: item.homeTeam.logoStatus, awayLogoStatus: item.awayTeam.logoStatus,
  score: item.score ? `${item.score.home} : ${item.score.away}` : undefined,
  aiScore: item.ai?.score ?? null, recommendation: item.ai?.recommendation ?? "暂不可用", trend: "stable", risk: risk(item.ai?.risk ?? "UNKNOWN"),
  status: status(item.status), displayStatus: displayStatus(item.statusDisplay), hot: Boolean(item.ai && item.ai.score >= 85), featured: Boolean(item.ai && item.ai.score >= 90),
  isJczq: item.markets.jingcai, isBjd: item.markets.beidan, jingcaiCode: item.officialNumbers.jingcai, beidanCode: item.officialNumbers.beidan,
  matched: item.matched, dataAvailability: { ...item.dataAvailability, sporttery: Boolean(item.dataAvailability.sporttery), bookmaker: Boolean(item.dataAvailability.bookmaker) }, dataFreshness: item.dataFreshness, isRealData: true,
  };
}

async function getMatchList(endpoint: "/matches/today" | "/matches/jingcai" | "/matches/beidan", date?: string) {
  try {
    const { data } = await http.get<TodayMatchesResponse>(endpoint, { params: date ? { date } : undefined });
    if (!data.success) throw new Error(data.message || "暂无官方赛事数据");
    return { matches: data.data.map(toMatchListItem), stats: data.stats, jingCaiDate: data.range?.jingCaiDate ?? date ?? "", dataState: data.dataState, bootstrapStatus: data.bootstrapStatus, matchCoverage: data.matchCoverage, matchQuality: data.matchQuality };
  } catch (error) {
    if (error instanceof Error && !/Network Error|ECONN|timeout/i.test(error.message)) throw error;
    throw new Error("赛事服务暂时不可用，请稍后重试");
  }
}

export function getMatches(date?: string) { return getMatchList("/matches/today", date); }
export function getJingcaiMatches(date: string) { return getMatchList("/matches/jingcai", date); }
export function getBeidanMatches(date: string) { return getMatchList("/matches/beidan", date); }

// Retained only for an inactive legacy component; the active detail page never calls this endpoint.
export async function getOddsHistory(id: string) { const { data } = await http.get<OddsHistoryApi[]>(`/matches/${id}/odds-history`); return data; }

export async function getMatch(id: string) {
  const { data } = await http.get<MatchDetailApi>(`/matches/${id}`);
  const identity = data as MatchDetailApi & { detailMatchId?: number; aggregateId?: string; resolutionLevel?: "OFFICIAL_ONLY" | "PARTIAL" | "FULL" };
  const lotteryCodes = data.lotteryCodes ?? [
    ...(data.officialCodes?.JINGCAI ? [{ type: "JC" as const, code: data.officialCodes.JINGCAI }] : []),
    ...(data.officialCodes?.BEIDAN ? [{ type: "BD" as const, code: data.officialCodes.BEIDAN }] : []),
  ];
  const match: MatchDetailData = {
    aggregatedMatchId: data.aggregatedMatchId ?? data.matchId ?? data.id,
    detailMatchId: identity.detailMatchId ?? data.aggregatedMatchId ?? data.matchId ?? data.id,
    aggregateId: identity.aggregateId ?? null,
    resolutionLevel: identity.resolutionLevel ?? "FULL",
    displayCode: data.displayCode ?? lotteryCodes.map((item) => `${item.type === "JC" ? "竞彩" : "北单"}${item.code}`).join(" | "),
    lotteryCodes,
    oddsSource: data.oddsSource ?? null,
    oddsAvailable: Boolean(data.oddsAvailable),
    sportteryOdds: data.sportteryOdds ?? [],
    id: data.id, league: data.leagueNameZh ?? data.league, leagueLogo: data.leagueLogo ?? null, leagueId: data.leagueId, venue: "官方赛事 · 本地数据", home: data.homeTeam.nameZh ?? data.homeTeam.name, away: data.awayTeam.nameZh ?? data.awayTeam.name,
    homeLogo: data.homeTeamLogo ?? data.homeTeam.logoUrl ?? data.homeTeam.logo, awayLogo: data.awayTeamLogo ?? data.awayTeam.logoUrl ?? data.awayTeam.logo,
    homeEn: data.homeTeam.ranking == null ? "主队" : `排名 ${data.homeTeam.ranking}`, awayEn: data.awayTeam.ranking == null ? "客队" : `排名 ${data.awayTeam.ranking}`,
    score: data.status === "SCHEDULED" ? "VS" : `${data.homeScore} : ${data.awayScore}`, minute: data.minute ? `${data.minute}'` : "", live: data.status === "LIVE" && data.dataFreshness === "LIVE",
    statusLabel: data.statusLabel ?? (data.status === "LIVE" ? "进行中" : data.status === "FINISHED" ? "已结束" : "未开始"), dataFreshness: data.dataFreshness ?? "UNKNOWN",
    kickoffTimeBeijing: data.kickoffTimeBeijing ?? data.matchTimeBeijing, jingcaiCode: data.officialCodes?.JINGCAI ?? data.jingcaiCode, beidanCode: data.officialCodes?.BEIDAN ?? data.beidanCode, officialMarkets: data.officialMarkets ?? [],
    aiScore: 0, risk: "中", confidence: 0, recommendation: "暂不可用", reason: "本阶段不展示 AI 赔率建议", currentHandicap: "暂无",
    homeRanking: data.homeTeam.ranking, awayRanking: data.awayTeam.ranking, news: data.news, teamIntelligence: data.teamIntelligence,
  };
  return { match, riskWarnings: data.riskWarnings };
}
