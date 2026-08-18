import { Module } from "@nestjs/common";
import { AnalysisModule } from "../analysis/analysis.module";
import { OddsModule } from "../odds/odds.module";
import { MatchController } from "./match.controller";
import { MatchService } from "./match.service";
import { OfficialMatchListService } from "./official-match-list.service";
import { TeamIntelligenceModule } from "../team-intelligence/team-intelligence.module";
import { MatchAggregationService } from "./match-aggregation.service";
import { TeamIdentityModule } from "../team-identity/team-identity.module";
import { OfficialMarketOverlapResolver } from "./official-market-overlap-resolver.service";

@Module({ imports: [OddsModule, AnalysisModule, TeamIntelligenceModule, TeamIdentityModule], controllers: [MatchController], providers: [MatchService, OfficialMatchListService, MatchAggregationService, OfficialMarketOverlapResolver], exports: [MatchService, OfficialMatchListService] })
export class MatchModule {}
