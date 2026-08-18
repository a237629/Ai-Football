import { Injectable } from "@nestjs/common";
import { OddsV2Phase, OddsV2SourceType } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { MatchTimeService } from "../match-time/match-time.service";
import { PHASE7A } from "./phase7a.config";

const BOOKMAKERS = ["Bet365", "Pinnacle", "SBO", "Betfair"];
const MARKETS = ["MATCH_WINNER", "ASIAN_HANDICAP", "OVER_UNDER"];

@Injectable()
export class Phase7ReadinessService {
  constructor(private readonly prisma: PrismaService, private readonly time: MatchTimeService) {}

  async get(businessDate?: string) {
    const date = businessDate ?? this.time.getRange().jingCaiDate;
    this.time.getChinaLotteryBusinessWindow(date);
    const now = new Date();
    const entries = await this.prisma.officialMarketEntry.findMany({
      where: { businessDate: date, marketType: "JINGCAI" },
      include: { match: { include: { homeTeam: true, awayTeam: true, dataSources: true } } },
      orderBy: { officialCode: "asc" },
    });
    const matrix = [];
    for (const entry of entries) matrix.push(await this.row(entry, now));
    const eligible = matrix.filter((row) => row.matchId != null);
    const averageCompleteness = eligible.length ? eligible.reduce((sum, row) => sum + row.current.dataCompletenessScore, 0) / eligible.length : 0;
    const averageRealisticMaximum = eligible.length ? eligible.reduce((sum, row) => sum + row.current.realisticMaximum, 0) / eligible.length : 0;
    const coverage = (test: (row: any) => boolean) => eligible.length ? Number((eligible.filter(test).length / eligible.length).toFixed(4)) : 0;
    const summary = {
      sportteryCoverage: coverage((row) => row.sporttery.HAD && row.sporttery.HHAD),
      bookmakerCoverage: coverage((row) => row.bookmaker.coveredBookmakers.length > 0),
      standingsCoverage: coverage((row) => row.standings.home && row.standings.away),
      formCoverage: coverage((row) => row.form.homeSample >= 3 && row.form.awaySample >= 3),
      availabilityCoverage: coverage((row) => row.availability.home > 0 && row.availability.away > 0),
      historyCoverage: coverage((row) => row.oddsHistory.temporalIdentityCount > 0),
      averageCompleteness: Number(averageCompleteness.toFixed(2)),
      averageRealisticMaximum: Number(averageRealisticMaximum.toFixed(2)),
      maximumRealisticMaximum: eligible.length ? Math.max(...eligible.map((row) => row.current.realisticMaximum)) : 0,
      identityCoverage: entries.length ? Number((eligible.length / entries.length).toFixed(4)) : 0,
    };
    const readyMatches = eligible.filter((row) => row.current.dataCompletenessScore >= PHASE7A.combo.minimumCompleteness && row.current.confidence >= PHASE7A.combo.minimumConfidence).length;
    return { businessDate: date, status: readyMatches >= 2 ? "READY" : eligible.length && summary.sportteryCoverage > 0 ? "PARTIAL" : "NOT_READY", theoreticalMaximumWithoutLineup: 90, thresholds: { dataCompleteness: PHASE7A.combo.minimumCompleteness, confidence: PHASE7A.combo.minimumConfidence }, currentJingcaiEntries: entries.length, identityReady: eligible.length, readyMatches, summary, matrix, externalApiRequests: 0, llmRequests: 0 };
  }

  private async row(entry: any, now: Date) {
    if (!entry.matchId || !entry.match) return { officialCode: entry.officialCode, matchId: null, fixtureId: entry.matchedFixtureId, kickoff: entry.kickoffTime.toISOString(), teams: { home: entry.homeTeamName, away: entry.awayTeamName }, identityStatus: "MATCH_IDENTITY_INCOMPLETE", sporttery: { HAD: false, HHAD: false }, bookmaker: this.emptyBookmaker(), standings: { home: false, away: false }, form: { homeSample: 0, awaySample: 0 }, h2h: { sample: 0 }, availability: { home: 0, away: 0 }, oddsHistory: { snapshotCount: 0, temporalIdentityCount: 0 }, lineup: { available: false, missing: "DATA_NOT_AVAILABLE" }, current: { dataCompletenessScore: 0, realisticMaximum: 0, gapToMinimum: PHASE7A.combo.minimumCompleteness, confidence: 0, components: this.components({}) }, missing: { identity: "DATA_NOT_AVAILABLE" } };
    const match = entry.match;
    const fixtureId = entry.matchedFixtureId ?? match.dataSources[0]?.externalId ?? null;
    const [latestOdds, allSnapshots, standings, availability, homeForm, awayForm, h2h, analysis] = await Promise.all([
      this.prisma.oddsLatestV2.findMany({ where: { snapshot: { phase: OddsV2Phase.PRE_MATCH, OR: [{ matchId: entry.matchId }, ...(fixtureId ? [{ fixtureId }] : [])] } }, include: { snapshot: { include: { bookmaker: true } } } }),
      this.prisma.oddsSnapshotV2.findMany({ where: { phase: OddsV2Phase.PRE_MATCH, OR: [{ matchId: entry.matchId }, ...(fixtureId ? [{ fixtureId }] : [])] }, select: { identityHash: true } }),
      match.leagueId == null ? Promise.resolve([]) : this.prisma.leagueStanding.findMany({ where: { leagueId: match.leagueId, teamId: { in: [match.homeTeamId, match.awayTeamId] }, capturedAt: { lte: now } }, select: { teamId: true } }),
      this.prisma.playerAvailability.findMany({ where: { OR: [{ matchId: entry.matchId }, ...(fixtureId ? [{ fixtureId }] : [])], capturedAt: { lte: now } }, select: { teamId: true, matchId: true } }),
      this.formCount(match.homeTeamId, now), this.formCount(match.awayTeamId, now),
      this.prisma.match.count({ where: { status: "FINISHED", matchTimeUTC: { lt: now }, OR: [{ homeTeamId: match.homeTeamId, awayTeamId: match.awayTeamId }, { homeTeamId: match.awayTeamId, awayTeamId: match.homeTeamId }] } }),
      this.prisma.matchAnalysisSnapshot.findFirst({ where: { matchId: entry.matchId }, orderBy: { generatedAt: "desc" }, include: { featureSnapshot: true } }),
    ]);
    const sportteryRows = latestOdds.filter((row) => row.snapshot.sourceType === OddsV2SourceType.SPORTTERY && row.snapshot.officialMarketEntryId === entry.id);
    const bookmakerRows = latestOdds.filter((row) => row.snapshot.sourceType === OddsV2SourceType.BOOKMAKER);
    const coveredBookmakers = [...new Set(bookmakerRows.filter((row) => row.snapshot.marketKey === "MATCH_WINNER").map((row) => row.snapshot.bookmaker?.name).filter(Boolean))] as string[];
    const historyCounts = new Map<string, number>(); for (const row of allSnapshots) historyCounts.set(row.identityHash, (historyCounts.get(row.identityHash) ?? 0) + 1);
    const facts = { sporttery: sportteryRows.some((row) => ["SPORTTERY_HAD", "SPORTTERY_HHAD"].includes(row.snapshot.marketKey)), bookmakerCount: coveredBookmakers.filter((name) => BOOKMAKERS.includes(name)).length, standingsHome: standings.some((row) => row.teamId === match.homeTeamId), standingsAway: standings.some((row) => row.teamId === match.awayTeamId), homeForm, awayForm, h2h, availability: availability.length, history: [...historyCounts.values()].some((count) => count > 1) };
    const components = this.components(facts);
    const realisticMaximum = Object.values(components).reduce((sum, value) => sum + Number(value), 0);
    const currentBreakdown: any = analysis?.featureSnapshot.dataCompletenessBreakdownJson;
    const storedValues = currentBreakdown?.values ?? {};
    const missing: Record<string, string> = {
      sporttery: facts.sporttery ? "READY" : "DATA_NOT_COLLECTED",
      bookmaker: bookmakerRows.length && facts.bookmakerCount === 0 ? "DATA_EXISTS_NOT_WIRED" : facts.bookmakerCount ? "READY" : "DATA_NOT_COLLECTED",
      standings: facts.standingsHome && facts.standingsAway ? "READY" : "DATA_NOT_COLLECTED",
      form: Math.min(homeForm, awayForm) >= 3 ? "READY" : "DATA_NOT_AVAILABLE",
      h2h: h2h ? "READY" : "DATA_NOT_AVAILABLE",
      availability: availability.length ? "READY" : "DATA_NOT_COLLECTED",
      lineup: "DATA_NOT_AVAILABLE",
      oddsHistory: facts.history ? "READY" : "DATA_NOT_COLLECTED",
    };
    // A new provider observation after the latest immutable analysis is not a
    // wiring defect. Phase 7D exposes it explicitly and lets the quality gate
    // decide whether a new Feature/Analysis snapshot may be generated.
    for (const [key, value] of Object.entries(components)) {
      if (Number(value) > 0 && Number(storedValues[key] ?? 0) === 0) missing[key] = "DATA_AVAILABLE_AFTER_LAST_SNAPSHOT";
    }
    return {
      officialCode: entry.officialCode, matchId: entry.matchId, fixtureId, kickoff: entry.kickoffTime.toISOString(), teams: { home: entry.homeTeamName, away: entry.awayTeamName }, identityStatus: "READY", status: match.status,
      sporttery: { HAD: sportteryRows.some((row) => row.snapshot.marketKey === "SPORTTERY_HAD"), HHAD: sportteryRows.some((row) => row.snapshot.marketKey === "SPORTTERY_HHAD"), current: sportteryRows.every((row) => now.getTime() - (row.sourceUpdatedAt ?? row.lastSeenAt).getTime() <= row.snapshot.freshnessThresholdSecs * 1000) },
      bookmaker: { MATCH_WINNER: bookmakerRows.some((row) => row.snapshot.marketKey === "MATCH_WINNER"), ASIAN_HANDICAP: bookmakerRows.some((row) => row.snapshot.marketKey === "ASIAN_HANDICAP"), OVER_UNDER: bookmakerRows.some((row) => row.snapshot.marketKey === "OVER_UNDER"), coveredBookmakers, byBookmaker: Object.fromEntries(BOOKMAKERS.map((name) => [name, Object.fromEntries(MARKETS.map((market) => [market, bookmakerRows.some((row) => row.snapshot.bookmaker?.name === name && row.snapshot.marketKey === market)]))])) },
      standings: { home: facts.standingsHome, away: facts.standingsAway }, form: { homeSample: homeForm, awaySample: awayForm }, h2h: { sample: h2h }, availability: { home: availability.filter((row) => row.teamId === match.homeTeamId).length, away: availability.filter((row) => row.teamId === match.awayTeamId).length }, oddsHistory: { snapshotCount: allSnapshots.length, temporalIdentityCount: [...historyCounts.values()].filter((count) => count > 1).length }, lineup: { available: false, missing: "DATA_NOT_AVAILABLE" },
      current: { dataCompletenessScore: analysis?.dataCompleteness ?? 0, realisticMaximum, gapToMinimum: Math.max(0, PHASE7A.combo.minimumCompleteness - realisticMaximum), confidence: analysis?.confidence ?? 0, components: storedValues, expectedFromDatabase: components }, missing,
    };
  }

  private formCount(teamId: number, now: Date) { return this.prisma.match.count({ where: { status: "FINISHED", matchTimeUTC: { lt: now }, OR: [{ homeTeamId: teamId }, { awayTeamId: teamId }] } }); }
  private components(x: any) { const w = PHASE7A.completenessWeights; return { sporttery: x.sporttery ? w.sporttery : 0, bookmaker: Math.round(w.bookmaker * Math.min(1, Number(x.bookmakerCount ?? 0) / 4)), standings: x.standingsHome && x.standingsAway ? w.standings : 0, form: Math.round(w.form * Math.min(1, Math.min(Number(x.homeForm ?? 0), Number(x.awayForm ?? 0)) / 3)), h2h: x.h2h ? w.h2h : 0, availability: x.availability ? w.availability : 0, lineup: 0, oddsHistory: x.history ? w.oddsHistory : 0 }; }
  private emptyBookmaker() { return { MATCH_WINNER: false, ASIAN_HANDICAP: false, OVER_UNDER: false, coveredBookmakers: [] as string[] }; }
}
