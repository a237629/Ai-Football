import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { MatchTimeService } from "../match-time/match-time.service";

@Injectable()
export class HistoricalCoverageHealthService {
  constructor(private readonly prisma: PrismaService, private readonly time: MatchTimeService) {}

  async snapshot(date?: string) {
    const businessDate = date ?? this.time.getRange().jingCaiDate;
    const entries = await this.prisma.officialMarketEntry.findMany({ where: { businessDate, matchId: { not: null } }, include: { match: true } });
    const matches = [...new Map(entries.flatMap((row) => row.match ? [[row.match.id, row.match] as const] : [])).values()];
    const teamIds = [...new Set(matches.flatMap((row) => [row.homeTeamId, row.awayTeamId]))];
    const [sources, raw, levels, budget] = await Promise.all([
      this.prisma.teamDataSource.findMany({ where: { teamId: { in: teamIds }, providerName: "API_FOOTBALL", verified: true }, select: { teamId: true, externalId: true } }),
      this.prisma.historicalFixtureRaw.findMany({ where: { OR: [{ homeTeamId: { in: teamIds } }, { awayTeamId: { in: teamIds } }] }, select: { homeTeamId: true, awayTeamId: true } }),
      this.prisma.matchAnalysisDetailSnapshot.findMany({ where: { businessDate, analysisVersion: "analysis-v2", aggregatedMatchId: { in: matches.map((row) => row.id) } }, orderBy: { createdAt: "desc" }, select: { aggregatedMatchId: true, analysisDataLevel: true } }),
      this.prisma.historicalBudgetLedger.findFirst({ where: { businessDate, resource: "PROVIDER_REQUEST" }, orderBy: { id: "desc" } }),
    ]);
    const rawTeamIds = new Set(raw.flatMap((row) => [row.homeTeamId, row.awayTeamId]));
    const coverage = matches.map((row) => Number(rawTeamIds.has(row.homeTeamId)) + Number(rawTeamIds.has(row.awayTeamId)));
    const latestLevels = new Map<number, string>();
    for (const row of levels) if (!latestLevels.has(row.aggregatedMatchId)) latestLevels.set(row.aggregatedMatchId, row.analysisDataLevel);
    const verifiedProvider = sources.filter((row) => rawTeamIds.has(row.teamId)).length;
    const meaningfulMatches = coverage.filter((value) => value > 0).length;
    const health = meaningfulMatches === 0 ? "CRITICAL" : coverage.filter((value) => value === 2).length === matches.length ? "HEALTHY" : "DEGRADED";
    return {
      businessDate,
      canonicalTeams: teamIds.length,
      providerIdentityVerified: sources.length,
      verifiedProviderWithRaw: verifiedProvider,
      teamsWithRaw: teamIds.filter((id) => rawTeamIds.has(id)).length,
      teamsWithoutRaw: teamIds.filter((id) => !rawTeamIds.has(id)).length,
      coverageRate: teamIds.length ? Number((teamIds.filter((id) => rawTeamIds.has(id)).length / teamIds.length).toFixed(4)) : 0,
      matches: { bothTeams: coverage.filter((value) => value === 2).length, oneTeam: coverage.filter((value) => value === 1).length, noTeams: coverage.filter((value) => value === 0).length },
      analysisLevels: Object.fromEntries(["BASIC", "PARTIAL", "FULL"].map((level) => [level, [...latestLevels.values()].filter((value) => value === level).length])),
      providerBudget: { used: budget?.budgetUsed ?? 0, limit: budget?.budgetLimit ?? 20, remaining: budget?.remaining ?? 20, exhausted: (budget?.remaining ?? 20) <= 0 },
      localReplayContinues: true,
      nextRunPriority: ["current canonical teams", "both-missing matches", "one-missing matches", "lowest local history coverage"],
      health,
      message: (budget?.remaining ?? 20) <= 0 ? "Provider budget exhausted; local replay and analysis continue." : "Provider budget is available; local replay remains enabled.",
    };
  }
}
