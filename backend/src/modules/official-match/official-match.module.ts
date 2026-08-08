import { Module } from "@nestjs/common";
import { OfficialMatchController } from "./official-match.controller";
import { OfficialMatchService } from "./official-match.service";
import { OfficialMatchMatcherService } from "./official-match-matcher.service";
import { OfficialMarketSyncController } from "./official-market-sync.controller";
import { OfficialMarketSyncService } from "./official-market-sync.service";
import { BeijingDanchangProvider } from "./providers/beijing-danchang.provider";
import { SportteryJingcaiProvider } from "./providers/sporttery-jingcai.provider";
import { TeamIdentityModule } from "../team-identity/team-identity.module";
@Module({
  imports: [TeamIdentityModule],
  controllers: [OfficialMatchController, OfficialMarketSyncController],
  providers: [OfficialMatchService, OfficialMatchMatcherService, OfficialMarketSyncService, SportteryJingcaiProvider, BeijingDanchangProvider],
})
export class OfficialMatchModule {}
