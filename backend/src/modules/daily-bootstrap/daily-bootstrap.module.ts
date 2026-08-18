import { Module } from "@nestjs/common";
import { DataProviderModule } from "../data-provider/data-provider.module";
import { DataSourceModule } from "../data-source/data-source.module";
import { OddsV2Module } from "../odds-v2/odds-v2.module";
import { OfficialMatchModule } from "../official-match/official-match.module";
import { TeamIdentityModule } from "../team-identity/team-identity.module";
import { BootstrapTeamIdentityResolverService } from "./bootstrap-team-identity-resolver.service";
import { BootstrapLeagueIdentityResolverService } from "./bootstrap-league-identity-resolver.service";
import { DailyBootstrapController } from "./daily-bootstrap.controller";
import { DailyBootstrapService } from "./daily-bootstrap.service";
import { Phase7AModule } from "../phase7a/phase7a.module";
import { DailyProductQualityService } from "./daily-product-quality.service";

@Module({
  imports: [OfficialMatchModule, DataProviderModule, DataSourceModule, OddsV2Module, TeamIdentityModule, Phase7AModule],
  controllers: [DailyBootstrapController],
  providers: [DailyBootstrapService, DailyProductQualityService, BootstrapTeamIdentityResolverService, BootstrapLeagueIdentityResolverService],
  exports: [DailyBootstrapService],
})
export class DailyBootstrapModule {}
