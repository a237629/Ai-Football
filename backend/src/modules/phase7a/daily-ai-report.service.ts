import { Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { MatchTimeService } from "../match-time/match-time.service";
import { AIDecisionService } from "./ai-decision.service";
import { RetentionService } from "../user-growth/retention.service";

@Injectable()
export class DailyAIReportService {
  private readonly logger = new Logger(DailyAIReportService.name);
  constructor(private readonly prisma: PrismaService, private readonly time: MatchTimeService, private readonly decisions: AIDecisionService, private readonly retention: RetentionService) {}

  async today(date?: string) {
    const businessDate = date ?? this.time.getRange().jingCaiDate;
    const cached = await this.prisma.dailyAIReport.findUnique({ where: { businessDate } });
    if (cached) { await this.notifyUsers(cached.summary); return this.dto(cached, true); }
    return this.generate(businessDate);
  }

  async generate(businessDate: string) {
    const picks = await this.decisions.picks(businessDate);
    const snapshots = await this.prisma.matchAnalysisDetailSnapshot.findMany({ where: { businessDate, analysisVersion: "analysis-v3" }, select: { scoreSnapshot: true, riskLevel: true } });
    const grades = { A: 0, B: 0, C: 0 }, risks = { low: 0, medium: 0, high: 0, unknown: 0 };
    for (const snapshot of snapshots) {
      const grade: unknown = (snapshot.scoreSnapshot as any)?.decision?.grade;
      if (grade === "A" || grade === "B" || grade === "C") grades[grade] += 1;
      const key = snapshot.riskLevel.toLowerCase() as keyof typeof risks;
      if (key in risks) risks[key] += 1;
    }
    const summary = `今日共纳入 ${snapshots.length} 场赛事分析，精选 ${picks.count} 场；请结合数据完整度与风险提示理性判断。`;
    const row = await this.prisma.dailyAIReport.upsert({ where: { businessDate }, create: { businessDate, summary, topMatches: picks.data as unknown as Prisma.InputJsonValue, riskSummary: { grades, risks, totalMatches: snapshots.length } }, update: { summary, topMatches: picks.data as unknown as Prisma.InputJsonValue, riskSummary: { grades, risks, totalMatches: snapshots.length } } });
    await this.notifyUsers(summary);
    return this.dto(row, false);
  }

  @Cron("0 35 10 * * *", { timeZone: "Asia/Shanghai" })
  async daily() { try { await this.today(); } catch (error) { this.logger.error(`DAILY_AI_REPORT_FAILED: ${error instanceof Error ? error.message : String(error)}`); } }

  private dto(row: any, cacheHit: boolean) { return { id: row.id.toString(), businessDate: row.businessDate, summary: row.summary, topMatches: row.topMatches, riskSummary: row.riskSummary, createdAt: row.createdAt.toISOString(), cacheHit, autoExecution: false }; }
  private async notifyUsers(summary: string) { const users=await this.prisma.user.findMany({where:{status:"ACTIVE"},select:{id:true}});await Promise.all(users.map((user)=>this.retention.ensureNotification(user.id,"AI_REPORT","今日 AI 报告已生成",summary))); }
}
