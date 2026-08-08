import { BadRequestException, Body, Controller, Post } from "@nestjs/common";
import { SyncMatchService } from "./services/sync-match.service";
import { SyncOddsService } from "./services/sync-odds.service";
import { SyncLiveMatchService } from "./services/sync-live-match.service";

@Controller("sync")
export class SyncController {
  constructor(private readonly matches: SyncMatchService, private readonly odds: SyncOddsService, private readonly live: SyncLiveMatchService) {}
  @Post("today")
  async today() {
    const match = await this.matches.syncMatches();
    if (match.status !== "success") return { success: false, message: "暂无实时赛事数据" };
    const odds = await this.odds.syncOdds();
    return { success: odds.status === "success", provider: match.provider, matchCount: match.matchCount, oddsCount: odds.oddsCount };
  }
  @Post("live")
  liveStatus() { return this.live.syncLiveMatches(); }
  @Post("test")
  test(@Body() body: { date?: string }) {
    if (!body.date || !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) throw new BadRequestException("date格式必须为YYYY-MM-DD");
    return this.matches.syncMatches(body.date);
  }
}
