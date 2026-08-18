import { Injectable, Optional } from "@nestjs/common";
import { OddsV2Phase, OddsV2SourceType } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { MatchTimeService } from "../match-time/match-time.service";
import { OfficialMatchIntegrityService } from "../official-match/official-match-integrity.service";
import { DISCLAIMER, PHASE7A } from "./phase7a.config";
import { DecisionTierService, type DecisionTier } from "./decision-tier.service";
import { LocalizedTeamNameService } from "./localized-team-name.service";

type Qualification = "FORMAL" | "OBSERVATION" | "RESEARCH";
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
  decisionTier: Exclude<DecisionTier, "NONE">;
};

@Injectable()
export class ComboEngineV1Service {
  constructor(
    private readonly prisma: PrismaService,
    private readonly time: MatchTimeService,
    private readonly tiers: DecisionTierService,
    private readonly localizedNames: LocalizedTeamNameService = new LocalizedTeamNameService(),
    @Optional() private readonly integrity?: OfficialMatchIntegrityService,
  ) {}

  async generate(input: { businessDate?: string; force?: boolean }) {
    const businessDate = input.businessDate ?? this.time.getRange().jingCaiDate;
    this.time.getChinaLotteryBusinessWindow(businessDate);
    await this.expirePublished(new Date());
    const tierCorrections = await this.reclassifyBusinessDate(businessDate);
    const existing = await this.prisma.comboPlan.findMany({
      where: { businessDate, comboVersion: PHASE7A.comboVersion, status: "PUBLISHED" },
      include: { legs: { include: { analysisSnapshot: true } } },
    });
    if (existing.length) {
      return { status: "ALREADY_GENERATED", businessDate, created: 0, tierCorrections, plans: existing.map((row) => this.dto(row, 100)), externalApiRequests: 0, llmRequests: 0 };
    }
    const generatedAt = new Date();
    const candidates = await this.candidates(businessDate, generatedAt, "FORMAL");
    const created: any[] = [];
    for (const riskMode of ["CONSERVATIVE", "BALANCED", "AGGRESSIVE"] as const) {
      const proposals = this.proposals(candidates, riskMode).slice(0, PHASE7A.combo.riskModes[riskMode].maxPlans);
      for (const proposal of proposals) created.push(await this.createPlan(businessDate, generatedAt, riskMode, proposal,"FORMAL"));
    }
    if(!created.length){
      const observation=await this.candidates(businessDate,generatedAt,"OBSERVATION");
      for(const riskMode of ["CONSERVATIVE","BALANCED","AGGRESSIVE"] as const){const proposal=this.proposals(observation,riskMode).find((row)=>this.tiers.comboTier(row.legs.map((leg)=>leg.decisionTier))==="OBSERVATION");if(proposal){created.push(await this.createPlan(businessDate,generatedAt,riskMode,proposal,"OBSERVATION"));break}}
    }
    if(!created.length){
      const research=await this.candidates(businessDate,generatedAt,"RESEARCH"),proposal=this.researchProposal(research);
      if(proposal)created.push(await this.createPlan(businessDate,generatedAt,"BALANCED",proposal,"RESEARCH"));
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
      include: { legs: { include: { match: { include: { homeTeam: { include: { aliases: true } }, awayTeam: { include: { aliases: true } } } }, analysisSnapshot: true, sportterySnapshot: { include: { selections: true, officialMarketEntry: true } } } } },
      orderBy: [{ riskMode: "asc" }, { comboScore: "desc" }],
    });
    const identityHashes = [...new Set(rows.flatMap((row) => row.legs.map((leg) => leg.sportterySnapshot.identityHash)))];
    const currentRows = await this.prisma.oddsLatestV2.findMany({ where: { identityHash: { in: identityHashes } }, include: { snapshot: { include: { selections: true } } } });
    const currentByIdentity = new Map(currentRows.map((row) => [row.identityHash, row.snapshot]));
    const permitted = access === "ALL" ? rows : rows.slice(0,1);
    const formalPlans=permitted.filter(row=>row.qualification==="FORMAL").map(row=>this.dto(row,virtualAmount,currentByIdentity,access==="ALL"));
    const observationPlans=permitted.filter(row=>row.qualification==="OBSERVATION").map(row=>this.dto(row,virtualAmount,currentByIdentity,access==="ALL"));
    const researchPlans=permitted.filter(row=>row.qualification==="RESEARCH").map(row=>this.dto(row,virtualAmount,currentByIdentity,access==="ALL"));
    const status=formalPlans.length?"FORMAL_AVAILABLE":observationPlans.length?"OBSERVATION_ONLY":researchPlans.length?"RESEARCH_ONLY":"NO_PLAN";
    const diagnosis = { businessDate: date, candidateMatches: new Set([...formalPlans,...observationPlans,...researchPlans].flatMap((plan) => plan.legs.map((leg: any) => leg.matchId))).size, formalCandidates: formalPlans.length, observationCandidates: observationPlans.length,researchCandidates:researchPlans.length, "70TierCandidates": rows.filter((row) => row.dataCompleteness >= 70).length, "60TierCandidates": rows.filter((row) => row.dataCompleteness >= 60).length, comboRejectedReasons: !rows.length ? ["没有至少两场同时具备真实赛事、基础分析和真实赔率的候选"] : [] };
    return { businessDate: date, status, count: permitted.length, totalAvailable: rows.length, access, marketAvailability: await this.marketAvailability(date), virtualAmount, disclaimer: DISCLAIMER, officialPlans:formalPlans,formalPlans, observationPlans,researchPlans, diagnosis, data: permitted.map(row=>this.dto(row,virtualAmount,currentByIdentity,access==="ALL")) };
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
        match: { status: "SCHEDULED", matchTimeUTC: { gt: now } },
      },
      include: { match: { include: { homeTeam: true, awayTeam: true } } },
      orderBy: { generatedAt: "desc" },
    });
    const latestAnalyses = analyses.filter((row, index) => analyses.findIndex((candidate) => candidate.matchId === row.matchId) === index);
    const decisionTiers = await this.tiers.latestForMatches(businessDate, matchIds);
    const odds = await this.prisma.oddsLatestV2.findMany({
      where: { snapshot: { officialMarketEntryId: { in: entryIds }, sourceType: OddsV2SourceType.SPORTTERY, phase: OddsV2Phase.PRE_MATCH, marketKey: { in: ["SPORTTERY_HAD", "SPORTTERY_HHAD"] } } },
      include: { snapshot: { include: { selections: true } } },
    });
    const candidates: Candidate[] = [];
    for (const analysis of latestAnalyses) {
      if (analysis.generatedAt >= analysis.match.matchTimeUTC) continue;
      const decisionTier = decisionTiers.get(analysis.matchId) ?? "NONE";
      if (decisionTier === "NONE" || (qualification === "FORMAL" && decisionTier !== "FORMAL")) continue;
      if (qualification === "OBSERVATION" && (decisionTier === "DAILY_CANDIDATE" || (decisionTier === "OBSERVATION" && !bookmakerMatchIds?.has(analysis.matchId)))) continue;
      for (const latest of odds.filter((row) => {
        const snapshot = row.snapshot;
        const observedAt = row.sourceUpdatedAt ?? row.lastSeenAt;
        return snapshot.matchId === analysis.matchId && snapshot.capturedAt < analysis.match.matchTimeUTC && snapshot.capturedAt <= now && (qualification==="RESEARCH"||now.getTime() - observedAt.getTime() <= snapshot.freshnessThresholdSecs * 1000);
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
            decisionTier,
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

  private researchProposal(candidates:Candidate[]){
    const unique=[...candidates].sort((a,b)=>(b.completeness+b.confidence+b.modelProbability*100)-(a.completeness+a.confidence+a.modelProbability*100)).filter((row,index,all)=>all.findIndex(candidate=>candidate.matchId===row.matchId)===index);
    const proposals=this.combinations(unique,2).filter((legs)=>this.tiers.comboTier(legs.map((leg)=>leg.decisionTier))==="RESEARCH").map((best)=>{const totalOdds=best.reduce((value,row)=>value*row.odds,1),probability=best.reduce((value,row)=>value*row.modelProbability,1),completeness=Math.round(best.reduce((value,row)=>value+row.completeness,0)/best.length);return{legs:best,comboType:best.some(row=>row.marketType==="SPORTTERY_HHAD")?"TWO_LEG_MIXED":"TWO_LEG_STANDARD",riskMode:"BALANCED",totalOdds,probability,completeness,comboScore:(completeness+best.reduce((value,row)=>value+row.confidence,0)/best.length)/2}}).sort((a,b)=>b.comboScore-a.comboScore);
    return proposals[0]??null;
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

  private async createPlan(businessDate: string, generatedAt: Date, riskMode: string, proposal: any,qualification:Qualification) {
    const authoritativeTier = this.tiers.comboTier(proposal.legs.map((leg: Candidate) => leg.decisionTier));
    if (!authoritativeTier || authoritativeTier !== qualification) throw new Error(`COMBO_TIER_MISMATCH:${qualification}:${authoritativeTier ?? "INVALID"}`);
    const expiresAt = new Date(Math.min(...proposal.legs.map((leg: Candidate) => leg.kickoff.getTime())));
    const row = await this.prisma.comboPlan.create({
      data: { businessDate, riskMode, comboType: proposal.comboType, comboVersion: PHASE7A.comboVersion,qualification:authoritativeTier, totalOdds: proposal.totalOdds, modelHitProbability: proposal.probability, dataCompleteness: proposal.completeness, comboScore: proposal.comboScore, status: "PUBLISHED", generatedAt, expiresAt, lockedAt: generatedAt, legs: { create: proposal.legs.map((leg: Candidate) => ({ matchId: leg.matchId, analysisSnapshotId: leg.analysisId, sportterySnapshotId: leg.snapshotId, marketType: leg.marketType, selection: leg.selection, lineKey: leg.lineKey, lineValue: leg.lineValue, officialOdds: leg.odds, decisionTierAtCreation: leg.decisionTier, modelProbability: leg.modelProbability, marketProbability: leg.marketProbability, edge: leg.edge, legScore: Math.max(0, 100 * (leg.modelProbability * 0.35 + Math.max(0, leg.edge) * 2 + leg.confidence / 100 * 0.25 + leg.completeness / 100 * 0.2)) })) } },
      include: { legs: { include: { analysisSnapshot: true } } },
    });
    return this.dto(row, 100);
  }

  async reclassifyBusinessDate(businessDate: string) {
    const rows = await this.prisma.comboPlan.findMany({ where: { businessDate, status: { in: ["PUBLISHED", "EXPIRED"] } }, include: { legs: true } });
    const decisionTiers = await this.tiers.latestForMatches(businessDate, rows.flatMap((row) => row.legs.map((leg) => leg.matchId)));
    const corrections: Array<{ comboId: string; originalTier: string; correctedTier: string; legs: Array<{ matchId: number; tier: DecisionTier }> }> = [];
    for (const row of rows) {
      if (row.legs.some((leg) => leg.result != null)) continue;
      const legs = row.legs.map((leg) => ({ matchId: leg.matchId, tier: decisionTiers.get(leg.matchId) ?? "NONE" }));
      const corrected = this.tiers.comboTier(legs.map((leg) => leg.tier));
      await this.prisma.$transaction(async (tx) => {
        for (const leg of row.legs) await tx.comboLeg.update({ where: { id: leg.id }, data: { decisionTierAtCreation: decisionTiers.get(leg.matchId) ?? "NONE" } });
        await tx.comboPlan.update({ where: { id: row.id }, data: {
          originalQualification: row.originalQualification ?? row.qualification,
          qualification: corrected ?? row.qualification,
          status: corrected ? row.status : "INVALIDATED",
          tierAuditJson: { correctedAt: new Date().toISOString(), originalTier: row.originalQualification ?? row.qualification, previousTier: row.qualification, correctedTier: corrected ?? "INVALID", reason: "DERIVED_FROM_AUTHORITATIVE_DECISION_TIERS", legs },
        } });
      });
      if (corrected && corrected !== row.qualification) corrections.push({ comboId: row.id.toString(), originalTier: row.qualification, correctedTier: corrected, legs });
    }
    return { businessDate, checked: rows.length, corrections, violations: corrections.length };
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
      id: row.id.toString(), businessDate: row.businessDate, qualification: row.qualification??"FORMAL", riskMode: row.riskMode, comboType: row.comboType, comboVersion: row.comboVersion,
      generatedAt: row.generatedAt.toISOString(), expiresAt: row.expiresAt.toISOString(), lockedAt: row.lockedAt.toISOString(), totalOdds,
      modelHitProbability: Number(row.modelHitProbability), dataCompleteness: row.dataCompleteness,
      confidence: Math.round(legs.reduce((sum: number, leg: any) => sum + Number(leg.analysisSnapshot?.confidence ?? PHASE7A.combo.minimumConfidence), 0) / Math.max(1, legs.length)),
      comboScore: Number(row.comboScore), status: row.status,
      legs: legs.map((leg: any) => {
        const current = currentByIdentity.get(leg.sportterySnapshot?.identityHash);
        const currentSelection = current?.selections?.find((selection: any) => selection.selectionKey === leg.selection);
        const entry = leg.sportterySnapshot?.officialMarketEntry;
        const identity = leg.match ? this.localizedNames.leg(leg.match, entry) : null;
        const marketLabel = { SPORTTERY_HAD: "胜平负", SPORTTERY_HHAD: "让球胜平负", SPORTTERY_TTG: "总进球", SPORTTERY_HAFU: "半全场" }[leg.marketType as string] ?? leg.marketType;
        const selectionLabel = { HOME: "主胜", DRAW: "平", AWAY: "客胜" }[leg.selection as string] ?? leg.selection;
        return {
          id: leg.id.toString(), matchId: leg.matchId, aggregatedMatchId: entry?.aggregateId?.toString?.() ?? null, officialEntryId: entry?.id ?? null, lotteryCode: entry?.officialCode ?? null, officialCode: entry?.officialCode ?? null,
          homeTeamNameZh: identity?.homeTeamNameZh ?? null, awayTeamNameZh: identity?.awayTeamNameZh ?? null, displayMatchName: identity?.displayMatchName ?? null, identitySource: identity?.identitySource ?? null, leagueNameZh: entry?.leagueName ?? leg.match?.leagueNameZh ?? leg.match?.league ?? null, kickoffTime: entry?.kickoffTime?.toISOString?.() ?? leg.match?.matchTimeUTC?.toISOString?.() ?? null,
          match: leg.match ? { league: entry?.leagueName ?? leg.match.leagueNameZh ?? leg.match.league, home: identity?.homeTeamNameZh, away: identity?.awayTeamNameZh, kickoff: entry?.kickoffTime?.toISOString?.() ?? leg.match.matchTimeUTC.toISOString() } : undefined,
          marketType: leg.marketType, selection: revealSelection ? leg.selection : "LOCKED_FOR_PRO", lineKey: revealSelection ? leg.lineKey : null,
          marketLabel, selectionLabel: revealSelection ? selectionLabel : "会员可见", odds: Number(leg.officialOdds), tier: leg.decisionTierAtCreation,
          lineValue: revealSelection && leg.lineValue != null ? Number(leg.lineValue) : null, officialOdds: Number(leg.officialOdds),
          currentOdds: currentSelection?.odds == null ? null : Number(currentSelection.odds), oddsMovement: currentSelection?.odds == null ? null : Number(currentSelection.odds) - Number(leg.officialOdds),
          modelProbability: revealSelection ? Number(leg.modelProbability) : null, marketProbability: revealSelection ? Number(leg.marketProbability) : null,
          edge: revealSelection ? Number(leg.edge) : null, legScore: revealSelection ? Number(leg.legScore) : null, result: leg.result,
        };
      }),
      virtualExample: { amount, theoreticalReturn: amount * totalOdds, theoreticalProfit: amount * (totalOdds - 1), theoreticalRoiPercent: (totalOdds - 1) * 100 },
      publicChallengeEligible: true,notice:row.qualification==="RESEARCH"?"研究组合：基于真实比赛、基础分析与锁定真实赔率，仅用于虚拟模拟。":row.qualification==="OBSERVATION"?"观察组合：未达到正式组合阈值，仅用于虚拟模拟。":null,
      paywall: revealSelection ? null : { requiredTier: "PRO", cta: "解锁完整方案" },
    };
  }
}
