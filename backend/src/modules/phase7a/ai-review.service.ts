import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { AIDecisionService } from "./ai-decision.service";

@Injectable()
export class AIReviewService {
  constructor(private readonly prisma: PrismaService, private readonly decisions: AIDecisionService) {}

  async get(aggregatedMatchId: number) {
    const match = await this.prisma.match.findUnique({ where: { id: aggregatedMatchId }, select: { id: true, status: true, homeScore: true, awayScore: true } });
    if (!match) throw new NotFoundException("MATCH_NOT_FOUND");
    const prediction = await this.decisions.get(aggregatedMatchId);
    const finished = match.status === "FINISHED";
    const outcome = !finished ? null : match.homeScore > match.awayScore ? "HOME" : match.homeScore < match.awayScore ? "AWAY" : "DRAW";
    const actualResult = finished ? { homeScore: match.homeScore, awayScore: match.awayScore, outcome } : null;
    const review = !finished ? "比赛尚未结束，赛前 AI 决策快照已保存，赛后将基于真实赛果生成复盘。" : this.reviewText(prediction.direction, outcome!);
    const row = await this.prisma.aIReview.upsert({ where: { aggregatedMatchId }, create: { aggregatedMatchId, predictionSnapshot: prediction as unknown as Prisma.InputJsonValue, actualResult: actualResult ? actualResult as Prisma.InputJsonValue : Prisma.JsonNull, review }, update: { actualResult: actualResult ? actualResult as Prisma.InputJsonValue : Prisma.JsonNull, review } });
    return { id: row.id.toString(), aggregatedMatchId, predictionSnapshot: row.predictionSnapshot, actualResult: row.actualResult, review: row.review, status: finished ? "COMPLETED" : "PENDING", createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(), autoExecution: false };
  }

  private reviewText(direction: string, outcome: string) {
    const predicted = direction.includes("主队") ? "HOME" : direction.includes("客队") ? "AWAY" : "NEUTRAL";
    if (predicted === "NEUTRAL") return "赛前观点未形成明确方向。本次复盘保留谨慎判断，并记录真实赛果用于后续质量观察。";
    return predicted === outcome ? "赛前方向与真实赛果一致。本次结果仅用于历史复盘，不代表后续比赛必然重复。" : "赛前方向与真实赛果不一致。建议重点复查数据完整度、赔率变化及赛前风险因素。";
  }
}
