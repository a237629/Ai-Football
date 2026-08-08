import { Module } from "@nestjs/common";
import { DataCenterController } from "./data-center.controller";
import { DataCenterService } from "./data-center.service";
import { DataProviderModule } from "../data-provider/data-provider.module";
@Module({ imports: [DataProviderModule], controllers: [DataCenterController], providers: [DataCenterService] })
export class DataCenterModule {}
