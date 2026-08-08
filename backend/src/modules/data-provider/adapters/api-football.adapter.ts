import { Injectable } from "@nestjs/common";
import type { FootballDataAdapter } from "../providers/football-data.adapter.interface";
import type { MatchDTO, NewsDTO, OddsDTO, TeamDTO } from "../normalized";
import { MatchStatusMapper } from "../status/match-status.mapper";

@Injectable()
export class ApiFootballAdapter implements FootballDataAdapter {
  normalizeTeam(raw: unknown): TeamDTO {
    const item = raw as any; const team = item.team ?? item;
    const teamId = team.id == null ? undefined : String(team.id); const teamName = String(team.name ?? "");
    return { id: teamId, teamId, name: teamName, teamName, teamNameEn: teamName, country: team.country ?? "未知", logo: team.logo, logoUrl: team.logo, ranking: item.ranking ?? undefined };
  }
  normalizeMatch(raw: unknown): MatchDTO {
    const item = raw as any; const mapped = MatchStatusMapper.map(item.fixture?.status?.short);
    const homeScore = Number(item.goals?.home ?? 0); const awayScore = Number(item.goals?.away ?? 0);
    const league = item.league?.name ?? "未知联赛"; const leagueId = item.league?.id == null ? undefined : Number(item.league.id); const country = item.league?.country;
    const homeTeam = this.normalizeTeam(item.teams?.home); const awayTeam = this.normalizeTeam(item.teams?.away);
    return {
      id: String(item.fixture.id), league, leagueId, country, homeTeam, awayTeam,
      startTime: new Date(item.fixture.date), status: mapped.status, statusDetail: mapped.detail,
      minute: item.fixture?.status?.elapsed ?? null, homeScore, awayScore,
      halftimeHomeScore: this.score(item.score?.halftime?.home), halftimeAwayScore: this.score(item.score?.halftime?.away),
      extraTimeHomeScore: this.score(item.score?.extratime?.home), extraTimeAwayScore: this.score(item.score?.extratime?.away),
      penaltyHomeScore: this.score(item.score?.penalty?.home), penaltyAwayScore: this.score(item.score?.penalty?.away),
      score: { home: homeScore, away: awayScore }, odds: item.odds ?? [], statistics: item.statistics ?? [],
      leagueNameZh: league, homeTeamNameZh: homeTeam.name, awayTeamNameZh: awayTeam.name,
    };
  }
  normalizeOdds(raw: unknown): OddsDTO {
    const item = raw as any; const name = String(item.bet?.name ?? ""); const values = item.bet?.values ?? [];
    const home = values.find((value: any) => /^(Home|1)(\s|$)/i.test(value.value)) ?? values[0];
    const draw = values.find((value: any) => /^(Draw|X)$/i.test(value.value));
    const away = values.find((value: any) => /^(Away|2)(\s|$)/i.test(value.value)) ?? values[1];
    const line = this.line(home?.value) ?? this.line(values[0]?.value);
    const market: OddsDTO["market"] = /Asian Handicap/i.test(name) ? "ASIAN_HANDICAP" : /Goals Over\/Under|Over\/Under/i.test(name) ? "OVER_UNDER" : /Match Winner/i.test(name) ? "EUROPEAN_ODDS" : "RESULT";
    return { matchId: String(item.fixtureId), market, company: item.bookmaker ?? "API-Football", line, homeOdds: Number(home?.odd ?? 0), drawOdds: draw ? Number(draw.odd) : undefined, awayOdds: Number(away?.odd ?? 0) };
  }
  normalizeNews(raw: unknown): NewsDTO {
    const item = raw as any;
    return { matchId: String(item.fixture?.id ?? ""), type: "INJURY", title: `${item.player?.name ?? "球员"}伤停`, content: item.player?.reason ?? "API-Football 伤停信息", importance: 3 };
  }
  private score(value: unknown) { return value == null ? null : Number(value); }
  private line(value?: string) { const match = String(value ?? "").match(/[+-]?\d+(?:\.\d+)?/); return match ? Number(match[0]) : undefined; }
}
