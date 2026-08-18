import { Injectable } from "@nestjs/common";
import { appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { PrismaService } from "../../prisma/prisma.service";
import { OfficialMatchListService } from "../match/official-match-list.service";
import { AIDecisionService } from "./ai-decision.service";
import { MatchAnalysisDetailService } from "./match-analysis-detail.service";

export type AnalysisBlockingReason = "MISSING_TEAM_IDENTITY" | "MISSING_HISTORICAL_FORM" | "MISSING_ODDS" | "MISSING_CORE_ANALYSIS" | "MISSING_RISK" | "DATA_NOT_READY" | "OTHER";

@Injectable()
export class AnalysisCoverageBackfillService {
  constructor(private readonly official: OfficialMatchListService, private readonly detail: MatchAnalysisDetailService, private readonly decisions: AIDecisionService) {}

  async run(businessDate: string, options: { force?: boolean } = {}) {
    const response = await this.official.activeResponse("all", businessDate);
    const rows: any[] = [];
    for (const match of response.data) {
      try {
        const analysisId = match.aggregatedMatchId ?? -match.officialEntryIds[0];
        const analysis = await this.detail.get(analysisId, { force: Boolean(options.force) });
        const decision = match.aggregatedMatchId != null ? await this.decisions.get(match.aggregatedMatchId, { force: Boolean(options.force), analysis }) : null;
        rows.push({ aggregatedMatchId: analysisId, displayCode: match.displayCode, teamIdentity: match.matched, historicalForm: Boolean(analysis.sourceCoverage?.historicalForm), odds: Boolean(analysis.sourceCoverage?.odds), risk: Boolean(analysis.sourceCoverage?.risk), coreSnapshot: Boolean(analysis.sourceCoverage?.coreAnalysis), analysisV2: true, analysisV3: Boolean(decision), decision: Boolean(decision), analysisDataLevel: analysis.analysisDataLevel, blockingReason: this.reason(analysis.sourceCoverage, match.matched) });
      } catch (error) {
        rows.push({ aggregatedMatchId: match.matchId, displayCode: match.displayCode, teamIdentity: match.matched, historicalForm: false, odds: match.oddsAvailable, risk: false, coreSnapshot: false, analysisV2: false, analysisV3: false, decision: false, analysisDataLevel: null, blockingReason: "OTHER", error: error instanceof Error ? error.message : String(error) });
      }
    }
    const counts = (key: string) => rows.filter((row) => Boolean(row[key])).length;
    const level = (name: string) => rows.filter((row) => row.analysisDataLevel === name).length;
    const report = { businessDate, officialMatches: rows.length, aggregatedMatches: rows.filter((row) => row.aggregatedMatchId > 0).length, canonicalIdentityReady: counts("teamIdentity"), historicalFormReady: counts("historicalForm"), oddsReady: counts("odds"), coreAnalysisReady: counts("coreSnapshot"), analysisV2Ready: counts("analysisV2"), analysisV3Ready: counts("analysisV3"), decisionReady: counts("decision"), basic: level("BASIC"), partial: level("PARTIAL"), full: level("FULL"), rows };
    const dir = join(process.cwd(), "logs", "phase8.2.8"); await mkdir(dir, { recursive: true }); await appendFile(join(dir, "analysis-coverage.log"), `${JSON.stringify(report)}\n`, "utf8");
    return report;
  }

  private reason(coverage: any, matched: boolean): AnalysisBlockingReason | null {
    if (!matched) return "MISSING_TEAM_IDENTITY";
    if (!coverage?.historicalForm) return "MISSING_HISTORICAL_FORM";
    if (!coverage?.odds) return "MISSING_ODDS";
    if (!coverage?.coreAnalysis) return "MISSING_CORE_ANALYSIS";
    if (!coverage?.risk) return "MISSING_RISK";
    return null;
  }
}
