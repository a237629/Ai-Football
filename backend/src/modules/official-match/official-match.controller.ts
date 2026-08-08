import { BadRequestException, Body, Controller, Get, Post, Query } from "@nestjs/common";
import type { OfficialMarketMatchInput, OfficialMarketType } from "./dto/official-market-match.input";
import { OfficialMatchService } from "./official-match.service";

@Controller("admin/official-matches")
export class OfficialMatchController {
  constructor(private readonly official: OfficialMatchService) {}

  @Post("import/json")
  importJson(@Body() body: { matches?: OfficialMarketMatchInput[] } | OfficialMarketMatchInput[]) {
    const matches = Array.isArray(body) ? body : body.matches;
    if (!matches?.length) throw new BadRequestException("请提供官方赛事数组");
    return this.official.importMany(matches);
  }

  @Post("import/csv")
  importCsv(@Body() body: { csv?: string }) {
    if (!body.csv?.trim()) throw new BadRequestException("请提供CSV内容");
    return this.official.importMany(this.official.parseCsv(body.csv));
  }

  @Get("match-status")
  getStatus(@Query("businessDate") businessDate?: string) {
    if (!businessDate || !/^\d{4}-\d{2}-\d{2}$/.test(businessDate)) throw new BadRequestException("businessDate格式必须为YYYY-MM-DD");
    return this.official.status(businessDate);
  }

  @Get("unmatched")
  getUnmatched(@Query("businessDate") businessDate?: string, @Query("marketType") marketType?: string) {
    if (!businessDate || !/^\d{4}-\d{2}-\d{2}$/.test(businessDate)) throw new BadRequestException("businessDate格式必须为YYYY-MM-DD");
    if (marketType && !["JINGCAI", "BEIDAN"].includes(marketType)) throw new BadRequestException("marketType必须为JINGCAI或BEIDAN");
    return this.official.unmatched(businessDate, marketType as OfficialMarketType | undefined);
  }
}
