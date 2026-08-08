import { Injectable } from "@nestjs/common";
import type { FootballDataAdapter } from "../providers/football-data.adapter.interface";
import type { MatchDTO, NewsDTO, OddsDTO, TeamDTO } from "../normalized";

type RawTeam = { team_name: string; nation: string; rank?: number; badge?: string };
type RawMatch = { fixture_id: string; competition: string; kickoff: string; state: MatchDTO["status"]; clock?: number | null; score_home?: number; score_away?: number; home: RawTeam; away: RawTeam };
type RawOdds = { fixture_id: string; market_code: OddsDTO["market"]; bookmaker: string; handicap?: number; price_home: number; price_draw?: number; price_away: number };
type RawNews = { fixture_id: string; category: NewsDTO["type"]; headline: string; body: string; priority: number };

@Injectable()
export class MockFootballAdapter implements FootballDataAdapter {
  normalizeTeam(raw: unknown): TeamDTO { const team = raw as RawTeam; return { name: team.team_name, teamName: team.team_name, teamNameEn: team.team_name, country: team.nation, ranking: team.rank, logo: team.badge, logoUrl: team.badge }; }
  normalizeMatch(raw: unknown): MatchDTO { const item = raw as RawMatch; return { id: item.fixture_id, league: item.competition, homeTeam: this.normalizeTeam(item.home), awayTeam: this.normalizeTeam(item.away), startTime: new Date(item.kickoff), status: item.state, minute: item.clock, homeScore: item.score_home ?? 0, awayScore: item.score_away ?? 0 }; }
  normalizeOdds(raw: unknown): OddsDTO { const item = raw as RawOdds; return { matchId: item.fixture_id, market: item.market_code, company: item.bookmaker, line: item.handicap, homeOdds: item.price_home, drawOdds: item.price_draw, awayOdds: item.price_away }; }
  normalizeNews(raw: unknown): NewsDTO { const item = raw as RawNews; return { matchId: item.fixture_id, type: item.category, title: item.headline, content: item.body, importance: item.priority }; }
}
