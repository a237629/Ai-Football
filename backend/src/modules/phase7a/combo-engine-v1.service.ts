import { Injectable, Optional } from "@nestjs/common";
import { OddsV2Phase, OddsV2SourceType } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { MatchTimeService } from "../match-time/match-time.service";
import { OfficialMatchIntegrityService } from "../official-match/official-match-integrity.service";
import { DISCLAIMER, PHASE7A } from "./phase7a.config";

type Qualification = "OFFICIAL" | "OBSERVATION";
type Candidate = {
  matchId: number;
  officialCode: string;
  match: { league: string; home: string; away: string; kickoff: string };
  analysisId: bigint;
  snapshotId: bigint;
  marketType: string;
  selection: string;
  lineKey: string;
  lineValue: number | null;
  odds: number;
  modelProbability: number;
  marketProbability: number;
  edge: number;
  completeness: number;
  confidence: number;
  freshness: number;
  kickoff: Date;
};

@Injectable()
export class ComboEngineV1Service {
  constructor(
    private readonly prisma: PrismaService,
    private readonly time: MatchTimeService,
    @Optional() private readonly integrity?: OfficialMatchIntegrityService,
  ) {}

  async generate(input: { businessDate?: string; force?: boolean }) {
    const businessDate = input.businessDate ?? this.time.getRange().jingCaiDate;
    this.time.getChinaLotteryBusinessWindow(businessDate);
    await this.expirePublished(new Date());
    const existing = await this.prisma.comboPlan.findMany({
      where: { businessDate, comboVersion: PHASE7A.comboVersion, status: "PUBLISHED" },
      include: { legs: { include: { analysisSnapshot: true } } },
    });
    if (existing.length && !input.force) {
      return { status: "ALREADY_GENERATED", businessDate, created: 0, plans: existing.map((row) => this.dto(row, 100)), externalApiRequests: 0, llmRequests: 0 };
    }
    const generatedAt = new Date();
    const candidates = await this.candidates(businessDate, generatedAt, "OFFICIAL");
    const created: any[] = [];
    for (const riskMode of ["CONSERVATIVE", "BALANCED", "AGGRESSIVE"] as const) {
      const proposals = this.proposals(candidates, riskMode).slice(0, PHASE7A.combo.riskModes[riskMode].maxPlans);
      for (const proposal of proposals) created.push(await this.createPlan(businessDate, generatedAt, riskMode, proposal));
    }
    const byMode = Object.fromEntries(["CONSERVATIVE", "BALANCED", "AGGRESSIVE"].map((mode) => [mode, created.filter((row) => row.riskMode === mode).length]));
    return {
      status: created.length ? "CREATED" : "NO_VALID_COMBO",
      businessDate,
      marketAvailability: await this.marketAvailability(businessDate),
      candidateMatches: new Set(candidates.map((row) => row.matchId)).size,
      candidateLegs: candidates.length,
      candidateMarkets: { HAD: candidates.filter((row) => row.marketType === "SPORTTERY_HAD").length, HHAD: candidates.filter((row) => row.marketType === "SPORTTERY_HHAD").length },
      created,
      byMode,
      plans: created,
      disclaimer: DISCLAIMER,
      externalApiRequests: 0,
      llmRequests: 0,
    };
  }

  async today(businessDate?: string, amount = 100, access: "FREE" | "ALL" = "FREE") {
    const date = businessDate ?? this.time.getRange().jingCaiDate;
    await this.expirePublished(new Date());
    const virtualAmount = [20, 50, 100, 200].includes(amount) ? amount : 100;
    const rows = await this.prisma.comboPlan.findMany({
      where: { businessDate: date, status: "PUBLISHED" },
      include: { legs: { include: { match: { include: { homeTeam: true, awayTeam: true } }, analysisSnapshot: true, sportterySnapshot: { include: { selections: true, officialMarketEntry: true } } } } },
      orderBy: [{ riskMode: "asc" }, { comboScore: "desc" }],
    });
    const identityHashes = [...new Set(rows.flatMap((row) => row.legs.map((leg) => leg.sportterySnapshot.identityHash)))];
    const currentRows = await this.prisma.oddsLatestV2.findMany({ where: { identityHash: { in: identityHashes } }, include: { snapshot: { include: { selections: true } } } });
    const currentByIdentity = new Map(currentRows.map((row) => [row.identityHash, row.snapshot]));
    const visible = access === "ALL" ? rows : rows.filter((row) => row.riskMode === "CONSERVATIVE").slice(0, 1);
    const officialPlans = visible.map((row) => this.dto(row, virtualAmount, currentByIdentity, access === "ALL"));
    const observationPlans = await this.observationPlans(date, virtualAmount);
    const status = officialPlans.length ? "OFFICIAL_AVAILABLE" : observationPlans.length ? "OBSERVATION_ONLY" : "NO_PLAN";
    const diagnosis = { businessDate: date, candidateMatches: new Set([...officialPlans, ...observationPlans].flatMap((plan) => plan.legs.map((leg: any) => leg.matchId))).size, formalCandidates: rows.length, observationCandidates: observationPlans.length, "70TierCandidates": rows.filter((row) => row.dataCompleteness >= 70).length, "60TierCandidates": rows.filter((row) => row.dataCompleteness >= 60).length, comboRejectedReasons: !rows.length && !observationPlans.length ? ["没有真实候选同时满足赔率、数据完整度和组合区间"] : [] };
    return { businessDate: date, status, count: officialPlans.length, totalAvailable: rows.length, access, marketAvailability: await this.marketAvailability(date), virtualAmount, disclaimer: DISCLAIMER, officialPlans, observationPlans, diagnosis, data: officialPlans };
  }

  private async candidates(businessDate: string, now: Date, qualification: Qualification): Promise<Candidate[]> {
    const audit = this.integrity ? await this.integrity.audit(businessDate) : { problems: [] };
    const conflictedEntryIds = new Set(audit.problems.map((problem) => problem.officialEntryId));
    const entries = (await this.prisma.officialMarketEntry.findMany({
      where: { businessDate, marketType: "JINGCAI", matchStatus: "MATCHED", matchId: { not: null }, playTypes: { hasSome: ["HAD", "HAD_HANDICAP"] } },
      select: { id: true, matchId: true, officialCode: true },
    })).filter((entry) => !conflictedEntryIds.has(entry.id));
    const entryById = new Map(entries.map((entry) => [entry.id, entry]));
    const entryIds = entries.map((entry) => entry.id);
    const matchIds = [...new Set(entries.flatMap((entry) => entry.matchId == null ? [] : [entry.matchId]))];
    const bookmakerMatchIds = qualification === "OBSERVATION"
      ? new Set((await this.prisma.oddsLatestV2.findMany({ where: { snapshot: { matchId: { in: matchIds }, sourceType: OddsV2SourceType.BOOKMAKER, phase: OddsV2Phase.PRE_MATCH } }, select: { snapshot: { select: { matchId: true } } } })).flatMap((row) => row.snapshot.matchId == null ? [] : [row.snapshot.matchId]))
      : null;
    const analyses = await this.prisma.matchAnalysisSnapshot.findMany({
      where: {
        matchId: { in: matchIds },
        ...(qualification === "OFFICIAL" ? { dataCompleteness: { gte: PHASE7A.combo.minimumCompleteness }, confidence: { gte: PHASE7A.combo.minimumConfidence } } : {}),
        match: { status: "SCHEDULED", matchTimeUTC: { gt: now } },
      },
      include: { match: { include: { homeTeam: true, awayTeam: true } } },
      orderBy: { generatedAt: "desc" },
    });
    const latestAnalyses = analyses.filter((row, index) => analyses.findIndex((candidate) => candidate.matchId === row.matchId) === index);
    const odds = await this.prisma.oddsLatestV2.findMany({
      where: { snapshot: { officialMarketEntryId: { in: entryIds }, sourceType: OddsV2SourceType.SPORTTERY, phase: OddsV2Phase.PRE_MATCH, marketKey: { in: ["SPORTTERY_HAD", "SPORTTERY_HHAD"] } } },
      include: { snapshot: { include: { selections: true } } },
    });
    const candidates: Candidate[] = [];
    for (const analysis of latestAnalyses) {
      if (analysis.generatedAt >= analysis.match.matchTimeUTC) continue;
      const alreadyOfficial = analysis.dataCompleteness >= PHASE7A.combo.minimumCompleteness && analysis.confidence >= PHASE7A.combo.minimumConfidence;
      if (qualification === "OBSERVATION" && (alreadyOfficial || !bookmakerMatchIds?.has(analysis.matchId))) continue;
      for (const latest of odds.filter((row) => {
        const snapshot = row.snapshot;
        const observedAt = row.sourceUpdatedAt ?? row.lastSeenAt;
        return snapshot.matchId === analysis.matchId && snapshot.capturedAt < analysis.match.matchTimeUTC && snapshot.capturedAt <= now && now.getTime() - observedAt.getTime() <= snapshot.freshnessThresholdSecs * 1000;
      })) {
        const snapshot = latest.snapshot;
        const observedAt = latest.sourceUpdatedAt ?? latest.lastSeenAt;
        const model = this.probabilities(analysis, snapshot.marketKey, snapshot.lineValue == null ? null : Number(snapshot.lineValue));
        const market = this.implied(snapshot.selections);
        if (!model || !market) continue;
        for (const selection of snapshot.selections) {
          const key = selection.selectionKey as "HOME" | "DRAW" | "AWAY";
          const oddsValue = selection.odds == null ? null : Number(selection.odds);
          if (!oddsValue || oddsValue <= 1 || selection.suspended || !model[key] || !market[key]) continue;
          candidates.push({
            matchId: analysis.matchId,
            officialCode: entryById.get(snapshot.officialMarketEntryId!)?.officialCode ?? "",
            match: { league: analysis.match.leagueNameZh ?? analysis.match.league, home: analysis.match.homeTeamNameZh ?? analysis.match.homeTeam.name, away: analysis.match.awayTeamNameZh ?? analysis.match.awayTeam.name, kickoff: analysis.match.matchTimeUTC.toISOString() },
            analysisId: analysis.id,
            snapshotId: snapshot.id,
            marketType: snapshot.marketKey,
            selection: key,
            lineKey: snapshot.lineKey,
            lineValue: snapshot.lineValue == null ? null : Number(snapshot.lineValue),
            odds: oddsValue,
            modelProbability: model[key],
            marketProbability: market[key],
            edge: model[key] - market[key],
            completeness: analysis.dataCompleteness,
            confidence: analysis.confidence,
            freshness: Math.max(0, 1 - (now.getTime() - observedAt.getTime()) / Math.max(1, snapshot.freshnessThresholdSecs * 1000)),
            kickoff: analysis.match.matchTimeUTC,
          });
        }
      }
    }
    return candidates;
  }

  private async observationPlans(businessDate: string, amount: number) {
    const candidates = await this.candidates(businessDate, new Date(), "OBSERVATION");
    const plans: any[] = [];
    for (const riskMode of ["CONSERVATIVE", "BALANCED", "AGGRESSIVE"] as const) {
      for (const [index, row] of this.proposals(candidates, riskMode).slice(0, 1).entries()) {
        const confidence = Math.round(row.legs.reduce((sum: number, leg: Candidate) => sum + leg.confidence, 0) / row.legs.length);
        plans.push({
          id: `observation-${businessDate}-${riskMode}-${index + 1}`,
          businessDate,
          qualification: "OBSERVATION",
          riskMode,
          comboType: row.comboType,
          comboVersion: PHASE7A.comboVersion,
          generatedAt: new Date().toISOString(),
          expiresAt: new Date(Math.min(...row.legs.map((leg: Candidate) => leg.kickoff.getTime()))).toISOString(),
          lockedAt: null,
          totalOdds: row.totalOdds,
          modelHitProbability: row.probability,
          dataCompleteness: row.completeness,
          confidence,
          comboScore: row.comboScore,
          status: "OBSERVATION",
          legs: row.legs.map((leg: Candidate, legIndex: number) => ({ id: `${businessDate}-${riskMode}-${index}-${legIndex}`, officialCode: leg.officialCode, matchId: leg.matchId, match: leg.match, marketType: leg.marketType, selection: leg.selection, lineKey: leg.lineKey, lineValue: leg.lineValue, officialOdds: leg.odds, currentOdds: leg.odds, oddsMovement: 0, modelProbability: leg.modelProbability, marketProbability: leg.marketProbability, edge: leg.edge, result: null })),
          virtualExample: { amount, theoreticalReturn: amount * row.totalOdds, theoreticalProfit: amount * (row.totalOdds - 1), theoreticalRoiPercent: (row.totalOdds - 1) * 100 },
          publicChallengeEligible: false,
          notice: "当前部分数据未达到正式挑战标准，因此仅进入观察区，不计入公开挑战战绩。",
        });
      }
    }
    return plans;
  }

  private proposals(candidates: Candidate[], riskMode: keyof typeof PHASE7A.combo.riskModes) {
    const config = PHASE7A.combo.riskModes[riskMode];
    return [...this.combinations(candidates, 2).map((legs) => ({ legs, type: legs.some((leg) => leg.marketType === "SPORTTERY_HHAD") ? "TWO_LEG_MIXED" : "TWO_LEG_STANDARD" })), ...this.combinations(candidates, 3).map((legs) => ({ legs, type: "THREE_LEG_STANDARD" }))]
      .filter(({ legs }) => new Set(legs.map((leg) => leg.matchId)).size === legs.length)
      .map(({ legs, type }) => this.score(legs, type, riskMode, config))
      .filter((row) => row.totalOdds >= config.minOdds && row.totalOdds <= config.maxOdds)
      .sort((a, b) => b.comboScore - a.comboScore);
  }

  private probabilities(analysis: any, market: string, lineValue: number | null) {
    if (market === "SPORTTERY_HAD") return { HOME: Number(analysis.homeProbability), DRAW: Number(analysis.drawProbability), AWAY: Number(analysis.awayProbability) };
    if (market !== "SPORTTERY_HHAD" || lineValue == null) return null;
    const matrix: any[] = analysis.scoreMatrixJson as any[];
    let HOME = 0, DRAW = 0, AWAY = 0;
    for (const row of matrix) { const adjusted = row.homeGoals + lineValue - row.awayGoals; if (adjusted > 0) HOME += row.probability; else if (adjusted === 0) DRAW += row.probability; else AWAY += row.probability; }
    const sum = HOME + DRAW + AWAY || 1;
    return { HOME: HOME / sum, DRAW: DRAW / sum, AWAY: AWAY / sum };
  }

  private implied(selections: any[]) {
    const rows = selections.filter((selection) => ["HOME", "DRAW", "AWAY"].includes(selection.selectionKey) && selection.odds != null && Number(selection.odds) > 1);
    if (rows.length !== 3) return null;
    const raw = Object.fromEntries(rows.map((selection) => [selection.selectionKey, 1 / Number(selection.odds)]));
    const sum = raw.HOME + raw.DRAW + raw.AWAY;
    return { HOME: raw.HOME / sum, DRAW: raw.DRAW / sum, AWAY: raw.AWAY / sum };
  }

  private combinations<T>(items: T[], size: number): T[][] {
    const result: T[][] = [];
    const walk = (start: number, current: T[]) => {
      if (current.length === size) { result.push([...current]); return; }
      for (let index = start; index < items.length; index += 1) walk(index + 1, [...current, items[index]]);
    };
    walk(0, []);
    return result;
  }

  private score(legs: Candidate[], comboType: string, riskMode: string, config: any) {
    const totalOdds = legs.reduce((product, leg) => product * leg.odds, 1);
    const probability = legs.reduce((product, leg) => product * leg.modelProbability, 1);
    const completeness = Math.round(legs.reduce((sum, leg) => sum + leg.completeness, 0) / legs.length);
    const confidence = legs.reduce((sum, leg) => sum + leg.confidence, 0) / legs.length / 100;
    const edge = legs.reduce((sum, leg) => sum + Math.max(-0.1, leg.edge), 0) / legs.length;
    const target = (config.minOdds + config.maxOdds) / 2;
    const fit = Math.max(0, 1 - Math.abs(totalOdds - target) / (config.maxOdds - config.minOdds));
    const quality = (completeness / 100 + confidence + legs.reduce((sum, leg) => sum + leg.freshness, 0) / legs.length) / 3;
    const comboScore = 100 * (config.probabilityWeight * probability + config.edgeWeight * Math.max(0, edge * 5) + config.qualityWeight * quality + config.fitWeight * fit);
    return { legs, comboType, riskMode, totalOdds, probability, completeness, comboScore };
  }

  private async createPlan(businessDate: string, generatedAt: Date, riskMode: string, proposal: any) {
    const expiresAt = new Date(Math.min(...proposal.legs.map((leg: Candidate) => leg.kickoff.getTime())));
    const row = await this.prisma.comboPlan.create({
      data: { businessDate, riskMode, comboType: proposal.comboType, comboVersion: PHASE7A.comboVersion, totalOdds: proposal.totalOdds, modelHitProbability: proposal.probability, dataCompleteness: proposal.completeness, comboScore: proposal.comboScore, status: "PUBLISHED", generatedAt, expiresAt, lockedAt: generatedAt, legs: { create: proposal.legs.map((leg: Candidate) => ({ matchId: leg.matchId, analysisSnapshotId: leg.analysisId, sportterySnapshotId: leg.snapshotId, marketType: leg.marketType, selection: leg.selection, lineKey: leg.lineKey, lineValue: leg.lineValue, officialOdds: leg.odds, modelProbability: leg.modelProbability, marketProbability: leg.marketProbability, edge: leg.edge, legScore: Math.max(0, 100 * (leg.modelProbability * 0.35 + Math.max(0, leg.edge) * 2 + leg.confidence / 100 * 0.25 + leg.completeness / 100 * 0.2)) })) } },
      include: { legs: { include: { analysisSnapshot: true } } },
    });
    return this.dto(row, 100);
  }

  private async marketAvailability(businessDate: string) {
    const entries = await this.prisma.officialMarketEntry.findMany({ where: { businessDate, marketType: "JINGCAI" }, select: { id: true } });
    const rows = await this.prisma.oddsLatestV2.findMany({ where: { snapshot: { officialMarketEntryId: { in: entries.map((entry) => entry.id) }, sourceType: OddsV2SourceType.SPORTTERY } }, include: { snapshot: true } });
    return Object.fromEntries(["SPORTTERY_HAD", "SPORTTERY_HHAD", "SPORTTERY_CRS", "SPORTTERY_TTG", "SPORTTERY_HAFU"].map((key) => [key, new Set(rows.filter((row) => row.snapshot.marketKey === key).flatMap((row) => row.snapshot.matchId == null ? [] : [row.snapshot.matchId])).size]));
  }

  private async expirePublished(now: Date) {
    await this.prisma.comboPlan.updateMany({ where: { status: "PUBLISHED", expiresAt: { lte: now } }, data: { status: "EXPIRED" } });
  }

  private dto(row: any, amount: number, currentByIdentity = new Map<string, any>(), revealSelection = true) {
    const totalOdds = Number(row.totalOdds);
    const legs = row.legs ?? [];
    return {
      id: row.id.toString(), businessDate: row.businessDate, qualification: "OFFICIAL", riskMode: row.riskMode, comboType: row.comboType, comboVersion: row.comboVersion,
      generatedAt: row.generatedAt.toISOString(), expiresAt: row.expiresAt.toISOString(), lockedAt: row.lockedAt.toISOString(), totalOdds,
      modelHitProbability: Number(row.modelHitProbability), dataCompleteness: row.dataCompleteness,
      confidence: Math.round(legs.reduce((sum: number, leg: any) => sum + Number(leg.analysisSnapshot?.confidence ?? PHASE7A.combo.minimumConfidence), 0) / Math.max(1, legs.length)),
      comboScore: Number(row.comboScore), status: row.status,
      legs: legs.map((leg: any) => {
        const current = currentByIdentity.get(leg.sportterySnapshot?.identityHash);
        const currentSelection = current?.selections?.find((selection: any) => selection.selectionKey === leg.selection);
        return {
          id: leg.id.toString(), officialCode: leg.sportterySnapshot?.officialMarketEntry?.officialCode ?? null, matchId: leg.matchId,
          match: leg.match ? { league: leg.match.leagueNameZh ?? leg.match.league, home: leg.match.homeTeamNameZh ?? leg.match.homeTeam.name, away: leg.match.awayTeamNameZh ?? leg.match.awayTeam.name, kickoff: leg.match.matchTimeUTC.toISOString() } : undefined,
          marketType: leg.marketType, selection: revealSelection ? leg.selection : "LOCKED_FOR_PRO", lineKey: revealSelection ? leg.lineKey : null,
          lineValue: revealSelection && leg.lineValue != null ? Number(leg.lineValue) : null, officialOdds: Number(leg.officialOdds),
          currentOdds: currentSelection?.odds == null ? null : Number(currentSelection.odds), oddsMovement: currentSelection?.odds == null ? null : Number(currentSelection.odds) - Number(leg.officialOdds),
          modelProbability: revealSelection ? Number(leg.modelProbability) : null, marketProbability: revealSelection ? Number(leg.marketProbability) : null,
          edge: revealSelection ? Number(leg.edge) : null, legScore: revealSelection ? Number(leg.legScore) : null, result: leg.result,
        };
      }),
      virtualExample: { amount, theoreticalReturn: amount * totalOdds, theoreticalProfit: amount * (totalOdds - 1), theoreticalRoiPercent: (totalOdds - 1) * 100 },
      publicChallengeEligible: true,
      paywall: revealSelection ? null : { requiredTier: "PRO", cta: "解锁完整方案" },
    };
  }
}
