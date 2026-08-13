import { http } from "@/services/http";

export type OddsUiState = "LOADING" | "READY" | "NO_ODDS_DATA" | "STALE" | "SOURCE_UNKNOWN" | "ERROR";
export type OddsFreshness = "CURRENT" | "STALE" | "UNKNOWN";

export type OddsSelectionV2 = {
  selectionKey: string;
  selectionLabel: string;
  odds: number | null;
  handicap: string | null;
  main: boolean | null;
  suspended: boolean | null;
};

export type OddsSnapshotV2 = {
  snapshotId: string;
  matchId?: number | null;
  fixtureId?: string | null;
  officialMarketEntryId?: number | null;
  officialCode?: string;
  businessDate?: string;
  provider?: string;
  sourceType?: string;
  phase?: string;
  bookmaker?: { id: string; externalBookmakerId: string; name: string; normalizedName: string } | null;
  marketKey: string;
  providerMarketId?: string | null;
  providerMarketName?: string;
  lineKey: string;
  lineValue: number | null;
  lineRaw: string | null;
  capturedAt: string;
  lastSeenAt: string;
  sourceUpdatedAt: string | null;
  sourceUpdateKnown: boolean;
  freshnessStatus: OddsFreshness;
  isFresh: boolean;
  selections: OddsSelectionV2[];
};

export type OddsLatestResponse = {
  status: "OK" | "NO_ODDS_DATA" | "NO_SPORTTERY_ODDS";
  matchId: number;
  sourceType?: string;
  provider?: string;
  phase?: string;
  legacyFallback?: boolean;
  snapshots: OddsSnapshotV2[];
};

export type OddsHistoryResponse = {
  status: "OK" | "NO_ODDS_DATA" | "NO_SPORTTERY_ODDS";
  total: number;
  page: number;
  pageSize: number;
  snapshots: OddsSnapshotV2[];
};

export async function getBookmakerOdds(matchId: string | number) {
  const { data } = await http.get<OddsLatestResponse>(`/matches/${matchId}/odds`, { params: { sourceType: "BOOKMAKER", phase: "PRE_MATCH" } });
  return data;
}

export async function getSportteryOdds(matchId: string | number) {
  const { data } = await http.get<OddsLatestResponse>(`/matches/${matchId}/sporttery-odds`);
  return data;
}

export async function getSportteryOddsHistory(matchId: string | number, input: { marketKey: string; lineKey: string; from: string; to: string }) {
  const { data } = await http.get<OddsHistoryResponse>(`/matches/${matchId}/sporttery-odds/history`, { params: { ...input, page: 1, pageSize: 100 } });
  return data;
}

export async function getBookmakerOddsHistory(matchId: string | number, input: {
  provider: string; bookmaker: string; marketKey: string; selectionKey: string; lineKey: string; from: string; to: string;
}) {
  const { data } = await http.get<OddsHistoryResponse>(`/matches/${matchId}/odds/history`, {
    params: { ...input, sourceType: "BOOKMAKER", phase: "PRE_MATCH", page: 1, pageSize: 100 },
  });
  return data;
}

export function resolveOddsState(response: OddsLatestResponse | null): OddsUiState {
  if (!response || response.status === "NO_ODDS_DATA" || response.status === "NO_SPORTTERY_ODDS" || response.snapshots.length === 0) return "NO_ODDS_DATA";
  if (response.snapshots.every((snapshot) => !snapshot.sourceUpdateKnown)) return "SOURCE_UNKNOWN";
  if (response.snapshots.some((snapshot) => snapshot.freshnessStatus === "STALE")) return "STALE";
  return "READY";
}
