import { BadRequestException, Body, Controller, Get, Post, Query } from "@nestjs/common";
import { DailyBootstrapService } from "./daily-bootstrap.service";
import { BootstrapTeamIdentityResolverService } from "./bootstrap-team-identity-resolver.service";
import { BootstrapLeagueIdentityResolverService } from "./bootstrap-league-identity-resolver.service";

@Controller("admin/bootstrap")
export class DailyBootstrapController {
  constructor(
    private readonly bootstrap: DailyBootstrapService,
    private readonly resolver: BootstrapTeamIdentityResolverService,
    private readonly leagueResolver: BootstrapLeagueIdentityResolverService,
  ) {}

  @Get("status")
  status() { return this.bootstrap.status(); }

  @Post("business-day")
  run(@Body() body: { businessDate?: string; safeMode?: boolean }) {
    if (body.businessDate && !/^\d{4}-\d{2}-\d{2}$/.test(body.businessDate)) throw new BadRequestException("businessDate must use YYYY-MM-DD");
    if (body.safeMode === false) throw new BadRequestException("Only safe mode is supported");
    return this.bootstrap.runManual(body.businessDate);
  }

  @Get("team-mapping-review")
  review(@Query("businessDate") businessDate?: string) { return this.resolver.dryRun(businessDate ?? this.bootstrap.currentBusinessDate()); }

  @Post("team-identity/dry-run")
  dryRun(@Body() body: { businessDate?: string }) { return this.resolver.dryRun(body.businessDate ?? this.bootstrap.currentBusinessDate()); }

  @Post("team-identity/apply-safe")
  applySafe(@Body() body: { businessDate?: string }) { return this.bootstrap.applyTeamIdentitySafe(body.businessDate ?? this.bootstrap.currentBusinessDate()); }

  @Get("league-mapping-review")
  leagueReview(@Query("businessDate") businessDate?: string) { return this.leagueResolver.dryRun(businessDate ?? this.bootstrap.currentBusinessDate()); }

  @Post("league-identity/dry-run")
  leagueDryRun(@Body() body: { businessDate?: string }) { return this.leagueResolver.dryRun(body.businessDate ?? this.bootstrap.currentBusinessDate()); }

  @Post("league-identity/apply-safe")
  leagueApplySafe(@Body() body: { businessDate?: string }) { return this.bootstrap.applyLeagueIdentitySafe(body.businessDate ?? this.bootstrap.currentBusinessDate()); }
}
