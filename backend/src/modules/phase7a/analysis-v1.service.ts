import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { MatchStatus, OddsV2Phase, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { MatchTimeService } from "../match-time/match-time.service";
import { PHASE7A } from "./phase7a.config";
import { standingApplicabilityV2 } from "./feature-applicability-v2";
import { DailyPipelineMetricsService } from "../operational-health/daily-pipeline-metrics.service";

type Probabilities = { home: number; draw: number; away: number };

@Injectable()
export class AnalysisV1Service {
  constructor(private readonly prisma: PrismaService, private readonly time: MatchTimeService, private readonly metrics?: DailyPipelineMetricsService) {}

  async generate(input: { businessDate?: string; matchIds?: number[]; limit?: number }) {
    const businessDate = input.businessDate ?? this.time.getRange().jingCaiDate;
    this.time.getChinaLotteryBusinessWindow(businessDate);
    const generatedAt = new Date();
    const limit = Math.max(1, Math.min(50, input.limit ?? 10));
    const entries = await this.prisma.officialMarketEntry.findMany({
      where: { businessDate, marketType: "JINGCAI", matchId: { not: null }, ...(input.matchIds?.length ? { matchId: { in: input.matchIds } } : {}) },
      select: { matchId: true },
      orderBy: { kickoffTime: "asc" },
    });
    const matchIds = [...new Set(entries.map((entry) => entry.matchId).filter((id): id is number => id != null))].slice(0, limit);
    const matches = await this.prisma.match.findMany({
      where: { id: { in: matchIds }, status: MatchStatus.SCHEDULED, matchTimeUTC: { gt: generatedAt } },
      include: { homeTeam: true, awayTeam: true, dataSources: true },
      orderBy: [{ matchTimeUTC: "asc" }, { id: "asc" }],
    });
    const results = [];
    for (const match of matches) {
      try { results.push(await this.generateOne(match, businessDate, generatedAt)); }
      catch (error) { results.push({ matchId: match.id, status: "FAILED", reason: error instanceof Error ? error.message : String(error) }); }
    }
    return { status: results.some((row: any) => row.status === "CREATED") ? "CREATED" : "NO_ELIGIBLE_MATCH", businessDate, generatedAt: generatedAt.toISOString(), requested: limit, eligibleMatches: matches.length, created: results.filter((row: any) => row.status === "CREATED").length, skipped: matchIds.length - matches.length, externalApiRequests: 0, llmRequests: 0, results };
  }

  async latest(matchId: number) {
    const row = await this.prisma.matchAnalysisSnapshot.findFirst({ where: { matchId }, orderBy: { generatedAt: "desc" }, include: { featureSnapshot: true, match: { include: { homeTeam: true, awayTeam: true } } } });
    if (!row) throw new NotFoundException("NO_ANALYSIS_SNAPSHOT");
    return this.dto(row);
  }

  async latestForTier(matchId: number, tier: string) {
    if (tier !== "FREE") return this.latest(matchId);
    const visible = await this.today(undefined, false, 1);
    if (!visible.data.some((row: any) => row.matchId === matchId)) throw new ForbiddenException({ code: "MEMBERSHIP_REQUIRED", requiredTier: "PRO", cta: "升级 Pro" });
    return this.latest(matchId);
  }

  async history(matchId: number) {
    const rows = await this.prisma.matchAnalysisSnapshot.findMany({ where: { matchId }, orderBy: { generatedAt: "desc" }, include: { featureSnapshot: true, match: { include: { homeTeam: true, awayTeam: true } } } });
    return { matchId, count: rows.length, data: rows.map((row) => this.dto(row)) };
  }

  async historyForTier(matchId: number, tier: string) {
    if (tier !== "FREE") return this.history(matchId);
    const latest = await this.latestForTier(matchId, tier);
    return { matchId, count: 1, totalAvailable: await this.prisma.matchAnalysisSnapshot.count({ where: { matchId } }), data: [latest] };
  }

  async today(businessDate?: string, featuredOnly = false, maxItems?: number) {
    const date = businessDate ?? this.time.getRange().jingCaiDate;
    const entries = await this.prisma.officialMarketEntry.findMany({ where: { businessDate: date, marketType: "JINGCAI", matchId: { not: null } }, select: { matchId: true } });
    const matchIds = [...new Set(entries.map((entry) => entry.matchId).filter((id): id is number => id != null))];
    const rows = await this.prisma.matchAnalysisSnapshot.findMany({
      where: { matchId: { in: matchIds }, ...(featuredOnly ? { dataCompleteness: { gte: PHASE7A.featured.minimumCompleteness }, confidence: { gte: PHASE7A.featured.minimumConfidence } } : {}) },
      orderBy: [{ generatedAt: "desc" }],
      include: { featureSnapshot: true, match: { include: { homeTeam: true, awayTeam: true } } },
    });
    const unique = rows.filter((row, index) => rows.findIndex((candidate) => candidate.matchId === row.matchId) === index).sort((a, b) => a.match.matchTimeUTC.getTime() - b.match.matchTimeUTC.getTime());
    const visible = maxItems == null ? unique : unique.slice(0, maxItems);
    const pipelineMetrics = this.metrics ? await this.metrics.snapshot(date) : null;
    return { businessDate: date, status: visible.length ? "READY" : "EMPTY", thresholds: PHASE7A.featured, count: visible.length, totalAvailable: unique.length, pipelineMetrics, data: visible.map((row) => this.dto(row)), externalApiRequests: 0, llmRequests: 0 };
  }

  private async generateOne(match: any, businessDate: string, generatedAt: Date) {
    if (generatedAt >= match.matchTimeUTC) throw new BadRequestException("LOOK_AHEAD_BLOCKED_GENERATED_AT_NOT_BEFORE_KICKOFF");
    const fixtureId = match.dataSources[0]?.externalId ?? null;
    const [homeForm, awayForm, h2h, homeStanding, awayStanding, availability, oddsRows, leagueBaseline] = await Promise.all([
      this.form(match.homeTeamId, generatedAt), this.form(match.awayTeamId, generatedAt), this.h2h(match.homeTeamId, match.awayTeamId, generatedAt),
      this.standing(match.leagueId, match.homeTeamId, generatedAt), this.standing(match.leagueId, match.awayTeamId, generatedAt),
      this.availability(match.id, generatedAt), this.odds(match.id, generatedAt), this.scoringBaseline(match.leagueId, generatedAt),
    ]);
    const sporttery = oddsRows.filter((row) => row.sourceType === "SPORTTERY");
    const bookmaker = oddsRows.filter((row) => row.sourceType === "BOOKMAKER" && PHASE7A.bookmakerNames.includes(row.bookmaker?.name as any));
    const movement = await this.movement(match.id, generatedAt);
    const standingsApplicability = await this.standingsApplicability(match, businessDate, Boolean(homeStanding), Boolean(awayStanding));
    const breakdown = this.completeness({ sporttery, bookmaker, homeStanding, awayStanding, homeForm, awayForm, h2h, availability, movement, standingsApplicability });
    const feature = await this.prisma.matchFeatureSnapshot.create({ data: {
      matchId: match.id, fixtureId, businessDate, generatedAt, kickoff: match.matchTimeUTC, featureVersion: PHASE7A.featureVersion,
      standingsJson: this.json({ home: homeStanding, away: awayStanding }), recentFormJson: this.json({ home: homeForm, away: awayForm }), h2hJson: this.json(h2h), availabilityJson: this.json(availability),
      sportteryOddsJson: this.json(sporttery), bookmakerOddsJson: this.json(bookmaker.filter((row) => row.marketKey === "MATCH_WINNER")), asianOddsJson: this.json(bookmaker.filter((row) => row.marketKey === "ASIAN_HANDICAP")), totalsOddsJson: this.json(bookmaker.filter((row) => row.marketKey === "OVER_UNDER")),
      marketMovementJson: this.json(movement), dataCompletenessScore: breakdown.normalizedScore, dataCompletenessBreakdownJson: this.json(breakdown),
    } });
    const poisson = this.poisson(homeForm, awayForm, homeStanding, awayStanding, leagueBaseline);
    const formModel = this.formModel(homeForm, awayForm);
    const strengthModel = this.strengthModel(homeStanding, awayStanding);
    const market = this.marketModel(bookmaker);
    const sportteryMarket = this.sportteryModel(sporttery);
    const ensemble = this.ensemble({ poisson: poisson.matchWinner, form: formModel, strength: strengthModel, market: market.consensus });
    const marketReference = market.consensus ?? sportteryMarket.probabilities;
    const edge = marketReference ? { home: ensemble.probabilities.home - marketReference.home, draw: ensemble.probabilities.draw - marketReference.draw, away: ensemble.probabilities.away - marketReference.away } : null;
    const staleOdds = [...sporttery, ...bookmaker].some((row) => generatedAt.getTime() - new Date(row.sourceUpdatedAt ?? row.lastSeenAt ?? row.capturedAt).getTime() > row.freshnessThresholdSecs * 1000);
    const agreement = this.agreement(ensemble.components.map((item) => item.probabilities));
    const marketCoverage = Math.min(1, new Set(bookmaker.filter((row) => row.marketKey === "MATCH_WINNER").map((row) => row.bookmaker?.name)).size / 4);
    const confidence = Math.round(this.clamp(breakdown.normalizedScore * 0.45 + agreement * 100 * 0.25 + marketCoverage * 100 * 0.2 + (staleOdds ? 0 : 100) * 0.1, 0, 100));
    const flags = [
      ...(breakdown.normalizedScore < 60 ? ["LOW_DATA_COMPLETENESS"] : []), ...(agreement < 0.65 ? ["MODEL_DISAGREEMENT"] : []), ...(marketCoverage < 0.5 ? ["LOW_MARKET_COVERAGE"] : []), ...(staleOdds ? ["STALE_ODDS"] : []),
      ...(standingsApplicability.status === "MISSING" ? ["NO_STANDINGS"] : []), ...(homeForm.sample < 3 || awayForm.sample < 3 ? ["NO_FORM"] : []), ...(availability.unknown > 0 || availability.total === 0 ? ["AVAILABILITY_UNKNOWN"] : []), ...(movement.volatility > 0.12 ? ["HIGH_MARKET_VOLATILITY"] : []),
    ];
    const analysis = await this.prisma.matchAnalysisSnapshot.create({ data: {
      matchId: match.id, featureSnapshotId: feature.id, analysisVersion: PHASE7A.analysisVersion, generatedAt,
      homeProbability: ensemble.probabilities.home, drawProbability: ensemble.probabilities.draw, awayProbability: ensemble.probabilities.away,
      predictedHomeGoals: poisson.lambdaHome, predictedAwayGoals: poisson.lambdaAway, scoreMatrixJson: this.json(poisson.matrix), topScoresJson: this.json(poisson.topScores), goalProbabilityJson: this.json(poisson.goals),
      modelOutputsJson: this.json({ featureVersion: PHASE7A.featureVersion, poisson, form: formModel, strength: strengthModel, scoringBaseline: leagueBaseline, ensemble: { weights: ensemble.weights, components: ensemble.components } }), marketProbabilityJson: this.json({ bookmaker: market, sporttery: sportteryMarket }), edgeJson: this.json(edge), riskFlagsJson: this.json(flags),
      dataCompleteness: breakdown.normalizedScore, confidence, summaryJson: this.json({ title: `${match.homeTeamNameZh ?? match.homeTeam.name} vs ${match.awayTeamNameZh ?? match.awayTeam.name}`, featureVersion: PHASE7A.featureVersion, probability: ensemble.probabilities, predictedGoals: { home: poisson.lambdaHome, away: poisson.lambdaAway }, explanation: this.template(ensemble.probabilities, confidence, breakdown.normalizedScore, flags) }),
    } });
    return { status: "CREATED", matchId: match.id, fixtureId, featureVersion: PHASE7A.featureVersion, featureSnapshotId: feature.id.toString(), analysisSnapshotId: analysis.id.toString(), generatedAt: generatedAt.toISOString(), kickoff: match.matchTimeUTC.toISOString(), lookAheadProtected: generatedAt < match.matchTimeUTC, probabilitySum: Number((ensemble.probabilities.home + ensemble.probabilities.draw + ensemble.probabilities.away).toFixed(6)), rawEarned: breakdown.rawEarned, applicableMaximum: breakdown.applicableMaximum, normalizedCompleteness: breakdown.normalizedCompleteness, dataCompleteness: breakdown.normalizedScore, confidence, riskFlags: flags };
  }

  private async form(teamId: number, generatedAt: Date) {
    const rows = await this.prisma.match.findMany({ where: { status: MatchStatus.FINISHED, matchTimeUTC: { lt: generatedAt }, OR: [{ homeTeamId: teamId }, { awayTeamId: teamId }] }, orderBy: { matchTimeUTC: "desc" }, take: 5 });
    let won = 0, drawn = 0, lost = 0, gf = 0, ga = 0;
    const matches = rows.map((row) => { const home = row.homeTeamId === teamId; const own = home ? row.homeScore : row.awayScore; const opp = home ? row.awayScore : row.homeScore; gf += own; ga += opp; if (own > opp) won += 1; else if (own === opp) drawn += 1; else lost += 1; return { matchId: row.id, kickoff: row.matchTimeUTC.toISOString(), venue: home ? "HOME" : "AWAY", gf: own, ga: opp, result: own > opp ? "W" : own === opp ? "D" : "L" }; });
    return { sample: rows.length, won, drawn, lost, gf, ga, avgGF: rows.length ? gf / rows.length : null, avgGA: rows.length ? ga / rows.length : null, pointsPerGame: rows.length ? (won * 3 + drawn) / rows.length : null, matches };
  }

  private async h2h(homeTeamId: number, awayTeamId: number, generatedAt: Date) {
    const rows = await this.prisma.match.findMany({ where: { status: MatchStatus.FINISHED, matchTimeUTC: { lt: generatedAt }, OR: [{ homeTeamId, awayTeamId }, { homeTeamId: awayTeamId, awayTeamId: homeTeamId }] }, orderBy: { matchTimeUTC: "desc" }, take: 5 });
    return { sample: rows.length, weight: "LOW", matches: rows.map((row) => ({ matchId: row.id, kickoff: row.matchTimeUTC.toISOString(), homeTeamId: row.homeTeamId, awayTeamId: row.awayTeamId, score: `${row.homeScore}:${row.awayScore}` })) };
  }

  private async standing(leagueId: number | null, teamId: number, generatedAt: Date) {
    if (leagueId == null) return null;
    const row = await this.prisma.leagueStanding.findFirst({ where: { leagueId, teamId, capturedAt: { lte: generatedAt } }, orderBy: [{ season: "desc" }, { capturedAt: "desc" }] });
    if (!row) return null;
    const leagueSize = await this.prisma.leagueStanding.count({ where: { leagueId, season: row.season, group: row.group } });
    return { leagueId, season: row.season, rank: row.rank, leagueSize, rankPercentile: leagueSize > 1 ? 1 - (row.rank - 1) / (leagueSize - 1) : 0.5, played: row.played, points: row.points, pointsPerGame: row.played ? row.points / row.played : null, goalDifference: row.goalDifference, goalDifferencePerGame: row.played ? row.goalDifference / row.played : null, capturedAt: row.capturedAt.toISOString() };
  }

  private async availability(matchId: number, generatedAt: Date) {
    const rows = await this.prisma.playerAvailability.findMany({ where: { matchId, capturedAt: { lte: generatedAt } } });
    return { total: rows.length, knownInjury: rows.filter((row) => row.type === "INJURY").length, knownSuspension: rows.filter((row) => row.type === "SUSPENSION").length, unknown: rows.filter((row) => row.type === "UNKNOWN").length, items: rows.map((row) => ({ teamId: row.teamId, player: row.playerName, type: row.type, reason: row.reason, capturedAt: row.capturedAt.toISOString() })) };
  }

  private async scoringBaseline(leagueId: number | null, generatedAt: Date) {
    const leagueRows = leagueId == null ? [] : await this.prisma.match.findMany({ where: { leagueId, status: MatchStatus.FINISHED, matchTimeUTC: { lt: generatedAt } }, select: { homeScore: true, awayScore: true }, orderBy: { matchTimeUTC: "desc" }, take: 200 });
    const rows = leagueRows.length >= 10 ? leagueRows : await this.prisma.match.findMany({ where: { status: MatchStatus.FINISHED, matchTimeUTC: { lt: generatedAt } }, select: { homeScore: true, awayScore: true }, orderBy: { matchTimeUTC: "desc" }, take: 500 });
    if (!rows.length) throw new BadRequestException("NO_REAL_SCORING_BASELINE");
    return { scope: leagueRows.length >= 10 ? "LEAGUE" : "GLOBAL", sample: rows.length, homeGoalsPerMatch: rows.reduce((sum, row) => sum + row.homeScore, 0) / rows.length, awayGoalsPerMatch: rows.reduce((sum, row) => sum + row.awayScore, 0) / rows.length, generatedFromFinishedBefore: generatedAt.toISOString() };
  }

  private async odds(matchId: number, generatedAt: Date) {
    const rows = await this.prisma.oddsLatestV2.findMany({ where: { snapshot: { matchId, phase: OddsV2Phase.PRE_MATCH, capturedAt: { lte: generatedAt } } }, include: { snapshot: { include: { bookmaker: true, selections: true } } } });
    return rows.map(({ snapshot, lastSeenAt }) => ({ snapshotId: snapshot.id.toString(), sourceType: snapshot.sourceType, provider: snapshot.provider, bookmaker: snapshot.bookmaker ? { id: snapshot.bookmaker.id.toString(), name: snapshot.bookmaker.name } : null, marketKey: snapshot.marketKey, lineKey: snapshot.lineKey, lineValue: snapshot.lineValue == null ? null : Number(snapshot.lineValue), capturedAt: snapshot.capturedAt.toISOString(), lastSeenAt: lastSeenAt.toISOString(), sourceUpdatedAt: snapshot.sourceUpdatedAt?.toISOString() ?? null, freshnessThresholdSecs: snapshot.freshnessThresholdSecs, selections: snapshot.selections.map((selection) => ({ key: selection.selectionKey, odds: selection.odds == null ? null : Number(selection.odds), suspended: selection.suspended })) }));
  }

  private async movement(matchId: number, generatedAt: Date) {
    const rows = await this.prisma.oddsSnapshotV2.findMany({ where: { matchId, phase: OddsV2Phase.PRE_MATCH, capturedAt: { lte: generatedAt } }, include: { selections: true }, orderBy: { capturedAt: "asc" } });
    const groups = new Map<string, typeof rows>(); for (const row of rows) groups.set(row.identityHash, [...(groups.get(row.identityHash) ?? []), row]);
    let maxMove = 0; const series = [...groups.values()].map((group) => { const first = group[0], last = group.at(-1)!; const firstOdds = new Map(first.selections.map((s) => [s.selectionKey, s.odds == null ? null : Number(s.odds)])); const moves = last.selections.flatMap((s) => { const a = firstOdds.get(s.selectionKey), b = s.odds == null ? null : Number(s.odds); if (!a || !b) return []; const move = Math.abs(b / a - 1); maxMove = Math.max(maxMove, move); return [{ selection: s.selectionKey, first: a, latest: b, move }]; }); return { identityHash: first.identityHash, marketKey: first.marketKey, captures: group.length, firstCapturedAt: first.capturedAt.toISOString(), latestCapturedAt: last.capturedAt.toISOString(), moves }; });
    return { historyCount: series.filter((group) => group.captures > 1).reduce((sum, group) => sum + group.captures, 0), totalSnapshotCount: rows.length, identitySeries: series.length, volatility: maxMove, series };
  }

  private completeness(x: any) {
    const w = PHASE7A.completenessWeights;
    const had = x.sporttery.some((row: any) => row.marketKey === "SPORTTERY_HAD" || row.marketKey === "SPORTTERY_HHAD");
    const books = new Set(x.bookmaker.filter((row: any) => row.marketKey === "MATCH_WINNER").map((row: any) => row.bookmaker?.name)).size;
    const components = [
      { name: "sporttery", weight: w.sporttery, status: had ? "AVAILABLE" : "MISSING", earned: had ? w.sporttery : 0, reason: had ? "CURRENT_OFFICIAL_ODDS" : "OFFICIAL_ODDS_MISSING" },
      { name: "bookmaker", weight: w.bookmaker, status: books ? "AVAILABLE" : "MISSING", earned: Math.round(w.bookmaker * Math.min(1, books / 4)), reason: books ? `${books}_VERIFIED_BOOKMAKERS` : "BOOKMAKER_ODDS_MISSING" },
      { name: "standings", weight: w.standings, status: x.standingsApplicability.status, earned: x.homeStanding && x.awayStanding ? w.standings : 0, reason: x.standingsApplicability.reason },
      { name: "form", weight: w.form, status: x.homeForm.sample >= 3 && x.awayForm.sample >= 3 ? "AVAILABLE" : "MISSING", earned: x.homeForm.sample >= 3 && x.awayForm.sample >= 3 ? w.form : 0, reason: x.homeForm.sample >= 3 && x.awayForm.sample >= 3 ? "BOTH_TEAMS_HAVE_QUALIFYING_FORM" : "FORM_SAMPLE_BELOW_3" },
      { name: "h2h", weight: w.h2h, status: x.h2h.sample ? "AVAILABLE" : "MISSING", earned: x.h2h.sample ? w.h2h : 0, reason: x.h2h.sample ? "NATURAL_H2H_AVAILABLE" : "NATURAL_H2H_MISSING" },
      { name: "availability", weight: w.availability, status: x.availability.total ? "AVAILABLE" : "UNKNOWN", earned: x.availability.total ? w.availability : 0, reason: x.availability.total ? "RELIABLE_PLAYER_AVAILABILITY" : "NO_RELIABLE_PLAYER_AVAILABILITY" },
      { name: "lineup", weight: w.lineup, status: "MISSING", earned: 0, reason: "NOT_COLLECTED" },
      { name: "oddsHistory", weight: w.oddsHistory, status: x.movement.historyCount > 1 ? "AVAILABLE" : "MISSING", earned: x.movement.historyCount > 1 ? w.oddsHistory : 0, reason: x.movement.historyCount > 1 ? "TEMPORAL_HISTORY_AVAILABLE" : "TEMPORAL_HISTORY_MISSING" },
    ];
    const rawEarned = components.reduce((sum, component) => sum + component.earned, 0);
    const applicableMaximum = components.filter((component) => component.status !== "NOT_APPLICABLE").reduce((sum, component) => sum + component.weight, 0);
    const normalizedCompleteness = applicableMaximum ? rawEarned / applicableMaximum * 100 : 0;
    const values = Object.fromEntries(components.map((component) => [component.name, component.earned]));
    return { version: "FEATURE_APPLICABILITY_V2", rawEarned, applicableMaximum, normalizedCompleteness: Number(normalizedCompleteness.toFixed(2)), normalizedScore: Math.round(normalizedCompleteness), score: Math.round(normalizedCompleteness), weights: w, values, components, available: Object.fromEntries(components.map((component) => [component.name, component.status === "AVAILABLE"])), lineupStatus: "NOT_INTEGRATED" };
  }

  private async standingsApplicability(match: any, businessDate: string, hasHomeStanding: boolean, hasAwayStanding: boolean) {
    const [scheduler, detail] = await Promise.all([
      this.prisma.syncLog.findFirst({ where: { provider: "API_FOOTBALL", type: "TEAM_INTELLIGENCE_STANDINGS_CRON", status: "SUCCESS", message: { contains: `\"businessDate\":\"${businessDate}\"` } }, orderBy: { createdAt: "desc" }, select: { id: true, message: true } }),
      this.prisma.syncLog.findFirst({ where: { type: "TEAM_INTELLIGENCE_STANDINGS", message: { contains: `\"businessDate\":\"${businessDate}\"` } }, orderBy: { createdAt: "desc" }, select: { id: true, message: true } }),
    ]);
    let providerResult: any = "NOT_RUN";
    let evidence: Record<string, unknown> = {};
    if (detail) {
      try {
        const payload = JSON.parse(detail.message) as { leagueResults?: Array<Record<string, any>> };
        const result = payload.leagueResults?.find((row) => Number(row.leagueId) === Number(match.leagueId));
        providerResult = result?.status ?? "NOT_RUN";
        evidence = { schedulerLogId: scheduler?.id ?? null, providerLogId: detail.id, leagueResult: result ?? null };
      } catch {}
    }
    const decision = standingApplicabilityV2({ hasHomeStanding, hasAwayStanding, schedulerCompleted: Boolean(scheduler), providerResult, competition: match.competitionNameZh ?? match.league, stage: match.statusDetail ?? null });
    return { ...decision, providerResult, competition: match.competitionNameZh ?? match.league, leagueId: match.leagueId, stage: match.statusDetail ?? null, evidence };
  }

  private poisson(home: any, away: any, hs: any, as: any, baseline: any) {
    let lambdaHome = home.avgGF != null && away.avgGA != null ? (home.avgGF + away.avgGA) / 2 : baseline.homeGoalsPerMatch;
    let lambdaAway = away.avgGF != null && home.avgGA != null ? (away.avgGF + home.avgGA) / 2 : baseline.awayGoalsPerMatch;
    if (hs?.goalDifferencePerGame != null) lambdaHome *= this.clamp(1 + hs.goalDifferencePerGame * 0.08, 0.75, 1.25);
    if (as?.goalDifferencePerGame != null) lambdaAway *= this.clamp(1 + as.goalDifferencePerGame * 0.08, 0.75, 1.25);
    lambdaHome = this.clamp(lambdaHome, 0.3, 3.5); lambdaAway = this.clamp(lambdaAway, 0.3, 3.5);
    const raw = []; let total = 0; for (let h = 0; h <= 5; h += 1) for (let a = 0; a <= 5; a += 1) { const probability = this.poi(h, lambdaHome) * this.poi(a, lambdaAway); raw.push({ homeGoals: h, awayGoals: a, score: `${h}:${a}`, probability }); total += probability; }
    const matrix = raw.map((row) => ({ ...row, probability: row.probability / total }));
    const matchWinner = this.normalize({ home: matrix.filter((r) => r.homeGoals > r.awayGoals).reduce((s, r) => s + r.probability, 0), draw: matrix.filter((r) => r.homeGoals === r.awayGoals).reduce((s, r) => s + r.probability, 0), away: matrix.filter((r) => r.homeGoals < r.awayGoals).reduce((s, r) => s + r.probability, 0) });
    const totalGoals = (line: number) => matrix.filter((r) => r.homeGoals + r.awayGoals > line).reduce((s, r) => s + r.probability, 0);
    return { lambdaHome, lambdaAway, matrix, topScores: [...matrix].sort((a, b) => b.probability - a.probability).slice(0, 5), matchWinner, goals: { home: this.goalDistribution(lambdaHome), away: this.goalDistribution(lambdaAway), totals: { over15: totalGoals(1.5), under15: 1 - totalGoals(1.5), over25: totalGoals(2.5), under25: 1 - totalGoals(2.5), over35: totalGoals(3.5), under35: 1 - totalGoals(3.5) }, btts: { yes: matrix.filter((r) => r.homeGoals > 0 && r.awayGoals > 0).reduce((s, r) => s + r.probability, 0), no: matrix.filter((r) => r.homeGoals === 0 || r.awayGoals === 0).reduce((s, r) => s + r.probability, 0) } } };
  }

  private marketModel(rows: any[]) {
    const books = rows.filter((row) => row.marketKey === "MATCH_WINNER").flatMap((row) => { const p = this.implied(row.selections); return p ? [{ bookmaker: row.bookmaker?.name, snapshotId: row.snapshotId, capturedAt: row.capturedAt, probabilities: p.probabilities, overround: p.overround }] : []; });
    if (!books.length) return { consensus: null, coverage: 0, dispersion: null, bookmakers: [] };
    const consensus = this.normalize({ home: this.avg(books.map((b) => b.probabilities.home)), draw: this.avg(books.map((b) => b.probabilities.draw)), away: this.avg(books.map((b) => b.probabilities.away)) });
    const dispersion = this.avg([this.std(books.map((b) => b.probabilities.home)), this.std(books.map((b) => b.probabilities.draw)), this.std(books.map((b) => b.probabilities.away))]);
    return { consensus, coverage: new Set(books.map((b) => b.bookmaker)).size / 4, dispersion, bookmakers: books };
  }

  private sportteryModel(rows: any[]) { const row = rows.find((item) => item.marketKey === "SPORTTERY_HAD"); const result = row ? this.implied(row.selections) : null; return result ? { snapshotId: row.snapshotId, probabilities: result.probabilities, overround: result.overround } : { probabilities: null, overround: null }; }
  private implied(selections: any[]) { const map = new Map(selections.map((s) => [s.key, s.odds])); const odds = [map.get("HOME"), map.get("DRAW"), map.get("AWAY")]; if (odds.some((value) => !value || value <= 1)) return null; const raw = odds.map((value) => 1 / value); const sum = raw.reduce((a, b) => a + b, 0); return { overround: sum - 1, probabilities: { home: raw[0] / sum, draw: raw[1] / sum, away: raw[2] / sum } }; }
  private formModel(home: any, away: any): Probabilities | null { if (home.sample < 3 || away.sample < 3) return null; const diff = (home.pointsPerGame ?? 1) - (away.pointsPerGame ?? 1); return this.threeWay(diff); }
  private strengthModel(home: any, away: any): Probabilities | null { if (!home || !away || home.pointsPerGame == null || away.pointsPerGame == null) return null; return this.threeWay((home.pointsPerGame - away.pointsPerGame) + (home.rankPercentile - away.rankPercentile) * 0.5); }
  private threeWay(diff: number) { const draw = this.clamp(0.27 - Math.abs(diff) * 0.03, 0.18, 0.3); const homeShare = 1 / (1 + Math.exp(-(diff + 0.18))); return this.normalize({ home: (1 - draw) * homeShare, draw, away: (1 - draw) * (1 - homeShare) }); }
  private ensemble(input: Record<string, Probabilities | null>) { const components = Object.entries(input).filter((item): item is [string, Probabilities] => item[1] != null).map(([name, probabilities]) => ({ name, probabilities, baseWeight: PHASE7A.ensembleWeights[name as keyof typeof PHASE7A.ensembleWeights] })); const sum = components.reduce((s, c) => s + c.baseWeight, 0); const weighted = components.map((c) => ({ ...c, weight: c.baseWeight / sum })); return { probabilities: this.normalize({ home: weighted.reduce((s, c) => s + c.probabilities.home * c.weight, 0), draw: weighted.reduce((s, c) => s + c.probabilities.draw * c.weight, 0), away: weighted.reduce((s, c) => s + c.probabilities.away * c.weight, 0) }), weights: Object.fromEntries(weighted.map((c) => [c.name, c.weight])), components: weighted }; }
  private agreement(rows: Probabilities[]) { if (rows.length <= 1) return 0.6; const d = this.avg([this.std(rows.map((r) => r.home)), this.std(rows.map((r) => r.draw)), this.std(rows.map((r) => r.away))]); return this.clamp(1 - d / 0.2, 0, 1); }
  private goalDistribution(lambda: number) { const p = [0, 1, 2, 3].map((g) => this.poi(g, lambda)); return { zero: p[0], one: p[1], two: p[2], three: p[3], fourPlus: 1 - p.reduce((s, v) => s + v, 0) }; }
  private poi(k: number, lambda: number) { let fact = 1; for (let i = 2; i <= k; i += 1) fact *= i; return Math.exp(-lambda) * Math.pow(lambda, k) / fact; }
  private normalize(p: Probabilities): Probabilities { const sum = p.home + p.draw + p.away || 1; return { home: p.home / sum, draw: p.draw / sum, away: p.away / sum }; }
  private template(p: Probabilities, confidence: number, completeness: number, flags: string[]) { const lead = Object.entries(p).sort((a, b) => b[1] - a[1])[0][0]; return `结构化模型当前最高概率方向为${{ home: "主队", draw: "平局", away: "客队" }[lead as "home"]}；置信度 ${confidence}/100，数据完整度 ${completeness}/100。${flags.length ? `需关注：${flags.join("、")}。` : "当前未触发主要风险标记。"}`; }
  private avg(values: number[]) { return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0; }
  private std(values: number[]) { const mean = this.avg(values); return Math.sqrt(this.avg(values.map((v) => (v - mean) ** 2))); }
  private clamp(value: number, min: number, max: number) { return Math.min(max, Math.max(min, value)); }
  private json(value: unknown): Prisma.InputJsonValue { return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue; }

  private dto(row: any) { return { id: row.id.toString(), matchId: row.matchId, featureSnapshotId: row.featureSnapshotId.toString(), analysisVersion: row.analysisVersion, generatedAt: row.generatedAt.toISOString(), kickoff: row.featureSnapshot.kickoff.toISOString(), match: { league: row.match.leagueNameZh ?? row.match.league, home: { id: row.match.homeTeamId, name: row.match.homeTeamNameZh ?? row.match.homeTeam.name, logo: row.match.homeTeamLogo ?? row.match.homeTeam.logoUrl ?? row.match.homeTeam.logo }, away: { id: row.match.awayTeamId, name: row.match.awayTeamNameZh ?? row.match.awayTeam.name, logo: row.match.awayTeamLogo ?? row.match.awayTeam.logoUrl ?? row.match.awayTeam.logo }, status: row.match.status, kickoff: row.match.matchTimeUTC.toISOString() }, probabilities: { home: Number(row.homeProbability), draw: Number(row.drawProbability), away: Number(row.awayProbability) }, predictedGoals: { home: Number(row.predictedHomeGoals), away: Number(row.predictedAwayGoals) }, scoreMatrix: row.scoreMatrixJson, topScores: row.topScoresJson, goalProbabilities: row.goalProbabilityJson, models: row.modelOutputsJson, market: row.marketProbabilityJson, edge: row.edgeJson, riskFlags: row.riskFlagsJson, dataCompleteness: row.dataCompleteness, dataCompletenessBreakdown: row.featureSnapshot.dataCompletenessBreakdownJson, features: { standings: row.featureSnapshot.standingsJson, recentForm: row.featureSnapshot.recentFormJson, availability: row.featureSnapshot.availabilityJson, marketMovement: row.featureSnapshot.marketMovementJson }, confidence: row.confidence, summary: row.summaryJson, lookAhead: { featureGeneratedAt: row.featureSnapshot.generatedAt.toISOString(), kickoff: row.featureSnapshot.kickoff.toISOString(), valid: row.featureSnapshot.generatedAt < row.featureSnapshot.kickoff }, evaluation: row.evaluationJson } };
}
