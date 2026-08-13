import { Module } from "@nestjs/common";
import { DataCenterController } from "./data-center.controller";
import { DataCenterService } from "./data-center.service";
import { DataProviderModule } from "../data-provider/data-provider.module";
import { OfficialMatchModule } from "../official-match/official-match.module";
@Module({ imports: [DataProviderModule, OfficialMatchModule], controllers: [DataCenterController], providers: [DataCenterService] })
export class DataCenterModule {}
