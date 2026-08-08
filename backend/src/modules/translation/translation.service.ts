import { Injectable } from "@nestjs/common";
import { LeagueTranslationService } from "./league-translation.service";
import { TeamTranslationService } from "./team-translation.service";
@Injectable()
export class TranslationService {
  constructor(private readonly leagues: LeagueTranslationService, private readonly teams: TeamTranslationService) {}
  translateLeague(originalName: string, leagueId?: number) { return this.leagues.translate(originalName, leagueId); }
  translateTeam(originalName: string, teamId?: string, logoUrl?: string, country?: string) { return this.teams.translate(originalName, teamId, logoUrl, country); }
}
