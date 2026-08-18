import { BadRequestException, Controller, Get, Query } from "@nestjs/common";
import { HistoricalFormDailyPipeline } from "./historical-form-daily-pipeline.service";

@Controller("api/historical/pipeline")
export class HistoricalPipelineController {
  constructor(private readonly pipeline: HistoricalFormDailyPipeline) {}

  @Get("status")
  status(@Query("businessDate") businessDate?: string) {
    if (businessDate && !/^\d{4}-\d{2}-\d{2}$/.test(businessDate)) throw new BadRequestException("businessDate must be YYYY-MM-DD");
    return this.pipeline.status(businessDate);
  }
}
