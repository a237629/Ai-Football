import { BadRequestException, Body, Controller, Get, Param, ParseIntPipe, Post, Query } from "@nestjs/common";
import { SportteryOddsQueryService } from "./sporttery-odds-query.service";
import { SportteryOddsWriterService } from "./sporttery-odds-writer.service";
import { SportteryOddsSchedulerService } from "./sporttery-odds-scheduler.service";

@Controller()
export class SportteryOddsController {
  constructor(private readonly writer: SportteryOddsWriterService, private readonly queryService: SportteryOddsQueryService, private readonly scheduler: SportteryOddsSchedulerService) {}

  @Get("admin/odds-v2/sporttery/scheduler/status")
  schedulerStatus() { return this.scheduler.status(); }

  @Post("admin/odds-v2/sporttery/sync")
  sync(@Body() body: { businessDate?: string }) {
    if (!body.businessDate || !/^\d{4}-\d{2}-\d{2}$/.test(body.businessDate)) throw new BadRequestException("businessDate must be YYYY-MM-DD");
    return this.writer.sync(body.businessDate);
  }

  @Post("admin/odds-v2/sporttery/replay")
  replay(@Body() body: { businessDate?: string }) {
    if (!body.businessDate || !/^\d{4}-\d{2}-\d{2}$/.test(body.businessDate)) throw new BadRequestException("businessDate must be YYYY-MM-DD");
    return this.writer.sync(body.businessDate, { localReplay: true });
  }

  @Get("matches/:id/sporttery-odds")
  latest(@Param("id", ParseIntPipe) id: number) {
    return this.queryService.latest(id);
  }

  @Get("matches/:id/sporttery-odds/history")
  history(
    @Param("id", ParseIntPipe) id: number,
    @Query() query: { marketKey?: string; lineKey?: string; from?: string; to?: string; page?: string; pageSize?: string },
  ) {
    return this.queryService.history(id, query);
  }
}
