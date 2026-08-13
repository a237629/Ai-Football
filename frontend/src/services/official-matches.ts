import type { LeagueCategory, MatchListItem, MatchStatus, RiskLevel, TrendDirection } from "@/components/match/types";
import { http } from "@/services/http";

type OfficialMatchApi = {
  displayId: string;
  businessDate: string;
  officialEntryIds: number[];
  matchId: number | null;
  fixtureId: string | null;
  providerFixtureId: string | null;
  lotteryCodes: Array<{ type: "JC" | "BD"; code: string }>;
  displayCode: string;
  oddsSource: "JC" | null;
  oddsAvailable: boolean;
  logoStatus: "REAL" | "FALLBACK";
  league: { id: number | null; nameZh: string; logo: string | null };
  homeTeam: { id: number | null; nameZh: string; logo: string | null; logoStatus: "REAL" | "FALLBACK" };
  awayTeam: { id: number | null; nameZh: string; logo: string | null; logoStatus: "REAL" | "FALLBACK" };
  kickoffTimeBeijing: string;
  kickoffTimeUtc: string;
  status: "SCHEDULED" | "LIVE" | "FINISHED" | "POSTPONED" | "CANCELLED" | "MATCHING";
  statusDetail: string | null;
  statusDisplay: "SCHEDULED" | "LIVE" | "HALFTIME" | "FINISHED" | "POSTPONED" | "CANCELLED" | "MATCHING" | "DATA_DELAYED" | "STATUS_PENDING" | "STATUS_STALE_AFTER_KICKOFF" | "CACHE";
  minute: number | null;
  score: { home: number; away: number } | null;
  markets: { jingcai: boolean; beidan: boolean };
  officialNumbers: { jingcai?: string; beidan?: string };
  matched: boolean;
  matchConfidence: number | null;
  lastLiveSyncAt: string | null;
  dataFreshness: "LIVE" | "STALE" | "CACHE" | "UNKNOWN";
  dataAvailability: { live: boolean; odds: boolean; sporttery: boolean; bookmaker: boolean; ai: boolean };
  sportteryOdds: Array<{ marketKey: string; label: string; lineValue: number | null; capturedAt: string; selections: Array<{ selectionKey: string; odds: number | null }> }>;
  ai: { score: number; recommendation: string; confidence: number; risk: string } | null;
  handicap: { market: string; line: number; homeOdds: number; awayOdds: number; changeType: string } | null;
  odds: { type: string; company: string; home: number; draw: number | null; away: number; createdAt: string } | null;
};

export type OfficialMarketStats = {
  snapshotTotal: number;
  scheduled: number;
  live: number;
  finished: number;
  active: number;
  currentOfficialFeedCount: number | null;
};

export type OfficialMatchStats = {
  jingcaiCount: number;
  beidanCount: number;
  unionCount: number;
  overlapCount: number;
  matchedCount: number;
  unmatchedCount: number;
  officialSnapshotCount: number;
  scheduledCount: number;
  liveCount: number;
  finishedCount: number;
  activeCount: number;
  jingcai: OfficialMarketStats;
  beidan: OfficialMarketStats;
  unionSnapshotTotal: number;
  unionActiveTotal: number;
};

export type BusinessDayDataState = "DATA_INITIALIZING" | "READY" | "NO_OFFICIAL_MARKETS" | "SOURCE_ERROR";

type Response = {
  success: boolean;
  message?: string;
  range?: { jingCaiDate?: string };
  dataState: BusinessDayDataState;
  bootstrapStatus: string;
  matchCoverage: { officialUniqueMatches: number; matchedUniqueMatches: number; unmatchedEntries: number; matchRate: number; uniqueMatchRate: number };
  matchQuality: "FULL" | "PARTIAL" | "NONE";
  stats: OfficialMatchStats;
  data: OfficialMatchApi[];
};

export type OfficialMatchEndpoint = "/matches/today" | "/matches/jingcai" | "/matches/beidan" | "/matches/history" | "/matches/live";

const category = (league: string): LeagueCategory => league.includes("欧冠") ? "champions" : league.includes("亚洲") ? "asia" : "other";
const status = (value: OfficialMatchApi["status"]): MatchStatus => value === "LIVE" ? "live" : ["FINISHED", "POSTPONED", "CANCELLED"].includes(value) ? "finished" : value === "MATCHING" ? "matching" : "upcoming";
const displayStatus = (value: OfficialMatchApi["statusDisplay"]) => ({ SCHEDULED: "upcoming", LIVE: "live", HALFTIME: "halftime", FINISHED: "finished", POSTPONED: "finished", CANCELLED: "finished", MATCHING: "matching", DATA_DELAYED: "delayed", STATUS_PENDING: "pending", STATUS_STALE_AFTER_KICKOFF: "stale-after-kickoff", CACHE: "cache" } as const)[value];
const risk = (value?: string): RiskLevel => value === "HIGH" ? "high" : value === "LOW" ? "low" : "medium";
const trend = (value?: string): TrendDirection => value === "DOWN" ? "down" : value === "UP" ? "up" : "stable";
const handicap = (item: OfficialMatchApi["handicap"]) => item ? `${item.market === "TOTALS" ? "大小 " : item.line < 0 ? "主 " : "客 +"}${item.line}` : undefined;

function toListItem(item: OfficialMatchApi): MatchListItem {
  return {
    id: item.matchId ?? item.displayId,
    displayId: item.displayId,
    matchId: item.matchId,
    officialEntryIds: item.officialEntryIds,
    fixtureId: item.fixtureId,
    providerFixtureId: item.providerFixtureId,
    lotteryCodes: item.lotteryCodes,
    displayCode: item.displayCode,
    oddsSource: item.oddsSource,
    oddsAvailable: item.oddsAvailable,
    logoStatus: item.logoStatus,
    homeLogoStatus: item.homeTeam.logoStatus,
    awayLogoStatus: item.awayTeam.logoStatus,
    league: item.league.nameZh,
    leagueLogo: item.league.logo ?? undefined,
    leagueId: item.league.id,
    competitionId: item.league.id,
    competitionCategory: item.league.nameZh,
    leagueCategory: category(item.league.nameZh),
    kickoffTimeUtc: item.kickoffTimeUtc,
    time: item.kickoffTimeBeijing.split(" ").at(-1) ?? "--:--",
    minute: item.minute == null ? undefined : `${item.minute}'`,
    home: item.homeTeam.nameZh,
    away: item.awayTeam.nameZh,
    homeLogo: item.homeTeam.logo ?? undefined,
    awayLogo: item.awayTeam.logo ?? undefined,
    score: item.score ? `${item.score.home} : ${item.score.away}` : undefined,
    aiScore: item.ai?.score ?? null,
    recommendation: item.ai?.recommendation ?? (item.matched ? "暂无AI分析" : "暂不可用"),
    handicap: handicap(item.handicap),
    euroOdds: item.odds ? `${item.odds.home} / ${item.odds.draw ?? "--"} / ${item.odds.away}` : undefined,
    trend: trend(item.handicap?.changeType),
    risk: risk(item.ai?.risk),
    status: status(item.status),
    displayStatus: displayStatus(item.statusDisplay),
    hot: (item.ai?.score ?? 0) >= 85,
    featured: (item.ai?.score ?? 0) >= 90,
    isJczq: item.markets.jingcai,
    isBjd: item.markets.beidan,
    jingcaiCode: item.officialNumbers.jingcai,
    beidanCode: item.officialNumbers.beidan,
    matched: item.matched,
    dataAvailability: item.dataAvailability,
    sportteryOdds: item.sportteryOdds,
    dataFreshness: item.dataFreshness,
    lastLiveSyncAt: item.lastLiveSyncAt,
    isRealData: item.matched,
  };
}

export async function getOfficialMatches(endpoint: OfficialMatchEndpoint, date?: string) {
  const { data } = await http.get<Response>(endpoint, { params: date ? { date } : undefined });
  if (!data.success) throw new Error(data.message || "赛事数据暂时不可用");
  return { matches: data.data.map(toListItem), stats: data.stats, businessDate: data.range?.jingCaiDate ?? date ?? "", dataState: data.dataState, bootstrapStatus: data.bootstrapStatus, matchCoverage: data.matchCoverage, matchQuality: data.matchQuality };
}
