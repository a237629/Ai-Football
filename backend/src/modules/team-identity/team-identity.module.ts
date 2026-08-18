import { Module } from "@nestjs/common";
import { LeagueIdentityService } from "./league-identity.service";
import { TeamIdentityService } from "./team-identity.service";
import { TeamAssetResolver } from "./team-asset-resolver.service";
import { OfficialTeamIdentityResolver } from "./official-team-identity-resolver.service";
import { TeamAssetController } from "./team-asset.controller";

@Module({ controllers: [TeamAssetController], providers: [TeamIdentityService, LeagueIdentityService, OfficialTeamIdentityResolver, TeamAssetResolver], exports: [TeamIdentityService, LeagueIdentityService, OfficialTeamIdentityResolver, TeamAssetResolver] })
export class TeamIdentityModule {}
