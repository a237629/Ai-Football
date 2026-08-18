import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";

export type DecisionTier = "FORMAL" | "OBSERVATION" | "DAILY_CANDIDATE" | "NONE";
export type ComboTier = "FORMAL" | "OBSERVATION" | "RESEARCH";
export const FORMAL_THRESHOLD = "FULL && score>=75 && confidence>=70 && completeness>=75 && risk!=HIGH";

@Injectable()
export class DecisionTierService {
  static readonly FORMAL_THRESHOLD = FORMAL_THRESHOLD;
  constructor(private readonly prisma: PrismaService) {}

  classify(input: { analysisDataLevel: string; score: number; confidence: number; completeness: number; riskLevel: string }): { grade: "A" | "B" | "C"; tier: DecisionTier } {
    const formal = input.analysisDataLevel === "FULL"
      && input.score >= 75
      && input.confidence >= 70
      && input.completeness >= 75
      && input.riskLevel !== "HIGH";
    if (formal) return { grade: "A", tier: "FORMAL" };
    if (input.score >= 55) return { grade: "B", tier: "OBSERVATION" };
    return { grade: "C", tier: "DAILY_CANDIDATE" };
  }

  fromGrade(grade: unknown): DecisionTier {
    return grade === "A" ? "FORMAL" : grade === "B" ? "OBSERVATION" : grade === "C" ? "DAILY_CANDIDATE" : "NONE";
  }

  comboTier(legs: DecisionTier[]): ComboTier | null {
    if (!legs.length || legs.some((tier) => tier === "NONE")) return null;
    if (legs.some((tier) => tier === "DAILY_CANDIDATE")) return "RESEARCH";
    if (legs.some((tier) => tier === "OBSERVATION")) return "OBSERVATION";
    return "FORMAL";
  }

  async latestForMatches(businessDate: string, matchIds: number[]) {
    const rows = await this.prisma.matchAnalysisDetailSnapshot.findMany({
      where: { businessDate, analysisVersion: "analysis-v3", aggregatedMatchId: { in: [...new Set(matchIds)] } },
      orderBy: { createdAt: "desc" },
    });
    const result = new Map<number, DecisionTier>();
    for (const row of rows) if (!result.has(row.aggregatedMatchId)) result.set(row.aggregatedMatchId, this.fromGrade((row.scoreSnapshot as any)?.decision?.grade));
    return result;
  }
}
