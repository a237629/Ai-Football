import type { StandingRow } from "@/components/match-detail/types";
import { http } from "@/services/http";

export type LeagueStandingsResponse = { status: "OK" | "NO_DATA"; leagueId: number; leagueName?: string; season: number | null; group: string | null; sourceUpdatedAt?: string | null; capturedAt?: string | null; updatedAt?: string | null; freshness: "CURRENT" | "STALE" | "UNKNOWN"; coverage: { providerRows: number; mappedRows: number; unmappedRows: number; coverageRate: number | null; status: "FULL" | "PARTIAL" }; rows: StandingRow[]; externalApiRequests: number };

export async function getLeagueStandings(leagueId: number, season?: number) {
  const { data } = await http.get<LeagueStandingsResponse>(`/league/${leagueId}/standings`, { params: season ? { season } : undefined });
  return data;
}
