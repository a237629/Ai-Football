import { Controller, Get, Param, ParseIntPipe, Query } from "@nestjs/common";
import { MatchService } from "./match.service";
import { OddsService } from "../odds/odds.service";
import { OfficialMatchListService } from "./official-match-list.service";

@Controller("matches")
export class MatchController {
  constructor(
    private readonly matchService: MatchService,
    private readonly oddsService: OddsService,
    private readonly officialList: OfficialMatchListService,
  ) {}

  @Get()
  findToday(@Query("date") date?: string) { return this.officialList.activeResponse("all", date); }

  @Get("today")
  findTodayExplicit(@Query("date") date?: string) { return this.officialList.activeResponse("all", date); }

  @Get("filter-status")
  filterStatus() { return this.matchService.getFilterStatus(); }

  @Get("debug/today")
  debugToday() { return this.matchService.getTodayDebug(); }

  @Get("history")
  history(@Query("date") date?: string) { return this.officialList.historyResponse(date); }

  @Get("jingcai")
  jingcai(@Query("date") date?: string) { return this.officialList.activeResponse("jingcai", date); }

  @Get("beidan")
  beidan(@Query("date") date?: string) { return this.officialList.activeResponse("beidan", date); }

  @Get(":id")
  findOne(@Param("id", ParseIntPipe) id: number) { return this.matchService.findOne(id); }

  @Get(":id/odds-history")
  findOddsHistory(@Param("id", ParseIntPipe) id: number) { return this.oddsService.findHistory(id); }
}
