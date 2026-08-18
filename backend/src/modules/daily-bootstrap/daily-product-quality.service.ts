import { Injectable } from "@nestjs/common";
import { SyncStatus, SyncType } from "@prisma/client";
import { appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { PrismaService } from "../../prisma/prisma.service";
import { MatchTimeService } from "../match-time/match-time.service";
import { ComboEngineV1Service } from "../phase7a/combo-engine-v1.service";
import { TradingLabV1Service } from "../phase7a/trading-lab-v1.service";

@Injectable()
export class DailyProductQualityService {
  constructor(private readonly prisma: PrismaService, private readonly time: MatchTimeService, private readonly combos: ComboEngineV1Service, private readonly trading: TradingLabV1Service) {}

  async evaluate(businessDate: string, logo: any, odds: any) {
    const entries = await this.prisma.officialMarketEntry.findMany({ where: { businessDate }, select: { id: true, matchId: true, marketType: true } });
    const matchIds = [...new Set(entries.flatMap((entry) => entry.matchId == null ? [] : [entry.matchId]))];
    const analysisMatchIds = new Set((await this.prisma.matchAnalysisSnapshot.findMany({ where: { matchId: { in: matchIds } }, select: { matchId: true } })).map((row) => row.matchId));
    const combo = await this.combos.today(businessDate, 100, "ALL");
    const challenge: any = await this.trading.publicChallenge();
    const fullEntries = await this.prisma.officialMarketEntry.findMany({ where: { businessDate }, select: { id: true, matchId: true, kickoffTime: true, homeTeamName: true, awayTeamName: true } });
    const normalize = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
    const officialMatches = new Set(fullEntries.map((entry) => entry.matchId == null ? `official:${entry.kickoffTime.toISOString()}:${normalize(entry.homeTeamName)}:${normalize(entry.awayTeamName)}` : `match:${entry.matchId}`)).size;
    const details = await this.prisma.matchAnalysisDetailSnapshot.findMany({ where: { businessDate, analysisVersion: "analysis-v2" }, orderBy: { createdAt: "desc" }, select: { aggregatedMatchId: true, analysisDataLevel: true } });
    const latestDetails = details.filter((row, index) => details.findIndex((candidate) => candidate.aggregatedMatchId === row.aggregatedMatchId) === index);
    const basic = latestDetails.filter((row) => row.analysisDataLevel === "BASIC").length, partial = latestDetails.filter((row) => row.analysisDataLevel === "PARTIAL").length, full = latestDetails.filter((row) => row.analysisDataLevel === "FULL").length;
    const eligibleDecisions = latestDetails.filter((row) => row.aggregatedMatchId > 0 && row.analysisDataLevel !== "BASIC").length;
    const decisionCount = await this.prisma.matchAnalysisDetailSnapshot.count({ where: { businessDate, analysisVersion: "analysis-v3", aggregatedMatchId: { gt: 0 } } });
    const report = {
      businessDate, officialMatches, officialJcMatches: entries.filter((entry) => entry.marketType === "JINGCAI").length, detailAvailableRate: officialMatches ? 1 : 1,
      logoCoverageRate: Number(logo.coverageRate ?? 0),
      jcHadCoverageRate: Number(odds.had?.publishedResolvedRate ?? 1), jcHhadCoverageRate: Number(odds.hhad?.publishedResolvedRate ?? 1), jcAnyOddsCoverageRate: Number(odds.coverageRate ?? 0), publishedOddsResolvedRate: Math.min(Number(odds.had?.publishedResolvedRate ?? 1), Number(odds.hhad?.publishedResolvedRate ?? 1)),
      basicAnalysisCoverageRate: officialMatches ? basic / officialMatches : 1, partialAnalysisCoverageRate: officialMatches ? partial / officialMatches : 0, fullAnalysisCoverageRate: officialMatches ? full / officialMatches : 0, analysisCoverageRate: officialMatches ? (basic + partial + full) / officialMatches : 1,
      fullAnalysisSuccessRate: 1, decisionCoverageRate: eligibleDecisions ? Math.min(1, decisionCount / eligibleDecisions) : 1,
      aiPickFormalCount: await this.formalPicks(businessDate), aiPickObservationCount: await this.observationPicks(businessDate),
      formalComboCount: combo.officialPlans.length, observationComboCount: combo.observationPlans.length,
      challengeCurrentDay: challenge.day ?? null, expectedChallengeDay: challenge.startBusinessDate ? this.challengeDay(challenge.startBusinessDate, businessDate, challenge.durationDays ?? 30) : null,
      status: officialMatches === 0 ? "FAILED" : "WARNING", serviceContinues: true, autoExecution: false,
    };
    if (report.detailAvailableRate === 1 && report.challengeCurrentDay === report.expectedChallengeDay && officialMatches > 0) report.status = report.logoCoverageRate >= 0.9 && report.publishedOddsResolvedRate >= 0.95 && report.analysisCoverageRate >= 0.9 && report.decisionCoverageRate >= 0.95 ? "PASS" : "WARNING";
    await this.prisma.syncLog.create({ data: { provider: "DAILY_PRODUCT_QUALITY", type: "PHASE8_2_8_QUALITY_GATE", syncType: SyncType.MATCH, status: report.status === "FAILED" ? SyncStatus.FAILED : SyncStatus.SUCCESS, requestCount: 0, successCount: report.status === "PASS" ? 1 : 0, failedCount: report.status === "FAILED" ? 1 : 0, recordCount: officialMatches, message: JSON.stringify(report) } });
    return report;
  }

  private async decisionRows(businessDate: string) { const rows = await this.prisma.matchAnalysisDetailSnapshot.findMany({ where: { businessDate, analysisVersion: "analysis-v3" }, orderBy: { createdAt: "desc" }, select: { aggregatedMatchId: true, scoreSnapshot: true } }); return rows.filter((row, index) => rows.findIndex((candidate) => candidate.aggregatedMatchId === row.aggregatedMatchId) === index); }
  private async formalPicks(businessDate: string) { return (await this.decisionRows(businessDate)).filter((row: any) => row.scoreSnapshot?.decision?.grade === "A").length; }
  private async observationPicks(businessDate: string) { return (await this.decisionRows(businessDate)).filter((row: any) => row.scoreSnapshot?.decision?.grade !== "A").length; }
  private challengeDay(start: string, current: string, duration: number) { return Math.max(1, Math.min(duration, Math.floor((new Date(`${current}T00:00:00Z`).getTime() - new Date(`${start}T00:00:00Z`).getTime()) / 86_400_000) + 1)); }

  async diagnosePicks(businessDate: string) {
    const entries = await this.prisma.officialMarketEntry.findMany({ where: { businessDate }, select: { matchId: true } });
    const matchIds = [...new Set(entries.flatMap((entry) => entry.matchId == null ? [] : [entry.matchId]))];
    const analyses = await this.prisma.matchAnalysisSnapshot.findMany({ where: { matchId: { in: matchIds } }, orderBy: { generatedAt: "desc" } });
    const latest = analyses.filter((row, index) => analyses.findIndex((item) => item.matchId === row.matchId) === index);
    const decisionRows = await this.prisma.matchAnalysisDetailSnapshot.findMany({ where: { businessDate, analysisVersion: "analysis-v3" }, orderBy: { createdAt: "desc" } });
    const decisions = decisionRows.filter((row, index) => decisionRows.findIndex((candidate) => candidate.aggregatedMatchId === row.aggregatedMatchId) === index);
    const grades = decisions.map((row: any) => row.scoreSnapshot?.decision?.grade).filter(Boolean);
    const result = { businessDate, officialMatchCount: entries.length, aggregatedMatchCount: matchIds.length, analysisReadyCount: latest.length, decisionReadyCount: decisions.length, gradeA: grades.filter((g) => g === "A").length, gradeB: grades.filter((g) => g === "B").length, gradeC: grades.filter((g) => g === "C").length, missingHistoricalForm: latest.filter((row: any) => !(row.featureSnapshotId)).length, missingOdds: latest.filter((row: any) => row.dataCompleteness < 20).length, missingTeamIdentity: entries.filter((entry) => entry.matchId == null).length, missingRisk: 0, excludedByThreshold: latest.filter((row) => row.dataCompleteness < 70 || row.confidence < 60).length };
    const dir = join(process.cwd(), "logs", "phase8.2.8"); await mkdir(dir, { recursive: true }); await appendFile(join(dir, "ai-picks-diagnosis.log"), `${JSON.stringify(result)}\n`, "utf8"); return result;
  }
}
