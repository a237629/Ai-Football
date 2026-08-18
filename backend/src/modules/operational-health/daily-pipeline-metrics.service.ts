import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { MatchTimeService } from "../match-time/match-time.service";

const tierFromSnapshot = (row: { scoreSnapshot: unknown } | undefined) => {
  const grade = (row?.scoreSnapshot as any)?.decision?.grade;
  return grade === "A" ? "FORMAL" : grade === "B" ? "OBSERVATION" : grade === "C" ? "DAILY_CANDIDATE" : "NONE";
};

@Injectable()
export class DailyPipelineMetricsService {
  constructor(private readonly prisma: PrismaService, private readonly time: MatchTimeService) {}

  async snapshot(date?: string) {
    const businessDate = date ?? this.time.getRange().jingCaiDate;
    const entries = await this.prisma.officialMarketEntry.findMany({
      where: { businessDate },
      select: { id: true, aggregateId: true, matchId: true, officialCode: true, homeTeamName: true, awayTeamName: true },
    });
    const matchIds = [...new Set(entries.map((row) => row.matchId).filter((id): id is number => id != null))];
    const snapshots = await this.prisma.matchAnalysisDetailSnapshot.findMany({
      where: { businessDate, aggregatedMatchId: { in: matchIds }, analysisVersion: { in: ["analysis-v2", "analysis-v3"] } },
      orderBy: { createdAt: "desc" },
      select: { aggregatedMatchId: true, analysisVersion: true, scoreSnapshot: true },
    });
    const latest = new Map<string, typeof snapshots[number]>();
    for (const row of snapshots) {
      const key = `${row.analysisVersion}:${row.aggregatedMatchId}`;
      if (!latest.has(key)) latest.set(key, row);
    }
    const trace = matchIds.map((matchId) => {
      const official = entries.find((row) => row.matchId === matchId)!;
      const v2 = latest.get(`analysis-v2:${matchId}`);
      const v3 = latest.get(`analysis-v3:${matchId}`);
      const decisionTier = tierFromSnapshot(v3);
      const decisionReady = decisionTier !== "NONE";
      return {
        matchId,
        officialCode: official.officialCode,
        fixture: `${official.homeTeamName} vs ${official.awayTeamName}`,
        visible: true,
        v2: Boolean(v2),
        v3: Boolean(v3),
        decisionTier,
        dailyPipelineIncluded: true,
        scannedIncluded: decisionReady,
        exclusionReason: decisionReady ? null : v3 ? "V3_DECISION_GRADE_MISSING" : "V3_SNAPSHOT_MISSING",
      };
    });
    const decisionReadyMatches = trace.filter((row) => row.scannedIncluded).length;
    const featuredMatches = Math.min(5, decisionReadyMatches);
    return {
      businessDate,
      definitions: {
        visibleMatches: "Today page display",
        canonicalMatches: "official entries bound to a canonical match",
        analyzedMatches: "canonical matches with latest analysis-v2",
        decisionReadyMatches: "canonical matches with an authoritative analysis-v3 tier",
        featuredMatches: "maximum matches displayed in Featured AI",
        scannedMatches: "decisionReadyMatches",
      },
      visibleMatches: new Set(entries.map((row) => row.aggregateId?.toString() ?? `entry:${row.id}`)).size,
      canonicalMatches: matchIds.length,
      analyzedMatches: trace.filter((row) => row.v2).length,
      decisionReadyMatches,
      featuredMatches,
      scannedMatches: decisionReadyMatches,
      excludedMatches: trace.filter((row) => !row.scannedIncluded).length,
      trace,
    };
  }
}
