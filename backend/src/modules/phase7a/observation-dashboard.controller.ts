import { Controller, Get, Query } from "@nestjs/common";
import { ObservationLoopService } from "./observation-loop.service";

@Controller("api/historical/observation")
export class ObservationDashboardController {
  constructor(private readonly observation: ObservationLoopService) {}
  @Get("dashboard") dashboard(@Query("period") period?: string) { return this.observation.dashboard(period); }
}
