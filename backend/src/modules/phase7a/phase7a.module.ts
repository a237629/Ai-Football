import { Module } from "@nestjs/common";
import { AuthModule } from "../../auth/auth.module";
import { AnalysisV1Service } from "./analysis-v1.service";
import { ComboEngineV1Service } from "./combo-engine-v1.service";
import { MembershipFeatureGateService } from "./membership-feature-gate.service";
import { AIAnalysisController, AIPicksController, AIReviewController, DailyAIReportController, MatchAnalysisController, MatchAnalysisDetailController, MemberAIAnalysisController, MemberMatchAnalysisController, MemberProductDashboardController, MembershipController, PersonalTradingLabController, Phase7AAdminController, ProductDashboardController, TradingLabController } from "./phase7a.controller";
import { TradingLabV1Service } from "./trading-lab-v1.service";
import { Phase7ReadinessService } from "./phase7-readiness.service";
import { DataSourceModule } from "../data-source/data-source.module";
import { OddsV2Module } from "../odds-v2/odds-v2.module";
import { HistoricalFormBackfillService } from "./historical-form-backfill.service";
import { OfficialMatchModule } from "../official-match/official-match.module";
import { HistoricalFormDailyPipeline } from "./historical-form-daily-pipeline.service";
import { HistoricalPipelineController } from "./historical-pipeline.controller";
import { ObservationLoopService } from "./observation-loop.service";
import { ObservationDashboardController } from "./observation-dashboard.controller";
import { MatchAnalysisDetailService } from "./match-analysis-detail.service";
import { MatchModule } from "../match/match.module";
import { AIAnalysisExplanationService } from "./ai-analysis-explanation.service";
import { AIDecisionService } from "./ai-decision.service";
import { OptionalJwtGuard } from "../../auth/optional-jwt.guard";
import { DailyAIReportService } from "./daily-ai-report.service";
import { AIReviewService } from "./ai-review.service";
import { AnalysisCoverageBackfillService } from "./analysis-coverage-backfill.service";
import { DecisionTierService } from "./decision-tier.service";
import { HistoricalTeamIdentityResolver } from "./historical-team-identity-resolver.service";
import { LocalizedTeamNameService } from "./localized-team-name.service";

@Module({
  imports: [AuthModule, DataSourceModule, OddsV2Module, OfficialMatchModule, MatchModule],
  controllers: [MatchAnalysisDetailController, AIPicksController, DailyAIReportController, AIReviewController, Phase7AAdminController, HistoricalPipelineController, ObservationDashboardController, MatchAnalysisController, MemberMatchAnalysisController, AIAnalysisController, MemberAIAnalysisController, TradingLabController, PersonalTradingLabController, MembershipController, ProductDashboardController, MemberProductDashboardController],
  providers: [LocalizedTeamNameService, DecisionTierService, HistoricalTeamIdentityResolver, AnalysisCoverageBackfillService, OptionalJwtGuard, DailyAIReportService, AIReviewService, AIAnalysisExplanationService, MatchAnalysisDetailService, AIDecisionService, AnalysisV1Service, ComboEngineV1Service, MembershipFeatureGateService, TradingLabV1Service, Phase7ReadinessService, HistoricalFormBackfillService, HistoricalFormDailyPipeline, ObservationLoopService],
  exports: [LocalizedTeamNameService, DecisionTierService, HistoricalTeamIdentityResolver, AnalysisCoverageBackfillService, AIDecisionService, AnalysisV1Service, ComboEngineV1Service, TradingLabV1Service, MembershipFeatureGateService, HistoricalFormDailyPipeline, DailyAIReportService, ObservationLoopService],
})
export class Phase7AModule {}
