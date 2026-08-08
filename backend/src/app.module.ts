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

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), PrismaModule, MatchTimeModule, TranslationModule, CompetitionFilterModule, AuthModule, MatchModule, FavoriteModule, FollowModule, DataProviderModule, DataCenterModule, OfficialMatchModule, AdminSyncModule, OddsV2Module],
  controllers: [AppController],
})
export class AppModule {}
