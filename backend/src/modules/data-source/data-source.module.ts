import { Module } from "@nestjs/common";
import { MockFootballAdapter } from "../data-provider/adapters/mock-football.adapter";
import { MockFootballProvider } from "../data-provider/providers/mock-football.provider";
import { DataSourceController } from "./data-source.controller";
import { DataSourceService } from "./data-source.service";
import { ProviderFactory } from "./provider.factory";
import { ApiFootballProvider } from "../data-provider/providers/api-football.provider";
import { ApiFootballAdapter } from "../data-provider/adapters/api-football.adapter";

@Module({
  controllers: [DataSourceController],
  providers: [DataSourceService, ProviderFactory, MockFootballProvider, MockFootballAdapter, ApiFootballProvider, ApiFootballAdapter],
  exports: [DataSourceService, ProviderFactory],
})
export class DataSourceModule {}
