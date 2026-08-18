import { http } from "@/services/http";

export type MonitorKind = "european" | "asian" | "totals";
export type MonitorFreshness = "CURRENT" | "STALE" | "UNKNOWN";
export type MonitorSelection = { selectionKey: string; selectionLabel: string; odds: number | null; handicap: string | null; main: boolean | null; suspended: boolean | null };
export type OddsMonitorLine = {
  identityHash: string; snapshotId: string; matchId: number | null; businessDate: string;
  provider: string; marketKey: string; lineKey: string; lineValue: number | null; lineRaw: string | null;
  lineIdentity: "PROVIDER_MAIN" | "PRIMARY_LINE_CANDIDATE"; capturedAt: string; firstCapturedAt: string; lastSeenAt: string; sourceUpdatedAt: string | null;
  freshness: MonitorFreshness; selections: MonitorSelection[]; firstSelections: MonitorSelection[]; change: Record<string, number | null>;
  bookmaker: { id: string; name: string; normalizedName: string; displayName: string; englishName: string };
};
export type OddsMonitorMatch = {
  match: {
    matchId: number | null; businessDate: string;
    league: { id: number | null; nameZh: string; logo: string | null };
    homeTeam: { id: number | null; nameZh: string; logo: string | null };
    awayTeam: { id: number | null; nameZh: string; logo: string | null };
    kickoffTimeUtc: string | null; kickoffTimeBeijing: string | null; status: string;
  };
  officialMarkets: string[];
  officialNumbers: { jingcai?: string; beidan?: string };
  bookmakers: Array<{ bookmaker: OddsMonitorLine["bookmaker"]; freshness: MonitorFreshness; lines: OddsMonitorLine[] }>;
  movementScore: number;
  latestAt: string | null;
  summary: string;
};
export type OddsMonitorResponse = {
  status: "READY" | "NO_ODDS_DATA"; externalApiRequests: 0; businessDate: string; marketKey: string; page: number; pageSize: number; total: number; totalPages: number;
  stats: { current: number; stale: number; unknown: number }; filters: { leagues: string[]; bookmakers: string[] }; data: OddsMonitorMatch[];
};
export type DashboardOddsResponse = {
  status: "READY" | "NO_ODDS_DATA"; externalApiRequests: 0; businessDate: string;
  counts: { european: number; asian: number; totals: number };
  movements: Array<OddsMonitorMatch & { marketKey: "MATCH_WINNER" | "ASIAN_HANDICAP" | "OVER_UNDER" }>;
};
export type MatchOddsMonitorResponse = {
  status: "READY" | "NO_ODDS_DATA"; externalApiRequests: 0; matchId: number;
  markets: { european: OddsMonitorMatch | null; asian: OddsMonitorMatch | null; totals: OddsMonitorMatch | null };
};
export type OddsMonitorFilters = { businessDate?: string; league?: string; bookmaker?: string; freshness?: string; search?: string; matchId?: string; marketIdentity?: string; sort?: string; page?: number; pageSize?: number };

export async function getOddsMonitor(kind: MonitorKind, filters: OddsMonitorFilters) {
  const { data } = await http.get<OddsMonitorResponse>(`/odds-v2/monitor/${kind}`, { params: filters });
  return data;
}
export async function getDashboardOdds(businessDate?: string) {
  const { data } = await http.get<DashboardOddsResponse>("/odds-v2/monitor/dashboard", { params: businessDate ? { businessDate } : undefined });
  return data;
}
export async function getMatchOddsMonitor(matchId: string | number, businessDate?: string) {
  const { data } = await http.get<MatchOddsMonitorResponse>(`/odds-v2/monitor/match/${matchId}`, { params: businessDate ? { businessDate } : undefined });
  return data;
}
