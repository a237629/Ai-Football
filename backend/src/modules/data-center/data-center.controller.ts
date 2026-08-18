import { Controller, Get, Query } from "@nestjs/common";
import { DataCenterService } from "./data-center.service";
import { OfficialMatchIntegrityService } from "../official-match/official-match-integrity.service";
@Controller("data-center")
export class DataCenterController {
  constructor(private readonly dataCenter: DataCenterService, private readonly integrity: OfficialMatchIntegrityService) {}
  @Get("status") status() { return this.dataCenter.status(); }
  @Get("live-status") liveStatus() { return this.dataCenter.liveStatus(); }
  @Get("official-match-integrity") officialMatchIntegrity(@Query("date") date?: string) { return this.integrity.audit(date); }
}
