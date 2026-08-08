import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { AI_ANALYSIS_LANGUAGE_RULES } from "./ai-analysis.prompt";
import { MatchAIFormatter } from "./match-ai.formatter";

@Injectable()
export class AnalysisService {
  constructor(private readonly prisma: PrismaService, private readonly formatter: MatchAIFormatter) {}
  findLatest(matchId: number) {
    return this.prisma.aIAnalysis.findFirst({ where: { matchId }, orderBy: { score: "desc" } });
  }
  async buildChineseAnalysisInput(matchId: number) {
    const match = await this.prisma.match.findUnique({ where: { id: matchId }, include: { homeTeam: true, awayTeam: true } });
    if (!match) return null;
    return {
      systemPrompt: AI_ANALYSIS_LANGUAGE_RULES,
      ...this.formatter.format(match),
    };
  }
}
