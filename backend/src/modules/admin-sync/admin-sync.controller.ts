import { BadRequestException, Body, Controller, Param, ParseIntPipe, Post } from "@nestjs/common";
import { AdminSyncService } from "./admin-sync.service";

@Controller("admin/sync")
export class AdminSyncController {
  constructor(private readonly sync: AdminSyncService) {}

  @Post("matches")
  syncMatches(@Body() body: { date?: string }) {
    if (!body.date || !/^\d{4}-\d{2}-\d{2}$/.test(body.date) || Number.isNaN(new Date(`${body.date}T00:00:00+08:00`).getTime())) {
      throw new BadRequestException("date格式必须为YYYY-MM-DD");
    }
    return this.sync.syncDate(body.date);
  }

  @Post("live")
  syncLive() { return this.sync.syncLive(); }

  @Post("live/:matchId")
  syncLiveMatch(@Param("matchId", ParseIntPipe) matchId: number) { return this.sync.syncLiveMatch(matchId); }
}
