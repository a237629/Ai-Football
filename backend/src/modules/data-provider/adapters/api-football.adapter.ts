import { Injectable } from "@nestjs/common";
import type { FootballDataAdapter } from "../providers/football-data.adapter.interface";
import type { MatchDTO, NewsDTO, OddsDTO, TeamDTO } from "../normalized";
import { MatchStatusMapper } from "../status/match-status.mapper";
import type { PlayerAvailabilityDTO, StandingDTO } from "../dto/team-intelligence.dto";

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
  normalizeStanding(raw: unknown): StandingDTO {
    const item = raw as any;
    const all = item.all ?? {};
    return {
      leagueId: Number(item.leagueId),
      season: Number(item.season),
      providerTeamId: String(item.team?.id ?? ""),
      teamName: String(item.team?.name ?? ""),
      teamLogo: item.team?.logo ?? null,
      rank: Number(item.rank ?? 0),
      points: Number(item.points ?? 0),
      played: Number(all.played ?? 0),
      won: Number(all.win ?? 0),
      drawn: Number(all.draw ?? 0),
      lost: Number(all.lose ?? 0),
      goalsFor: Number(all.goals?.for ?? 0),
      goalsAgainst: Number(all.goals?.against ?? 0),
      goalDifference: Number(item.goalsDiff ?? Number(all.goals?.for ?? 0) - Number(all.goals?.against ?? 0)),
      form: item.form == null ? null : String(item.form),
      group: String(item.group ?? ""),
      sourceUpdatedAt: item.update ? new Date(item.update) : null,
    };
  }
  normalizeAvailability(raw: unknown): PlayerAvailabilityDTO {
    const item = raw as any;
    const explicitType = String(item.player?.type ?? "");
    const type: PlayerAvailabilityDTO["type"] = /suspension|suspended/i.test(explicitType)
      ? "SUSPENSION"
      : /injury|injured/i.test(explicitType)
        ? "INJURY"
        : "UNKNOWN";
    return {
      fixtureId: String(item.fixture?.id ?? ""),
      providerTeamId: String(item.team?.id ?? ""),
      teamName: String(item.team?.name ?? ""),
      playerId: String(item.player?.id ?? ""),
      playerName: String(item.player?.name ?? ""),
      type,
      reason: item.player?.reason == null ? null : String(item.player.reason),
      status: explicitType || null,
      sourceUpdatedAt: item.update ? new Date(item.update) : null,
    };
  }
  private score(value: unknown) { return value == null ? null : Number(value); }
  private line(value?: string) { const match = String(value ?? "").match(/[+-]?\d+(?:\.\d+)?/); return match ? Number(match[0]) : undefined; }
}
