import { Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { MatchTimeService } from "../match-time/match-time.service";
import { AIDecisionService } from "./ai-decision.service";
import { RetentionService } from "../user-growth/retention.service";
import { DailyPipelineMetricsService } from "../operational-health/daily-pipeline-metrics.service";

@Injectable()
export class DailyAIReportService {
  private readonly logger = new Logger(DailyAIReportService.name);
  constructor(private readonly prisma: PrismaService, private readonly time: MatchTimeService, private readonly decisions: AIDecisionService, private readonly retention: RetentionService, private readonly metrics: DailyPipelineMetricsService) {}

  async today(date?: string) {
    const businessDate = date ?? this.time.getRange().jingCaiDate;
    const cached = await this.prisma.dailyAIReport.findUnique({ where: { businessDate } });
    const pipelineMetrics = await this.metrics.snapshot(businessDate);
    const latestCount = pipelineMetrics.scannedMatches;
    const cachedTotal = Number((cached?.riskSummary as any)?.totalMatches ?? -1);
    if (cached && cachedTotal === latestCount && (latestCount === 0 || Array.isArray(cached.topMatches) && cached.topMatches.length > 0)) return this.dto(cached, true);
    return this.generate(businessDate);
  }

  async generate(businessDate: string) {
    const picks = await this.decisions.picks(businessDate);
    const snapshots = await this.prisma.matchAnalysisDetailSnapshot.findMany({ where: { businessDate, analysisVersion: "analysis-v3" }, orderBy:{createdAt:"desc"},select: { aggregatedMatchId:true,scoreSnapshot: true, riskLevel: true } });
    const latest = snapshots.filter((snapshot,index)=>snapshots.findIndex(candidate=>candidate.aggregatedMatchId===snapshot.aggregatedMatchId)===index);
    const grades = { A: 0, B: 0, C: 0 }, risks = { low: 0, medium: 0, high: 0, unknown: 0 };
    for (const snapshot of latest) {
      const grade: unknown = (snapshot.scoreSnapshot as any)?.decision?.grade;
      if (grade === "A" || grade === "B" || grade === "C") grades[grade] += 1;
      const key = snapshot.riskLevel.toLowerCase() as keyof typeof risks;
      if (key in risks) risks[key] += 1;
    }
    const pipelineMetrics=await this.metrics.snapshot(businessDate);
    const scannedMatches=pipelineMetrics.scannedMatches,formal=Number(picks.summary?.formalCount??0),observation=Number(picks.summary?.observationCount??0),candidate=Number(picks.summary?.dailyCandidateCount??0);
    const summary = `今日已扫描 ${scannedMatches} 场真实赛事：正式 ${formal} 场、观察 ${observation} 场、候选观察 ${candidate} 场。所有等级均保留原有质量边界。`;
    const riskSummary={grades,risks,totalMatches:scannedMatches,formal,observation,dailyCandidate:candidate,scannedMatches,pipelineMetrics};
    const row = await this.prisma.dailyAIReport.upsert({ where: { businessDate }, create: { businessDate, summary, topMatches: picks.data as unknown as Prisma.InputJsonValue, riskSummary }, update: { summary, topMatches: picks.data as unknown as Prisma.InputJsonValue, riskSummary } });
    await this.notifyUsers(summary);
    return this.dto(row, false);
  }

  @Cron("0 35 10 * * *", { timeZone: "Asia/Shanghai" })
  async daily() { try { await this.today(); } catch (error) { this.logger.error(`DAILY_AI_REPORT_FAILED: ${error instanceof Error ? error.message : String(error)}`); } }

  private dto(row: any, cacheHit: boolean) { return { id: row.id.toString(), businessDate: row.businessDate, summary: row.summary, topMatches: row.topMatches, riskSummary: row.riskSummary, createdAt: row.createdAt.toISOString(), cacheHit, autoExecution: false }; }
  private async notifyUsers(summary: string) { const users=await this.prisma.user.findMany({where:{status:"ACTIVE"},select:{id:true}});await Promise.all(users.map((user)=>this.retention.ensureNotification(user.id,"AI_REPORT","今日 AI 报告已生成",summary))); }
}
