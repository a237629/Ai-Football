import { Controller, Get, Param, ParseIntPipe, Query } from "@nestjs/common";
import { BookmakerOddsQueryService } from "./bookmaker-odds-query.service";

@Controller("matches/:id/odds")
export class BookmakerOddsController {
  constructor(private readonly queryService: BookmakerOddsQueryService) {}

  @Get()
  latest(@Param("id", ParseIntPipe) id: number, @Query() query: { sourceType?: string; phase?: string; bookmaker?: string; marketKey?: string }) {
    return this.queryService.latest(id, query);
  }

  @Get("history")
  history(@Param("id", ParseIntPipe) id: number, @Query() query: { provider?: string; sourceType?: string; phase?: string; bookmaker?: string; marketKey?: string; selectionKey?: string; lineKey?: string; from?: string; to?: string; page?: string; pageSize?: string }) {
    return this.queryService.history(id, query);
  }
}
