import type { MatchDTO, NewsDTO, OddsDTO, TeamDTO } from "../normalized";

export const FOOTBALL_DATA_ADAPTER = "FOOTBALL_DATA_ADAPTER";

export interface FootballDataAdapter {
  normalizeMatch(raw: unknown): MatchDTO;
  normalizeOdds(raw: unknown): OddsDTO;
  normalizeTeam(raw: unknown): TeamDTO;
  normalizeNews(raw: unknown): NewsDTO;
}
