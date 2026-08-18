import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { AppController } from "./app.controller";
import { AuthModule } from "./auth/auth.module";
import { PrismaModule } from "./prisma/prisma.module";
import { MatchModule } from "./modules/match/match.module";
import { DataProviderModule } from "./modules/data-provider/data-provider.module";
import { TranslationModule } from "./modules/translation/translation.module";
import { CompetitionFilterModule } from "./modules/competition-filter/competition-filter.module";
import { FavoriteModule } from "./modules/favorite/favorite.module";
import { FollowModule } from "./modules/follow/follow.module";
import { MatchTimeModule } from "./modules/match-time/match-time.module";
import { DataCenterModule } from "./modules/data-center/data-center.module";
import { OfficialMatchModule } from "./modules/official-match/official-match.module";
import { AdminSyncModule } from "./modules/admin-sync/admin-sync.module";
import { OddsV2Module } from "./modules/odds-v2/odds-v2.module";
import { TeamIntelligenceModule } from "./modules/team-intelligence/team-intelligence.module";
import { DailyBootstrapModule } from "./modules/daily-bootstrap/daily-bootstrap.module";
import { Phase7AModule } from "./modules/phase7a/phase7a.module";
import { UserGrowthModule } from "./modules/user-growth/user-growth.module";
import { CommercialModule } from "./modules/commercial/commercial.module";
import { OperationalHealthModule } from "./modules/operational-health/operational-health.module";

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), PrismaModule, MatchTimeModule, OperationalHealthModule, CommercialModule, TranslationModule, CompetitionFilterModule, AuthModule, TeamIntelligenceModule, MatchModule, FavoriteModule, FollowModule, DataProviderModule, DataCenterModule, OfficialMatchModule, AdminSyncModule, OddsV2Module, DailyBootstrapModule, UserGrowthModule, Phase7AModule],
  controllers: [AppController],
})
export class AppModule {}
