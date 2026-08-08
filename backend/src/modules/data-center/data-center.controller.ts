import { Controller, Get } from "@nestjs/common";
import { DataCenterService } from "./data-center.service";
@Controller("data-center")
export class DataCenterController {
  constructor(private readonly dataCenter: DataCenterService) {}
  @Get("status") status() { return this.dataCenter.status(); }
  @Get("live-status") liveStatus() { return this.dataCenter.liveStatus(); }
}
