import { Injectable } from "@nestjs/common";
@Injectable()
export class MatchAIFormatter {
  format(match: { id: number; league: string; leagueNameZh: string | null; competitionNameZh: string | null; homeTeamNameZh: string | null; awayTeamNameZh: string | null; homeTeam: { id: number; name: string }; awayTeam: { id: number; name: string } }) {
    return {
      matchId: match.id,
      leagueNameZh: this.safe(match.competitionNameZh ?? match.leagueNameZh, match.league),
      homeTeamNameZh: this.safe(match.homeTeamNameZh, match.homeTeam.name),
      awayTeamNameZh: this.safe(match.awayTeamNameZh, match.awayTeam.name),
    };
  }
  private safe(chineseName: string | null, originalName: string) {
    return chineseName?.trim() || originalName?.trim() || "未知球队";
  }
}
