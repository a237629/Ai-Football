import { Module } from "@nestjs/common";
import { OfficialMatchModule } from "../official-match/official-match.module";
import { ApiFootballLiveOddsAdapterV2 } from "./adapters/api-football-live-odds.adapter-v2";
import { ApiFootballPreMatchOddsAdapterV2 } from "./adapters/api-football-prematch-odds.adapter-v2";
import { SportteryOddsAdapter } from "./adapters/sporttery-odds.adapter";
import { OddsV2PreviewController } from "./odds-v2-preview.controller";
import { OddsV2PreviewService } from "./odds-v2-preview.service";
import { SportmonksOddsAdapter } from "./providers/sportmonks/sportmonks-odds.adapter";
import { SportmonksOddsClient } from "./providers/sportmonks/sportmonks-odds.client";
import { SportmonksOddsPreviewController } from "./providers/sportmonks/sportmonks-odds-preview.controller";
import { SportmonksOddsPreviewService } from "./providers/sportmonks/sportmonks-odds-preview.service";
import { SportteryOddsController } from "./sporttery-odds.controller";
import { SportteryOddsQueryService } from "./sporttery-odds-query.service";
import { SportteryOddsWriterService } from "./sporttery-odds-writer.service";
import { OddsBudgetGuard } from "./odds-budget-guard.service";
import { OddsPreMatchPlannerController } from "./odds-prematch-planner.controller";
import { OddsPreMatchRequestPlanner } from "./odds-prematch-request-planner.service";
import { SportteryOddsSchedulerService } from "./sporttery-odds-scheduler.service";
import { ApiFootballPreMatchOddsClient } from "./api-football-prematch-odds.client";
import { OddsPreMatchWorkerService } from "./odds-prematch-worker.service";
import { BookmakerOddsController } from "./bookmaker-odds.controller";
import { BookmakerOddsQueryService } from "./bookmaker-odds-query.service";
import { OddsMonitorController } from "./odds-monitor.controller";
import { OddsMonitorQueryService } from "./odds-monitor-query.service";
import { ApiFootballQuotaController } from "./api-football-quota.controller";
import { ApiFootballQuotaRefreshService } from "./api-football-quota-refresh.service";
import { OddsPreMatchCronService } from "./odds-prematch-cron.service";
import { SportteryOddsReconciliationService } from "./sporttery-odds-reconciliation.service";
import { SportteryOddsRawService } from "./sporttery-odds-raw.service";

@Module({
  imports: [OfficialMatchModule],
  controllers: [OddsV2PreviewController, SportmonksOddsPreviewController, SportteryOddsController, OddsPreMatchPlannerController, BookmakerOddsController, OddsMonitorController, ApiFootballQuotaController],
  providers: [SportteryOddsRawService, SportteryOddsReconciliationService, OddsV2PreviewService, SportteryOddsAdapter, ApiFootballPreMatchOddsAdapterV2, ApiFootballLiveOddsAdapterV2, SportmonksOddsClient, SportmonksOddsAdapter, SportmonksOddsPreviewService, SportteryOddsWriterService, SportteryOddsQueryService, SportteryOddsSchedulerService, OddsBudgetGuard, OddsPreMatchRequestPlanner, ApiFootballPreMatchOddsClient, OddsPreMatchWorkerService, BookmakerOddsQueryService, OddsMonitorQueryService, ApiFootballQuotaRefreshService, OddsPreMatchCronService],
  exports: [SportteryOddsReconciliationService, SportteryOddsSchedulerService, OddsBudgetGuard, OddsPreMatchRequestPlanner, ApiFootballQuotaRefreshService],
})
export class OddsV2Module {}
