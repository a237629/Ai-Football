import { Body, Controller, Get, Param, ParseIntPipe, Post, Query } from "@nestjs/common";
import { TeamIntelligenceQueryService } from "./team-intelligence-query.service";
import { TeamIntelligenceSyncService } from "./team-intelligence-sync.service";
import { TeamProviderMappingService } from "./team-provider-mapping.service";
import { TeamIntelligenceSchedulerService } from "./team-intelligence-scheduler.service";

@Controller()
export class TeamIntelligenceController {
  constructor(private readonly queryService: TeamIntelligenceQueryService, private readonly syncService: TeamIntelligenceSyncService, private readonly mappingService: TeamProviderMappingService, private readonly schedulerService: TeamIntelligenceSchedulerService) {}

  @Get("admin/team-intelligence/scheduler/status")
  schedulerStatus() { return this.schedulerService.status(); }

  @Get("admin/team-intelligence/team-mappings/audit")
  auditTeamMappings() { return this.mappingService.audit(); }

  @Post("admin/team-intelligence/team-mappings/apply-safe")
  applySafeTeamMappings() { return this.mappingService.applySafeMappings(); }

  @Post("admin/team-intelligence/standings/sync")
  syncStandings(@Body() body: { businessDate: string; maxLeagues?: number; leagueIds?: number[] }) { return this.syncService.syncStandings(body); }

  @Post("admin/team-intelligence/availability/sync")
  syncAvailability(@Body() body: { businessDate: string }) { return this.syncService.syncAvailability(body); }

  @Post("admin/team-intelligence/standings/replay-latest")
  replayLatestStandings(@Body() body: { leagueIds?: number[] }) { return this.syncService.replayLatestStandings(body); }

  @Get("matches/:matchId/intelligence")
  matchIntelligence(@Param("matchId", ParseIntPipe) matchId: number) { return this.queryService.forMatch(matchId); }

  @Get("league/:leagueId/standings")
  standings(@Param("leagueId", ParseIntPipe) leagueId: number, @Query("season") season?: string, @Query("group") group?: string) {
    return this.queryService.leagueStandings(leagueId, season == null ? undefined : Number(season), group);
  }
}
