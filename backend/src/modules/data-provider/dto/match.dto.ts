import type { TeamDTO } from "./team.dto";

export type MatchDTO = {
  id: string;
  league: string;
  leagueId?: number;
  country?: string;
  homeTeam: TeamDTO;
  awayTeam: TeamDTO;
  startTime: Date;
  status: "SCHEDULED" | "LIVE" | "FINISHED" | "POSTPONED" | "CANCELLED";
  statusDetail?: string;
  minute?: number | null;
  homeScore?: number;
  awayScore?: number;
  halftimeHomeScore?: number | null;
  halftimeAwayScore?: number | null;
  extraTimeHomeScore?: number | null;
  extraTimeAwayScore?: number | null;
  penaltyHomeScore?: number | null;
  penaltyAwayScore?: number | null;
  score?: { home: number; away: number };
  odds?: unknown[];
  statistics?: unknown[];
  leagueNameZh?: string;
  homeTeamNameZh?: string;
  awayTeamNameZh?: string;
};
