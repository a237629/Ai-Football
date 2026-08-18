import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

const historySelect = {
  id: true,
  matchTimeUTC: true,
  homeTeamId: true,
  awayTeamId: true,
  homeScore: true,
  awayScore: true,
  homeTeamNameZh: true,
  awayTeamNameZh: true,
  homeTeam: { select: { name: true } },
  awayTeam: { select: { name: true } },
} satisfies Prisma.MatchSelect;

type HistoryRow = Prisma.MatchGetPayload<{ select: typeof historySelect }>;

@Injectable()
export class TeamIntelligenceQueryService {
  private readonly standingsCurrentMs = 36 * 60 * 60 * 1000;

  constructor(private readonly prisma: PrismaService) {}

  async forMatch(matchId: number) {
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      include: {
        homeTeam: true,
        awayTeam: true,
        news: { orderBy: { importance: "desc" } },
      },
    });
    if (!match) throw new NotFoundException("比赛不存在");
    const [standings, homeRecent, awayRecent, h2h, availability] = await Promise.all([
      this.standingsForMatch(match.leagueId, match.homeTeamId, match.awayTeamId, match.homeTeam.ranking, match.awayTeam.ranking),
      this.prisma.match.findMany({ where: { id: { not: match.id }, status: "FINISHED", matchTimeUTC: { lt: match.matchTimeUTC }, OR: [{ homeTeamId: match.homeTeamId }, { awayTeamId: match.homeTeamId }] }, select: historySelect, orderBy: { matchTimeUTC: "desc" }, take: 5 }),
      this.prisma.match.findMany({ where: { id: { not: match.id }, status: "FINISHED", matchTimeUTC: { lt: match.matchTimeUTC }, OR: [{ homeTeamId: match.awayTeamId }, { awayTeamId: match.awayTeamId }] }, select: historySelect, orderBy: { matchTimeUTC: "desc" }, take: 5 }),
      this.prisma.match.findMany({ where: { id: { not: match.id }, status: "FINISHED", matchTimeUTC: { lt: match.matchTimeUTC }, OR: [{ homeTeamId: match.homeTeamId, awayTeamId: match.awayTeamId }, { homeTeamId: match.awayTeamId, awayTeamId: match.homeTeamId }] }, select: historySelect, orderBy: { matchTimeUTC: "desc" }, take: 5 }),
      this.prisma.playerAvailability.findMany({ where: { matchId }, orderBy: [{ teamId: "asc" }, { playerName: "asc" }] }),
    ]);
    const homeForm = this.form(homeRecent, match.homeTeamId);
    const awayForm = this.form(awayRecent, match.awayTeamId);
    const structured = availability.length > 0;
    const legacy = structured ? [] : match.news.filter((item) => item.type === "INJURY").map((item) => ({ id: `legacy-${item.id}`, playerName: item.title.replace(/伤停$/, ""), type: "UNKNOWN" as const, reason: item.content, status: "LEGACY_MATCH_NEWS", sourceUpdatedAt: null, capturedAt: null }));
    const availabilityItem = (item: typeof availability[number]) => ({ id: item.id, fixtureId: item.fixtureId, teamId: item.teamId, playerId: item.playerId, playerName: item.playerName, type: item.type, reason: item.reason, status: item.status, sourceProvider: item.sourceProvider, sourceUpdatedAt: item.sourceUpdatedAt?.toISOString() ?? null, capturedAt: item.capturedAt.toISOString() });
    return {
      matchId,
      standings,
      recentForm: { available: homeForm.matches.length > 0 || awayForm.matches.length > 0, home: homeForm, away: awayForm },
      h2h: {
        available: h2h.length > 0,
        summary: { homeWins: h2h.filter((row) => this.winner(row) === match.homeTeamId).length, draws: h2h.filter((row) => this.winner(row) == null).length, awayWins: h2h.filter((row) => this.winner(row) === match.awayTeamId).length },
        matches: h2h.map((row) => ({ matchId: row.id, kickoff: row.matchTimeUTC.toISOString(), homeTeamId: row.homeTeamId, awayTeamId: row.awayTeamId, homeTeamName: row.homeTeamNameZh ?? row.homeTeam.name, awayTeamName: row.awayTeamNameZh ?? row.awayTeam.name, homeScore: row.homeScore, awayScore: row.awayScore })),
      },
      playerAvailability: {
        available: structured || legacy.length > 0,
        legacyFallback: !structured && legacy.length > 0,
        home: availability.filter((item) => item.teamId === match.homeTeamId).map(availabilityItem),
        away: availability.filter((item) => item.teamId === match.awayTeamId).map(availabilityItem),
        unassignedLegacy: legacy,
      },
      lineupsAvailability: { available: false, status: "NOT_INTEGRATED" },
      newsAvailability: { available: false, status: "NOT_INTEGRATED" },
      externalApiRequests: 0,
    };
  }

  async leagueStandings(leagueId: number, season?: number, group?: string) {
    const latest = season ?? (await this.prisma.leagueStanding.findFirst({ where: { leagueId }, orderBy: [{ season: "desc" }, { capturedAt: "desc" }], select: { season: true } }))?.season;
    if (!latest) return { status: "NO_DATA", leagueId, season: null, group: group ?? null, sourceUpdatedAt: null, capturedAt: null, updatedAt: null, freshness: "UNKNOWN", coverage: { providerRows: 0, mappedRows: 0, unmappedRows: 0, coverageRate: null, status: "PARTIAL" }, rows: [], externalApiRequests: 0 };
    const rows = await this.prisma.leagueStanding.findMany({ where: { leagueId, season: latest, ...(group == null ? {} : { group }) }, include: { team: { include: { aliases: { where: { verified: true }, orderBy: { confidence: "desc" } } } } }, orderBy: [{ group: "asc" }, { rank: "asc" }] });
    const league = await this.prisma.leagueMapping.findUnique({ where: { leagueId } });
    const sourceUpdatedAt = this.latestDate(rows.map((row) => row.sourceUpdatedAt));
    const providerRows = await this.providerRowCount(leagueId, latest);
    const mappedRows = rows.length;
    return {
      status: rows.length ? "OK" : "NO_DATA",
      leagueId,
      leagueName: league?.leagueNameZh ?? league?.leagueNameEn ?? `联赛 ${leagueId}`,
      season: latest,
      group: group ?? null,
      sourceUpdatedAt,
      capturedAt: this.latestDate(rows.map((row) => row.capturedAt)),
      updatedAt: this.latestDate(rows.map((row) => row.updatedAt)),
      freshness: this.freshness(sourceUpdatedAt),
      coverage: { providerRows, mappedRows, unmappedRows: Math.max(providerRows - mappedRows, 0), coverageRate: providerRows ? Number((mappedRows / providerRows).toFixed(4)) : null, status: providerRows > 0 && mappedRows >= providerRows ? "FULL" : "PARTIAL" },
      rows: rows.map((row) => this.standingDto(row)),
      externalApiRequests: 0,
    };
  }

  private async standingsForMatch(leagueId: number | null, homeTeamId: number, awayTeamId: number, homeLegacy: number | null, awayLegacy: number | null) {
    if (!leagueId) return { available: homeLegacy != null || awayLegacy != null, dataQuality: "LEGACY_PARTIAL", season: null, sourceUpdatedAt: null, freshness: "UNKNOWN", home: homeLegacy == null ? null : { rank: homeLegacy, legacyFallback: true }, away: awayLegacy == null ? null : { rank: awayLegacy, legacyFallback: true }, context: [] };
    const latest = await this.prisma.leagueStanding.findFirst({ where: { leagueId, teamId: { in: [homeTeamId, awayTeamId] } }, orderBy: [{ season: "desc" }, { capturedAt: "desc" }] });
    if (!latest) return { available: homeLegacy != null || awayLegacy != null, dataQuality: "LEGACY_PARTIAL", season: null, sourceUpdatedAt: null, freshness: "UNKNOWN", home: homeLegacy == null ? null : { rank: homeLegacy, legacyFallback: true }, away: awayLegacy == null ? null : { rank: awayLegacy, legacyFallback: true }, context: [] };
    const rows = await this.prisma.leagueStanding.findMany({ where: { leagueId, season: latest.season }, include: { team: { include: { aliases: { where: { verified: true }, orderBy: { confidence: "desc" } } } } }, orderBy: [{ group: "asc" }, { rank: "asc" }] });
    const home = rows.find((row) => row.teamId === homeTeamId) ?? null;
    const away = rows.find((row) => row.teamId === awayTeamId) ?? null;
    const targetRanks = [home, away].filter((item): item is NonNullable<typeof item> => Boolean(item));
    const context = rows.filter((row) => targetRanks.some((target) => row.group === target.group && Math.abs(row.rank - target.rank) <= 2));
    const sourceUpdatedAt = this.latestDate(rows.map((row) => row.sourceUpdatedAt));
    const providerRows = await this.providerRowCount(leagueId, latest.season);
    return { available: Boolean(home || away), dataQuality: home && away ? "FULL" : "PARTIAL", season: latest.season, sourceUpdatedAt, freshness: this.freshness(sourceUpdatedAt), coverage: { providerRows, mappedRows: rows.length, unmappedRows: Math.max(providerRows - rows.length, 0), coverageRate: providerRows ? Number((rows.length / providerRows).toFixed(4)) : null, status: providerRows > 0 && rows.length >= providerRows ? "FULL" : "PARTIAL" }, home: home ? this.standingDto(home) : null, away: away ? this.standingDto(away) : null, context: context.map((row) => this.standingDto(row)), fullStandingsPath: `/league/${leagueId}/standings?season=${latest.season}` };
  }

  private standingDto(row: any) {
    const aliases = row.team?.aliases ?? [];
    const chinese = aliases.find((alias: any) => /[\u3400-\u9fff]/.test(alias.alias));
    return { teamId: row.teamId, providerTeamId: row.providerTeamId, teamName: chinese?.alias ?? row.team?.name ?? row.providerTeamId, teamLogo: row.team?.logoUrl ?? row.team?.logo ?? null, rank: row.rank, points: row.points, played: row.played, won: row.won, drawn: row.drawn, lost: row.lost, goalsFor: row.goalsFor, goalsAgainst: row.goalsAgainst, goalDifference: row.goalDifference, form: row.form, group: row.group, sourceProvider: row.sourceProvider, sourceUpdatedAt: row.sourceUpdatedAt?.toISOString() ?? null, capturedAt: row.capturedAt.toISOString(), legacyFallback: false };
  }

  private form(rows: HistoryRow[], teamId: number) {
    const matches = rows.map((row) => {
      const isHome = row.homeTeamId === teamId;
      const goalsFor = isHome ? row.homeScore : row.awayScore;
      const goalsAgainst = isHome ? row.awayScore : row.homeScore;
      return { matchId: row.id, kickoff: row.matchTimeUTC.toISOString(), result: goalsFor > goalsAgainst ? "W" as const : goalsFor < goalsAgainst ? "L" as const : "D" as const, goalsFor, goalsAgainst, venue: isHome ? "HOME" as const : "AWAY" as const, opponentId: isHome ? row.awayTeamId : row.homeTeamId, opponentName: isHome ? row.awayTeamNameZh ?? row.awayTeam.name : row.homeTeamNameZh ?? row.homeTeam.name, score: `${row.homeScore}:${row.awayScore}` };
    });
    const won = matches.filter((item) => item.result === "W").length;
    const drawn = matches.filter((item) => item.result === "D").length;
    const lost = matches.filter((item) => item.result === "L").length;
    const goalsFor = matches.reduce((sum, item) => sum + item.goalsFor, 0);
    const goalsAgainst = matches.reduce((sum, item) => sum + item.goalsAgainst, 0);
    return { matches, summary: { played: matches.length, won, drawn, lost, goalsFor, goalsAgainst, avgGoalsFor: matches.length ? Number((goalsFor / matches.length).toFixed(2)) : 0, avgGoalsAgainst: matches.length ? Number((goalsAgainst / matches.length).toFixed(2)) : 0 } };
  }

  private winner(row: HistoryRow) { return row.homeScore === row.awayScore ? null : row.homeScore > row.awayScore ? row.homeTeamId : row.awayTeamId; }
  private latestDate(values: Array<Date | null>) { const dates = values.filter((value): value is Date => value != null); return dates.length ? new Date(Math.max(...dates.map((value) => value.getTime()))).toISOString() : null; }
  private freshness(sourceUpdatedAt: string | null) { if (!sourceUpdatedAt) return "UNKNOWN" as const; return Date.now() - new Date(sourceUpdatedAt).getTime() <= this.standingsCurrentMs ? "CURRENT" as const : "STALE" as const; }
  private async providerRowCount(leagueId: number, season: number) {
    const logs = await this.prisma.syncLog.findMany({ where: { type: "TEAM_INTELLIGENCE_STANDINGS" }, orderBy: { createdAt: "desc" }, take: 20, select: { message: true } });
    for (const log of logs) {
      try {
        const result = JSON.parse(log.message);
        const league = result.leagueResults?.find((item: any) => Number(item.leagueId) === leagueId && Number(item.season) === season);
        if (league && Number.isInteger(Number(league.rawCount))) return Number(league.rawCount);
      } catch {}
    }
    return 0;
  }
}
