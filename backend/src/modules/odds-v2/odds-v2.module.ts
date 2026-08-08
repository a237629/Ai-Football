import { Module } from "@nestjs/common";
import { ApiFootballLiveOddsAdapterV2 } from "./adapters/api-football-live-odds.adapter-v2";
import { ApiFootballPreMatchOddsAdapterV2 } from "./adapters/api-football-prematch-odds.adapter-v2";
import { SportteryOddsAdapter } from "./adapters/sporttery-odds.adapter";
import { OddsV2PreviewController } from "./odds-v2-preview.controller";
import { OddsV2PreviewService } from "./odds-v2-preview.service";

@Module({
  controllers: [OddsV2PreviewController],
  providers: [OddsV2PreviewService, SportteryOddsAdapter, ApiFootballPreMatchOddsAdapterV2, ApiFootballLiveOddsAdapterV2],
})
export class OddsV2Module {}

