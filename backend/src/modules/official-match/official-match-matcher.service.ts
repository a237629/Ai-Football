import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { LeagueIdentityService } from "../team-identity/league-identity.service";
import { TeamIdentityService } from "../team-identity/team-identity.service";
import type { TeamIdentityMatch } from "../team-identity/team-identity.types";
import type { OfficialMarketMatchInput } from "./dto/official-market-match.input";

const AUTO_MATCH_THRESHOLD = 90;
const MATCH_MARGIN_MS = 30 * 60 * 1000;

export type OfficialMatchResult = {
  status: "MATCHED";
  matchId: number;
  fixtureId: string;
  confidence: number;
  reason: string;
} | {
  status: "UNMATCHED" | "AMBIGUOUS";
  confidence: number | null;
  reason: string;
};

type EvaluatedCandidate = {
  matchId: number;
  fixtureId: string;
  timeDeltaMinutes: number;
  home: TeamIdentityMatch;
  away: TeamIdentityMatch;
  reversedHome: TeamIdentityMatch;
  reversedAway: TeamIdentityMatch;
  leagueMatched: boolean;
  leagueEvidence: string;
  confidence: number;
};

@Injectable()
export class OfficialMatchMatcherService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly teams: TeamIdentityService,
    private readonly leagues: LeagueIdentityService,
  ) {}

  async match(input: OfficialMarketMatchInput): Promise<OfficialMatchResult> {
    if (input.externalFixtureId) {
      const source = await this.prisma.dataSource.findFirst({ where: { externalId: input.externalFixtureId }, select: { matchId: true, externalId: true } });
      return source
        ? { status: "MATCHED", matchId: source.matchId, fixtureId: source.externalId, confidence: 100, reason: "EXACT_EXTERNAL_FIXTURE_ID" }
        : { status: "UNMATCHED", confidence: null, reason: "NO_CANDIDATE: external fixture ID不存在" };
    }

    const kickoff = this.date(input.kickoffTime);
    const provider = await this.prisma.dataProviderConfig.findFirst({ where: { providerType: "API_FOOTBALL" }, orderBy: { priority: "desc" }, select: { name: true } });
    const candidates = await this.prisma.match.findMany({
      where: {
        matchTimeUTC: { gte: new Date(kickoff.getTime() - MATCH_MARGIN_MS), lte: new Date(kickoff.getTime() + MATCH_MARGIN_MS) },
        ...(provider ? { dataSources: { some: { providerName: provider.name } } } : {}),
      },
      include: { homeTeam: true, awayTeam: true, dataSources: { where: provider ? { providerName: provider.name } : undefined, select: { externalId: true } } },
    });
    if (candidates.length === 0) return { status: "UNMATCHED", confidence: null, reason: "NO_CANDIDATE: ±30分钟内没有API比赛" };

    const evaluated: EvaluatedCandidate[] = [];
    for (const candidate of candidates) {
      const [home, away, reversedHome, reversedAway, league] = await Promise.all([
        this.teams.compare(input.homeTeamName, candidate.homeTeam),
        this.teams.compare(input.awayTeamName, candidate.awayTeam),
        this.teams.compare(input.homeTeamName, candidate.awayTeam),
        this.teams.compare(input.awayTeamName, candidate.homeTeam),
        this.leagues.compare(input.leagueName, candidate.league, candidate.leagueId),
      ]);
      const timeDeltaMinutes = Math.abs(candidate.matchTimeUTC.getTime() - kickoff.getTime()) / 60_000;
      evaluated.push({
        matchId: candidate.id,
        fixtureId: candidate.dataSources[0]?.externalId ?? "",
        timeDeltaMinutes,
        home,
        away,
        reversedHome,
        reversedAway,
        leagueMatched: league.matched,
        leagueEvidence: league.evidence,
        confidence: this.confidence(home, away, timeDeltaMinutes, league.matched),
      });
    }

    const direct = evaluated.filter((candidate) => candidate.home.eligibleForAutoMatch && candidate.away.eligibleForAutoMatch);
    const reversed = evaluated.filter((candidate) => candidate.reversedHome.eligibleForAutoMatch && candidate.reversedAway.eligibleForAutoMatch);
    if (direct.length === 0 && reversed.length > 0) return { status: "UNMATCHED", confidence: null, reason: `HOME_AWAY_REVERSED: ${reversed.map((item) => item.fixtureId).join(",")}` };
    if (direct.length === 0) {
      const timeMismatch = await this.findTimeMismatch(input, kickoff, provider?.name);
      if (timeMismatch) return { status: "UNMATCHED", confidence: null, reason: `TIME_MISMATCH: fixture ${timeMismatch.fixtureId}, delta ${timeMismatch.deltaMinutes.toFixed(1)}m` };
      return { status: "UNMATCHED", confidence: null, reason: "TEAM_IDENTITY_MISSING: 时间候选存在，但主客队identity未同时确认" };
    }

    let finalists = direct;
    if (finalists.length > 1) {
      const leagueConfirmed = finalists.filter((candidate) => candidate.leagueMatched);
      if (leagueConfirmed.length === 1) finalists = leagueConfirmed;
      else return { status: "AMBIGUOUS", confidence: Math.max(...finalists.map((item) => item.confidence)), reason: `${leagueConfirmed.length > 1 ? "LEAGUE_AMBIGUOUS" : "MULTIPLE_MATCH_CANDIDATES"}: ${finalists.map((item) => item.fixtureId).join(",")}` };
    }

    const selected = finalists[0];
    if (selected.confidence < AUTO_MATCH_THRESHOLD) return { status: "UNMATCHED", confidence: selected.confidence, reason: `TEAM_IDENTITY_MISSING: 候选${selected.fixtureId}置信度${selected.confidence}低于${AUTO_MATCH_THRESHOLD}` };
    const reason = [
      `HOME=${selected.home.level}`,
      `AWAY=${selected.away.level}`,
      `TIME_DELTA=${selected.timeDeltaMinutes.toFixed(1)}m`,
      `LEAGUE=${selected.leagueMatched ? selected.leagueEvidence : "NOT_REQUIRED_UNIQUE_TEAM_PAIR"}`,
    ].join(";");
    return { status: "MATCHED", matchId: selected.matchId, fixtureId: selected.fixtureId, confidence: selected.confidence, reason };
  }

  private confidence(home: TeamIdentityMatch, away: TeamIdentityMatch, timeDeltaMinutes: number, leagueMatched: boolean) {
    if (!home.eligibleForAutoMatch || !away.eligibleForAutoMatch) return 0;
    let score = Math.min(home.confidence, away.confidence);
    if (timeDeltaMinutes === 0 && home.level === "EXACT_ID" && away.level === "EXACT_ID") score = 100;
    else if (timeDeltaMinutes > 10) score -= leagueMatched ? 5 : 10;
    else if (timeDeltaMinutes > 5) score -= 0;
    return Math.max(0, Math.min(100, Math.round(score)));
  }

  private async findTimeMismatch(input: OfficialMarketMatchInput, kickoff: Date, providerName?: string) {
    const [homeTeamIds, awayTeamIds] = await Promise.all([this.teams.verifiedTeamIds(input.homeTeamName), this.teams.verifiedTeamIds(input.awayTeamName)]);
    if (homeTeamIds.length === 0 || awayTeamIds.length === 0) return null;
    const broad = await this.prisma.match.findMany({
      where: {
        homeTeamId: { in: homeTeamIds }, awayTeamId: { in: awayTeamIds },
        matchTimeUTC: { gte: new Date(kickoff.getTime() - 12 * 60 * 60 * 1000), lte: new Date(kickoff.getTime() + 12 * 60 * 60 * 1000) },
        ...(providerName ? { dataSources: { some: { providerName } } } : {}),
      },
      include: { dataSources: { where: providerName ? { providerName } : undefined, select: { externalId: true } } },
    });
    const nearest = broad.sort((left, right) => Math.abs(left.matchTimeUTC.getTime() - kickoff.getTime()) - Math.abs(right.matchTimeUTC.getTime() - kickoff.getTime()))[0];
    return nearest ? { fixtureId: nearest.dataSources[0]?.externalId ?? "", deltaMinutes: Math.abs(nearest.matchTimeUTC.getTime() - kickoff.getTime()) / 60_000 } : null;
  }

  private date(value: string) {
    return /(?:Z|[+-]\d{2}:?\d{2})$/.test(value) ? new Date(value) : new Date(`${value.replace(" ", "T")}+08:00`);
  }
}
