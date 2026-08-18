import { Module } from "@nestjs/common";
import { OfficialMatchController } from "./official-match.controller";
import { OfficialMatchService } from "./official-match.service";
import { OfficialMatchMatcherService } from "./official-match-matcher.service";
import { OfficialMarketSyncController } from "./official-market-sync.controller";
import { OfficialMarketSyncService } from "./official-market-sync.service";
import { BeijingDanchangProvider } from "./providers/beijing-danchang.provider";
import { SportteryJingcaiProvider } from "./providers/sporttery-jingcai.provider";
import { TeamIdentityModule } from "../team-identity/team-identity.module";
import { OfficialMatchIntegrityService } from "./official-match-integrity.service";
@Module({
  imports: [TeamIdentityModule],
  controllers: [OfficialMatchController, OfficialMarketSyncController],
  providers: [OfficialMatchService, OfficialMatchMatcherService, OfficialMarketSyncService, OfficialMatchIntegrityService, SportteryJingcaiProvider, BeijingDanchangProvider],
  exports: [OfficialMarketSyncService, OfficialMatchIntegrityService, OfficialMatchService],
})
export class OfficialMatchModule {}
