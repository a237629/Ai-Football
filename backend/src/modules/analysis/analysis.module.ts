import { Module } from "@nestjs/common";
import { AnalysisService } from "./analysis.service";
import { MatchAIFormatter } from "./match-ai.formatter";

@Module({ providers: [AnalysisService, MatchAIFormatter], exports: [AnalysisService, MatchAIFormatter] })
export class AnalysisModule {}
