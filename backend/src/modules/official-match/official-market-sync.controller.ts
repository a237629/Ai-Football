import { BadRequestException, Body, Controller, Post } from "@nestjs/common";
import { OfficialMarketSyncService } from "./official-market-sync.service";

@Controller("admin/official-market")
export class OfficialMarketSyncController {
  constructor(private readonly syncService: OfficialMarketSyncService) {}

  @Post("sync")
  sync(@Body() body: { date?: string }) {
    if (!body.date || !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) throw new BadRequestException("date格式必须为YYYY-MM-DD");
    return this.syncService.sync(body.date);
  }
}
