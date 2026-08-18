import { Global, Module } from "@nestjs/common";
import { MatchTimeModule } from "../match-time/match-time.module";
import { DailyPipelineMetricsService } from "./daily-pipeline-metrics.service";
import { HistoricalCoverageHealthService } from "./historical-coverage-health.service";
import { LogoHealthService } from "./logo-health.service";

@Global()
@Module({
  imports: [MatchTimeModule],
  providers: [DailyPipelineMetricsService, HistoricalCoverageHealthService, LogoHealthService],
  exports: [DailyPipelineMetricsService, HistoricalCoverageHealthService, LogoHealthService],
})
export class OperationalHealthModule {}
