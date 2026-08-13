import { BadRequestException, Body, Controller, Get, Post } from "@nestjs/common";
import { OddsPreMatchRequestPlanner } from "./odds-prematch-request-planner.service";
import { OddsPreMatchWorkerService } from "./odds-prematch-worker.service";
import { OddsPreMatchCronService } from "./odds-prematch-cron.service";

@Controller("admin/odds-v2/prematch")
export class OddsPreMatchPlannerController {
  constructor(
    private readonly planner: OddsPreMatchRequestPlanner,
    private readonly worker: OddsPreMatchWorkerService,
    private readonly cron: OddsPreMatchCronService,
  ) {}

  @Get("cron/status")
  cronStatus() { return this.cron.status(); }

  @Post("plan")
  plan(@Body() body: { businessDate?: string; simulateAt?: string }) {
    if (!body.businessDate || !/^\d{4}-\d{2}-\d{2}$/.test(body.businessDate)) {
      throw new BadRequestException("businessDate must be YYYY-MM-DD");
    }
    if (body.simulateAt && Number.isNaN(new Date(body.simulateAt).getTime())) {
      throw new BadRequestException("simulateAt must be an ISO timestamp");
    }
    return this.planner.plan({ businessDate: body.businessDate, simulateAt: body.simulateAt });
  }

  @Post("execute")
  execute(@Body() body: { businessDate?: string; fixtureIds?: Array<string | number>; planItemIds?: string[] }) {
    if (!body.businessDate || !/^\d{4}-\d{2}-\d{2}$/.test(body.businessDate)) throw new BadRequestException("businessDate must be YYYY-MM-DD");
    const fixtureIds = Array.isArray(body.fixtureIds) ? [...new Set(body.fixtureIds.map(String))] : [];
    const planItemIds = Array.isArray(body.planItemIds) ? [...new Set(body.planItemIds.map(String))] : [];
    if ((fixtureIds.length === 0) === (planItemIds.length === 0)) throw new BadRequestException("Provide exactly one of fixtureIds or planItemIds");
    if (fixtureIds.length + planItemIds.length > 5) throw new BadRequestException("A manual Canary may execute at most 5 plan items");
    if (fixtureIds.some((id) => !/^\d+$/.test(id))) throw new BadRequestException("fixtureIds must contain numeric strings");
    if (planItemIds.some((id) => !id.trim())) throw new BadRequestException("planItemIds cannot contain empty values");
    return this.worker.execute({ businessDate: body.businessDate, fixtureIds, planItemIds });
  }
}
