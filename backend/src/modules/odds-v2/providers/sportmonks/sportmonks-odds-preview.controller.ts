import { BadRequestException, Body, Controller, Post } from "@nestjs/common";
import { SportmonksOddsPreviewService } from "./sportmonks-odds-preview.service";

@Controller("admin/odds-v2/sportmonks")
export class SportmonksOddsPreviewController {
  constructor(private readonly preview: SportmonksOddsPreviewService) {}

  @Post("audit")
  audit(@Body() body: { businessDate?: string }) {
    const businessDate = body.businessDate ?? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(businessDate)) throw new BadRequestException("businessDate must be YYYY-MM-DD");
    return this.preview.audit(businessDate);
  }
}
