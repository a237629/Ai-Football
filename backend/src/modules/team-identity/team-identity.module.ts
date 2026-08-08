import { Module } from "@nestjs/common";
import { LeagueIdentityService } from "./league-identity.service";
import { TeamIdentityService } from "./team-identity.service";

@Module({ providers: [TeamIdentityService, LeagueIdentityService], exports: [TeamIdentityService, LeagueIdentityService] })
export class TeamIdentityModule {}
