import { Injectable } from "@nestjs/common";
import { OddsPhase } from "../../contracts/odds-v2.contract";
import { PrismaService } from "../../../../prisma/prisma.service";
import { normalizeTeamName } from "../../../team-identity/team-name-normalizer";
import { SportmonksOddsAdapter } from "./sportmonks-odds.adapter";
import { SportmonksOddsClient, SportmonksSourceLimitedError, SportmonksTokenRequiredError } from "./sportmonks-odds.client";
import type { ProviderFixtureMappingPreview, SportmonksFixture, SportmonksFixtureAudit, SportmonksPremiumOdd } from "./sportmonks-audit.types";

type Sample = {
  matchId: number;
  entryIds: number[];
  jingcaiCode: string | null;
  beidanCode: string | null;
  league: string;
  leagueNames: string[];
  home: string;
  away: string;
  kickoffUtc: string;
  homeAliases: string[];
  awayAliases: string[];
};

@Injectable()
export class SportmonksOddsPreviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly client: SportmonksOddsClient,
    private readonly adapter: SportmonksOddsAdapter,
  ) {}

  async audit(businessDate: string) {
    const selection = await this.samples(businessDate);
    this.client.resetRequestCount();
    if (!this.client.hasToken()) return this.tokenRequired(businessDate, selection);

    try {
      const dates = this.requestedDates(businessDate);
      const fixtureDays = await Promise.all(dates.map((date) => this.client.fixturesByDate(date)));
      const fixtures = this.uniqueFixtures(fixtureDays.flat());
      const audits: SportmonksFixtureAudit[] = [];
      for (const sample of selection.samples) {
        const mapping = this.mapFixture(sample, fixtures);
        let odds: SportmonksPremiumOdd[] = [];
        if (mapping.status === "MATCHED" && mapping.providerFixtureId) odds = await this.client.premiumOddsByFixture(mapping.providerFixtureId);
        audits.push(this.auditRow(sample, mapping, odds));
      }
      return this.result("OK", businessDate, dates, selection, audits, fixtures.length, null);
    } catch (error) {
      const status = error instanceof SportmonksTokenRequiredError ? "TOKEN_REQUIRED" : error instanceof SportmonksSourceLimitedError ? "SOURCE_LIMITED" : "SOURCE_ERROR";
      return this.result(status, businessDate, this.requestedDates(businessDate), selection, [], 0, error instanceof Error ? error.message : String(error));
    }
  }

  private async samples(businessDate: string) {
    const entries = await this.prisma.officialMarketEntry.findMany({
      where: { businessDate, matchId: { not: null } },
      orderBy: [{ kickoffTime: "asc" }, { officialCode: "asc" }],
    });
    const matchIds = [...new Set(entries.flatMap((entry) => entry.matchId === null ? [] : [entry.matchId]))];
    const matches = await this.prisma.match.findMany({
      where: { id: { in: matchIds } },
      include: { homeTeam: { include: { aliases: true } }, awayTeam: { include: { aliases: true } } },
    });
    const matchById = new Map(matches.map((match) => [match.id, match]));
    const grouped = new Map<number, typeof entries>();
    for (const entry of entries) {
      if (entry.matchId === null) continue;
      const group = grouped.get(entry.matchId) ?? [];
      group.push(entry);
      grouped.set(entry.matchId, group);
    }
    const all: Sample[] = [];
    for (const [matchId, group] of grouped) {
      const match = matchById.get(matchId);
      if (!match) continue;
      const jingcai = group.find((entry) => this.market(entry.marketType) === "JINGCAI");
      const beidan = group.find((entry) => this.market(entry.marketType) === "BEIDAN");
      all.push({
        matchId,
        entryIds: group.map((entry) => entry.id),
        jingcaiCode: jingcai?.officialCode ?? null,
        beidanCode: beidan?.officialCode ?? null,
        league: jingcai?.leagueName ?? beidan?.leagueName ?? match.leagueNameZh ?? match.league,
        leagueNames: [...new Set([match.league, match.leagueNameZh, ...group.map((entry) => entry.leagueName)].filter((value): value is string => Boolean(value)))],
        home: jingcai?.homeTeamName ?? beidan?.homeTeamName ?? match.homeTeamNameZh ?? match.homeTeam.name,
        away: jingcai?.awayTeamName ?? beidan?.awayTeamName ?? match.awayTeamNameZh ?? match.awayTeam.name,
        kickoffUtc: group[0].kickoffTime.toISOString(),
        homeAliases: [...new Set([match.homeTeam.name, match.homeTeamNameZh, ...group.map((entry) => entry.homeTeamName), ...match.homeTeam.aliases.map((alias) => alias.alias)].filter((value): value is string => Boolean(value)))],
        awayAliases: [...new Set([match.awayTeam.name, match.awayTeamNameZh, ...group.map((entry) => entry.awayTeamName), ...match.awayTeam.aliases.map((alias) => alias.alias)].filter((value): value is string => Boolean(value)))],
      });
    }
    all.sort((a, b) => a.kickoffUtc.localeCompare(b.kickoffUtc) || (a.jingcaiCode ?? a.beidanCode ?? "").localeCompare(b.jingcaiCode ?? b.beidanCode ?? ""));
    const overlap = all.filter((item) => item.jingcaiCode && item.beidanCode);
    const jingcaiOnly = all.filter((item) => item.jingcaiCode && !item.beidanCode);
    const beidanOnly = all.filter((item) => !item.jingcaiCode && item.beidanCode);
    const samples = [...overlap.slice(0, 5), ...jingcaiOnly.slice(0, 5), ...beidanOnly.slice(0, 10)];
    const used = new Set(samples.map((item) => item.matchId));
    for (const item of [...overlap, ...jingcaiOnly, ...beidanOnly]) {
      if (samples.length >= 20) break;
      if (!used.has(item.matchId)) { samples.push(item); used.add(item.matchId); }
    }
    return {
      requested: { overlap: 5, jingcaiOnly: 5, beidanOnly: 10, total: 20 },
      available: { overlap: overlap.length, jingcaiOnly: jingcaiOnly.length, beidanOnly: beidanOnly.length, total: all.length },
      actual: {
        overlap: samples.filter((item) => item.jingcaiCode && item.beidanCode).length,
        jingcaiOnly: samples.filter((item) => item.jingcaiCode && !item.beidanCode).length,
        beidanOnly: samples.filter((item) => !item.jingcaiCode && item.beidanCode).length,
        total: samples.length,
      },
      shortfall: { jingcaiOnly: Math.max(0, 5 - jingcaiOnly.length), code: jingcaiOnly.length < 5 ? "JINGCAI_ONLY_SHORTFALL" : null },
      samples,
    };
  }

  private mapFixture(sample: Sample, fixtures: SportmonksFixture[]): ProviderFixtureMappingPreview {
    const kickoff = new Date(sample.kickoffUtc).getTime();
    const timeCandidates = fixtures.filter((fixture) => Math.abs(this.fixtureTime(fixture) - kickoff) <= 12 * 60 * 60 * 1000);
    const exact = timeCandidates.filter((fixture) => {
      const { home, away } = this.participants(fixture);
      return this.aliasMatches(home, sample.homeAliases) && this.aliasMatches(away, sample.awayAliases) && Math.abs(this.fixtureTime(fixture) - kickoff) <= 15 * 60 * 1000;
    });
    let selected = exact;
    const evidence = ["HOME_IDENTITY", "AWAY_IDENTITY", "KICKOFF_UTC_TOLERANCE_15_MINUTES"];
    if (exact.length > 1) {
      const leagueExact = exact.filter((fixture) => sample.leagueNames.some((name) => normalizeTeamName(name) === normalizeTeamName(fixture.league?.name ?? "")));
      if (leagueExact.length === 1) { selected = leagueExact; evidence.push("LEAGUE_DISAMBIGUATION"); }
    }
    const status = selected.length === 1 ? "MATCHED" : selected.length > 1 ? "AMBIGUOUS" : "UNMATCHED";
    return {
      provider: "SPORTMONKS",
      matchId: sample.matchId,
      providerFixtureId: status === "MATCHED" ? String(selected[0].id) : null,
      status,
      confidence: status === "MATCHED" ? (evidence.includes("LEAGUE_DISAMBIGUATION") ? 100 : 95) : null,
      evidence: status === "UNMATCHED" ? ["NO_EXACT_TEAM_IDENTITY_AND_TIME_MATCH"] : evidence,
      candidates: timeCandidates.map((fixture) => {
        const participants = this.participants(fixture);
        return { fixtureId: String(fixture.id), kickoffUtc: this.fixtureIso(fixture), home: participants.home, away: participants.away, league: fixture.league?.name ?? null };
      }),
    };
  }

  private auditRow(sample: Sample, mapping: ProviderFixtureMappingPreview, odds: SportmonksPremiumOdd[]): SportmonksFixtureAudit {
    const snapshots = mapping.providerFixtureId ? this.adapter.adapt(odds, sample.matchId, mapping.providerFixtureId, OddsPhase.PRE_MATCH) : [];
    return {
      matchId: sample.matchId,
      officialEntryIds: sample.entryIds,
      officialNumbers: { jingcai: sample.jingcaiCode, beidan: sample.beidanCode },
      markets: { jingcai: Boolean(sample.jingcaiCode), beidan: Boolean(sample.beidanCode) },
      league: sample.league,
      home: sample.home,
      away: sample.away,
      kickoffUtc: sample.kickoffUtc,
      mapping,
      oddsStatus: mapping.status !== "MATCHED" ? "NO_ODDS_DATA" : snapshots.length ? "OK" : "NO_ODDS_DATA",
      snapshots,
    };
  }

  private tokenRequired(businessDate: string, selection: Awaited<ReturnType<SportmonksOddsPreviewService["samples"]>>) {
    const audits = selection.samples.map((sample): SportmonksFixtureAudit => ({
      matchId: sample.matchId,
      officialEntryIds: sample.entryIds,
      officialNumbers: { jingcai: sample.jingcaiCode, beidan: sample.beidanCode },
      markets: { jingcai: Boolean(sample.jingcaiCode), beidan: Boolean(sample.beidanCode) },
      league: sample.league,
      home: sample.home,
      away: sample.away,
      kickoffUtc: sample.kickoffUtc,
      mapping: { provider: "SPORTMONKS", matchId: sample.matchId, providerFixtureId: null, status: "NOT_TESTED_TOKEN_REQUIRED", confidence: null, evidence: ["SPORTMONKS_API_TOKEN_NOT_CONFIGURED"], candidates: [] },
      oddsStatus: "NOT_TESTED_TOKEN_REQUIRED",
      snapshots: [],
    }));
    return this.result("TOKEN_REQUIRED", businessDate, this.requestedDates(businessDate), selection, audits, 0, "No Sportmonks token was configured; no external request was made.");
  }

  private result(status: string, businessDate: string, requestedDates: string[], selection: Awaited<ReturnType<SportmonksOddsPreviewService["samples"]>>, fixtures: SportmonksFixtureAudit[], providerFixtureCount: number, message: string | null) {
    const snapshots = fixtures.flatMap((fixture) => fixture.snapshots);
    const bookmakerIds = new Set(snapshots.flatMap((snapshot) => snapshot.bookmaker ? [snapshot.bookmaker.externalBookmakerId] : []));
    return {
      status,
      provider: "SPORTMONKS",
      mode: "AUDIT_ONLY",
      writeDatabase: false,
      businessDate,
      requestedDates,
      requestCount: this.client.requestCount(),
      providerFixtureCount,
      message,
      sampleSelection: { requested: selection.requested, available: selection.available, actual: selection.actual, shortfall: selection.shortfall },
      coverage: status !== "OK" ? {
        status: status === "TOKEN_REQUIRED" ? "NOT_TESTED_TOKEN_REQUIRED" : `NOT_TESTED_${status}`,
        total: fixtures.length, fixtureMatched: null, anyOdds: null, bookmakerCount: null, matchWinner: null, asianHandicap: null, overUnder: null, live: null,
      } : {
        status: "TESTED", total: fixtures.length,
        fixtureMatched: fixtures.filter((fixture) => fixture.mapping.status === "MATCHED").length,
        anyOdds: fixtures.filter((fixture) => fixture.snapshots.length > 0).length,
        bookmakerCount: bookmakerIds.size,
        matchWinner: snapshots.filter((snapshot) => snapshot.marketKey === "MATCH_WINNER").length,
        asianHandicap: snapshots.filter((snapshot) => snapshot.marketKey === "ASIAN_HANDICAP").length,
        overUnder: snapshots.filter((snapshot) => snapshot.marketKey === "OVER_UNDER").length,
        live: "NOT_RUN_IN_PREMATCH_SAMPLE_AUDIT",
      },
      fixtures,
    };
  }

  private requestedDates(businessDate: string) {
    const next = new Date(`${businessDate}T00:00:00.000Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    return [businessDate, next.toISOString().slice(0, 10)];
  }

  private uniqueFixtures(fixtures: SportmonksFixture[]) {
    return [...new Map(fixtures.filter((fixture) => fixture.id !== undefined).map((fixture) => [fixture.id, fixture])).values()];
  }

  private fixtureTime(fixture: SportmonksFixture) {
    if (fixture.starting_at_timestamp) return fixture.starting_at_timestamp * 1000;
    return new Date(fixture.starting_at ?? "").getTime();
  }

  private fixtureIso(fixture: SportmonksFixture) {
    const time = this.fixtureTime(fixture);
    return Number.isFinite(time) ? new Date(time).toISOString() : null;
  }

  private participants(fixture: SportmonksFixture) {
    const home = fixture.participants?.find((participant) => participant.meta?.location === "home")?.name ?? null;
    const away = fixture.participants?.find((participant) => participant.meta?.location === "away")?.name ?? null;
    return { home, away };
  }

  private aliasMatches(providerName: string | null, aliases: string[]) {
    if (!providerName) return false;
    const normalized = normalizeTeamName(providerName);
    return aliases.some((alias) => normalizeTeamName(alias) === normalized);
  }

  private market(value: string) {
    const upper = value.toUpperCase();
    return upper.includes("JING") || upper.includes("竞彩") ? "JINGCAI" : "BEIDAN";
  }
}
