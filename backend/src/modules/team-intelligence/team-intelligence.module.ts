import { Module } from "@nestjs/common";
import { DataSourceModule } from "../data-source/data-source.module";
import { MatchTimeModule } from "../match-time/match-time.module";
import { OddsV2Module } from "../odds-v2/odds-v2.module";
import { TeamIntelligenceController } from "./team-intelligence.controller";
import { TeamIntelligenceQueryService } from "./team-intelligence-query.service";
import { TeamIntelligenceSyncService } from "./team-intelligence-sync.service";
import { TeamProviderMappingService } from "./team-provider-mapping.service";
import { TeamIntelligenceAvailabilityPlanner } from "./team-intelligence-availability-planner";
import { TeamIntelligenceSchedulerService } from "./team-intelligence-scheduler.service";

@Module({
  imports: [DataSourceModule, MatchTimeModule, OddsV2Module],
  controllers: [TeamIntelligenceController],
  providers: [TeamIntelligenceQueryService, TeamIntelligenceSyncService, TeamProviderMappingService, TeamIntelligenceAvailabilityPlanner, TeamIntelligenceSchedulerService],
  exports: [TeamIntelligenceQueryService],
})
export class TeamIntelligenceModule {}
