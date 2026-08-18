import { BadRequestException, Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { MatchTimeService } from "../match-time/match-time.service";
import { PermissionService } from "./permission.service";

export const AI_HISTORY_ACTIONS = ["VIEW_ANALYSIS", "VIEW_PICK", "VIEW_REVIEW"] as const;
export const TASK_TYPES = ["VIEW_PICK", "FAVORITE_MATCH", "VIEW_ANALYSIS"] as const;
export type AIHistoryAction = typeof AI_HISTORY_ACTIONS[number];
export type DailyTaskType = typeof TASK_TYPES[number];
type QuotaKind = "ANALYSIS" | "REVIEW";

@Injectable()
export class RetentionService {
  constructor(private readonly prisma: PrismaService, private readonly time: MatchTimeService, private readonly permissions: PermissionService) {}

  businessDate() { return this.time.getRange().jingCaiDate; }

  async quota(userId: number) {
    const date = this.businessDate(), membership = await this.permissions.membership(userId);
    const row = await this.prisma.userQuota.upsert({ where: { userId_date: { userId, date } }, create: { userId, date }, update: {} });
    const unlimited = membership.plan === "PRO" || membership.plan === "PRO_PLUS";
    return { date, plan: membership.plan, unlimited, analysis: { used: row.analysisCount, limit: unlimited ? null : 3, remaining: unlimited ? null : Math.max(0, 3 - row.analysisCount) }, review: { used: row.reviewCount, limit: unlimited ? null : 1, remaining: unlimited ? null : Math.max(0, 1 - row.reviewCount) } };
  }

  async consume(userId: number, kind: QuotaKind) {
    const membership = await this.permissions.membership(userId);
    if (membership.plan === "PRO" || membership.plan === "PRO_PLUS") return { allowed: true, ...(await this.quota(userId)) };
    const date = this.businessDate(), field = kind === "ANALYSIS" ? "analysisCount" : "reviewCount", limit = kind === "ANALYSIS" ? 3 : 1;
    await this.prisma.userQuota.upsert({ where: { userId_date: { userId, date } }, create: { userId, date }, update: {} });
    const updated = await this.prisma.userQuota.updateMany({ where: { userId, date, [field]: { lt: limit } }, data: { [field]: { increment: 1 } } });
    return { allowed: updated.count === 1, ...(await this.quota(userId)) };
  }

  async recordHistory(userId: number, aggregatedMatchId: number, action: AIHistoryAction) {
    if (!AI_HISTORY_ACTIONS.includes(action)) throw new BadRequestException("INVALID_AI_HISTORY_ACTION");
    const row = await this.prisma.userAIHistory.create({ data: { userId, aggregatedMatchId, action } });
    return { id: row.id.toString(), aggregatedMatchId, action, createdAt: row.createdAt.toISOString() };
  }

  async history(userId: number) {
    const rows = await this.prisma.userAIHistory.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 50 });
    const matchIds = [...new Set(rows.map((row) => row.aggregatedMatchId))];
    const matches = await this.prisma.match.findMany({ where: { id: { in: matchIds } }, select: { id: true, leagueNameZh: true, league: true, homeTeamNameZh: true, awayTeamNameZh: true, homeTeam: { select: { name: true } }, awayTeam: { select: { name: true } } } });
    const map = new Map(matches.map((match) => [match.id, match]));
    return { count: rows.length, data: rows.map((row) => { const match = map.get(row.aggregatedMatchId); return { id: row.id.toString(), aggregatedMatchId: row.aggregatedMatchId, action: row.action, createdAt: row.createdAt.toISOString(), match: match ? { league: match.leagueNameZh ?? match.league, home: match.homeTeamNameZh ?? match.homeTeam.name, away: match.awayTeamNameZh ?? match.awayTeam.name } : null }; }) };
  }

  async completeTask(userId: number, taskType: DailyTaskType) {
    if (!TASK_TYPES.includes(taskType)) throw new BadRequestException("INVALID_TASK_TYPE");
    const businessDate = this.businessDate(), reward = ({ VIEW_PICK: "成长值 +5", FAVORITE_MATCH: "成长值 +10", VIEW_ANALYSIS: "成长值 +10" } as const)[taskType];
    const existing = await this.prisma.dailyTask.findUnique({ where: { userId_businessDate_taskType: { userId, businessDate, taskType } } });
    const row = existing ?? await this.prisma.dailyTask.create({ data: { userId, businessDate, taskType, status: "COMPLETED", reward, completedAt: new Date() } });
    if (!existing) await this.ensureNotification(userId, "SYSTEM", "每日任务已完成", `任务奖励：${reward}。奖励仅用于产品成长记录，不具备现金价值。`);
    return { id: row.id.toString(), taskType, status: "COMPLETED", reward, duplicate: Boolean(existing) };
  }

  async tasks(userId: number) {
    const businessDate = this.businessDate(), rows = await this.prisma.dailyTask.findMany({ where: { userId, businessDate } });
    const map = new Map(rows.map((row) => [row.taskType, row]));
    return { businessDate, data: TASK_TYPES.map((taskType) => ({ taskType, status: map.get(taskType)?.status ?? "PENDING", reward: map.get(taskType)?.reward ?? ({ VIEW_PICK: "成长值 +5", FAVORITE_MATCH: "成长值 +10", VIEW_ANALYSIS: "成长值 +10" } as const)[taskType] })) };
  }

  async notifications(userId: number) {
    const rows = await this.prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 50 });
    return { unread: rows.filter((row) => row.readStatus === "UNREAD").length, data: rows.map((row) => ({ ...row, id: row.id.toString(), createdAt: row.createdAt.toISOString() })) };
  }

  async ensureNotification(userId: number, type: "AI_REPORT" | "MATCH_UPDATE" | "SYSTEM", title: string, content: string) {
    const date = this.businessDate();
    const existing = await this.prisma.notification.findFirst({ where: { userId, type, title, createdAt: { gte: this.time.getRange(date).startUTC, lt: this.time.getRange(date).endUTC } } });
    return existing ?? this.prisma.notification.create({ data: { userId, type, title, content } });
  }
}
