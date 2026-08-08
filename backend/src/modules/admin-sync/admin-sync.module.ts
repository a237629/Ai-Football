import { Module } from "@nestjs/common";
import { DataProviderModule } from "../data-provider/data-provider.module";
import { AdminSyncController } from "./admin-sync.controller";
import { AdminSyncService } from "./admin-sync.service";

@Module({
  imports: [DataProviderModule],
  controllers: [AdminSyncController],
  providers: [AdminSyncService],
})
export class AdminSyncModule {}
