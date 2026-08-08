import { BadRequestException, Body, Controller, Post } from "@nestjs/common";
import { OddsV2PreviewService } from "./odds-v2-preview.service";

@Controller("admin/odds-v2")
export class OddsV2PreviewController {
  constructor(private readonly preview: OddsV2PreviewService) {}

  @Post("sporttery/preview")
  sporttery(@Body() body: { businessDate?: string; sampleSize?: number }) {
    if (body.businessDate && !/^\d{4}-\d{2}-\d{2}$/.test(body.businessDate)) throw new BadRequestException("businessDate 必须为 YYYY-MM-DD");
    return this.preview.previewSporttery(body.businessDate, this.sampleSize(body.sampleSize, 5));
  }

  @Post("api-football/prematch/preview")
  prematch(@Body() body: { fixtureIds?: Array<string | number> }) {
    const fixtureIds = Array.isArray(body.fixtureIds) ? body.fixtureIds.map(String) : [];
    this.fixtureIds(fixtureIds, true);
    return this.preview.previewApiFootballPrematch(fixtureIds);
  }

  @Post("api-football/live/preview")
  live(@Body() body: { fixtureIds?: Array<string | number>; sampleSize?: number }) {
    const fixtureIds = Array.isArray(body.fixtureIds) ? body.fixtureIds.map(String) : [];
    this.fixtureIds(fixtureIds, false);
    return this.preview.previewApiFootballLive(fixtureIds, this.sampleSize(body.sampleSize, 3));
  }

  private sampleSize(value: number | undefined, fallback: number) {
    if (value === undefined) return fallback;
    if (!Number.isInteger(value) || value < 1 || value > 5) throw new BadRequestException("sampleSize 必须是 1 到 5 的整数");
    return value;
  }

  private fixtureIds(ids: string[], required: boolean) {
    if (required && ids.length === 0) throw new BadRequestException("至少提供一个 fixtureId");
    if (ids.length > 5) throw new BadRequestException("诊断 preview 最多允许 5 个 fixtureId");
    if (ids.some((id) => !/^\d+$/.test(id.trim()))) throw new BadRequestException("fixtureId 必须为数字字符串");
  }
}
