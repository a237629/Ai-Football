import { Controller, Get, Param, ParseIntPipe, Query } from "@nestjs/common";
import { OddsMonitorQuery, OddsMonitorQueryService } from "./odds-monitor-query.service";

@Controller("odds-v2/monitor")
export class OddsMonitorController {
  constructor(private readonly service: OddsMonitorQueryService) {}

  @Get("european")
  european(@Query() query: OddsMonitorQuery) { return this.service.list("MATCH_WINNER", query); }

  @Get("asian")
  asian(@Query() query: OddsMonitorQuery) { return this.service.list("ASIAN_HANDICAP", query); }

  @Get("totals")
  totals(@Query() query: OddsMonitorQuery) { return this.service.list("OVER_UNDER", query); }

  @Get("dashboard")
  dashboard(@Query() query: OddsMonitorQuery) { return this.service.dashboard(query); }

  @Get("match/:matchId")
  match(@Param("matchId", ParseIntPipe) matchId: number, @Query("businessDate") businessDate?: string) { return this.service.match(matchId, businessDate); }
}
