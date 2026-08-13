import type { MatchDTO, NewsDTO, OddsDTO, TeamDTO } from "../normalized";
import type { PlayerAvailabilityDTO, StandingDTO } from "../dto/team-intelligence.dto";

export const FOOTBALL_DATA_ADAPTER = "FOOTBALL_DATA_ADAPTER";

export interface FootballDataAdapter {
  normalizeMatch(raw: unknown): MatchDTO;
  normalizeOdds(raw: unknown): OddsDTO;
  normalizeTeam(raw: unknown): TeamDTO;
  normalizeNews(raw: unknown): NewsDTO;
  normalizeStanding?(raw: unknown): StandingDTO;
  normalizeAvailability?(raw: unknown): PlayerAvailabilityDTO;
}
