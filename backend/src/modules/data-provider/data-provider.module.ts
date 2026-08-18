import { Module } from "@nestjs/common";
import { ScheduleModule } from "@nestjs/schedule";
import { DataSourceModule } from "../data-source/data-source.module";
import { SyncMatchService } from "./services/sync-match.service";
import { SyncOddsService } from "./services/sync-odds.service";
import { SyncController } from "./sync.controller";
import { SyncLiveMatchService } from "./services/sync-live-match.service";
import { OfficialMatchModule } from "../official-match/official-match.module";

@Module({
  imports: [ScheduleModule.forRoot(), DataSourceModule, OfficialMatchModule],
  controllers: [SyncController],
  providers: [SyncMatchService, SyncOddsService, SyncLiveMatchService],
  exports: [SyncMatchService, SyncOddsService, SyncLiveMatchService],
})
export class DataProviderModule {}
