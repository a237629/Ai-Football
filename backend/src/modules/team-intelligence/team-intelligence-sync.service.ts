import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import { PlayerAvailabilityType, SyncStatus, SyncType } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { ProviderFactory } from "../data-source/provider.factory";
import type { PlayerAvailabilityDTO, StandingDTO } from "../data-provider/dto/team-intelligence.dto";
import { MatchTimeService } from "../match-time/match-time.service";

type StandingsSyncInput = { businessDate: string; maxLeagues?: number; leagueIds?: number[]; preferLocalSeason?: boolean };
type AvailabilitySyncInput = { businessDate: string; naturalDates?: string[] };

@Injectable()
export class TeamIntelligenceSyncService {
  private readonly logger = new Logger(TeamIntelligenceSyncService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly factory: ProviderFactory,
    private readonly time: MatchTimeService,
  ) {}

  async syncStandings(input: StandingsSyncInput) {
    this.assertBusinessDate(input.businessDate);
    const startedAt = Date.now();
    const active = await this.factory.getApiFootballProvider();
    const providerRequestsBefore = active.provider.getRequestCount?.() ?? null;
    if (!active.provider.getMatchesByIds || !active.provider.getStandings || !active.adapter.normalizeStanding) {
      throw new BadRequestException("当前 API-Football Provider 未提供 standings 所需能力");
    }
    const entries = await this.officialMatches(input.businessDate);
    const byLeague = new Map<number, { leagueId: number; fixtureId: string; leagueName: string }>();
    for (const entry of entries) {
      const match = entry.match;
      if (!match?.leagueId) continue;
      const fixtureId = this.fixtureId(entry, active.config.name);
      if (fixtureId && !byLeague.has(match.leagueId)) byLeague.set(match.leagueId, { leagueId: match.leagueId, fixtureId, leagueName: entry.leagueName });
    }
    const requestedIds = input.leagueIds?.length ? [...new Set(input.leagueIds)] : [...byLeague.keys()];
    const maxLeagues = Math.min(Math.max(input.maxLeagues ?? requestedIds.length, 1), 20);
    const selected = requestedIds.map((leagueId) => byLeague.get(leagueId)).filter((item): item is NonNullable<typeof item> => Boolean(item)).slice(0, maxLeagues);
    if (!selected.length) throw new BadRequestException("当前业务日没有可解析的已匹配官方联赛");

    const seasonByLeague = new Map<number, number>();
    if (input.preferLocalSeason) {
      const localSeasons = await this.prisma.leagueStanding.findMany({ where: { leagueId: { in: selected.map((item) => item.leagueId) } }, select: { leagueId: true, season: true }, orderBy: [{ leagueId: "asc" }, { season: "desc" }] });
      for (const row of localSeasons) if (!seasonByLeague.has(row.leagueId)) seasonByLeague.set(row.leagueId, row.season);
    }
    const unresolved = selected.filter((item) => !seasonByLeague.has(item.leagueId));
    const fixtureRows = unresolved.length ? await active.provider.getMatchesByIds(unresolved.map((item) => item.fixtureId)) : [];
    for (const raw of fixtureRows as any[]) {
      const leagueId = Number(raw.league?.id);
      const season = Number(raw.league?.season);
      if (Number.isInteger(leagueId) && Number.isInteger(season)) seasonByLeague.set(leagueId, season);
    }

    let standingsRequests = 0;
    let storedCount = 0;
    let createdCount = 0;
    let updatedCount = 0;
    const mappingRequired: Array<StandingDTO & { reason: "TEAM_MAPPING_REQUIRED" }> = [];
    const leagueResults: Array<Record<string, unknown>> = [];
    const validationSamples: Array<{ raw: Record<string, unknown>; adapter: StandingDTO }> = [];
    const normalizedRows: StandingDTO[] = [];
    for (const league of selected) {
      const season = seasonByLeague.get(league.leagueId);
      if (!season) {
        leagueResults.push({ ...league, status: "SEASON_REQUIRED", requestCost: 0 });
        continue;
      }
      const payloads = await active.provider.getStandings(String(league.leagueId), String(season));
      standingsRequests += 1;
      const normalized: StandingDTO[] = [];
      for (const payload of payloads as any[]) {
        const sourceLeague = payload.league ?? {};
        for (const group of sourceLeague.standings ?? []) {
          for (const row of group ?? []) {
            const value = active.adapter.normalizeStanding({ ...row, leagueId: Number(sourceLeague.id ?? league.leagueId), season: Number(sourceLeague.season ?? season) });
            normalized.push(value);
            normalizedRows.push(value);
            if (validationSamples.length < 10) validationSamples.push({
              raw: {
                leagueId: sourceLeague.id,
                season: sourceLeague.season,
                rank: row.rank,
                team: row.team,
                points: row.points,
                goalsDiff: row.goalsDiff,
                group: row.group,
                form: row.form,
                all: row.all,
                update: row.update,
              },
              adapter: value,
            });
          }
        }
      }
      const aliases = await this.verifiedTeamMap(normalized.map((item) => item.providerTeamId));
      let leagueStored = 0;
      for (const row of normalized) {
        const teamIds = aliases.get(row.providerTeamId) ?? [];
        if (teamIds.length !== 1) {
          mappingRequired.push({ ...row, reason: "TEAM_MAPPING_REQUIRED" });
          continue;
        }
        const key = { leagueId: row.leagueId, season: row.season, teamId: teamIds[0], group: row.group };
        const existing = await this.prisma.leagueStanding.findUnique({ where: { leagueId_season_teamId_group: key }, select: { id: true } });
        await this.prisma.leagueStanding.upsert({
          where: { leagueId_season_teamId_group: key },
          create: { leagueId: row.leagueId, season: row.season, teamId: teamIds[0], providerTeamId: row.providerTeamId, rank: row.rank, points: row.points, played: row.played, won: row.won, drawn: row.drawn, lost: row.lost, goalsFor: row.goalsFor, goalsAgainst: row.goalsAgainst, goalDifference: row.goalDifference, form: row.form, group: row.group, sourceProvider: "API_FOOTBALL", sourceUpdatedAt: row.sourceUpdatedAt },
          update: { providerTeamId: row.providerTeamId, rank: row.rank, points: row.points, played: row.played, won: row.won, drawn: row.drawn, lost: row.lost, goalsFor: row.goalsFor, goalsAgainst: row.goalsAgainst, goalDifference: row.goalDifference, form: row.form, sourceProvider: "API_FOOTBALL", sourceUpdatedAt: row.sourceUpdatedAt, capturedAt: new Date() },
        });
        existing ? updatedCount += 1 : createdCount += 1;
        leagueStored += 1;
        storedCount += 1;
      }
      leagueResults.push({ leagueId: league.leagueId, leagueName: league.leagueName, season, rawCount: normalized.length, storedCount: leagueStored, mappingRequiredCount: normalized.length - leagueStored, requestCost: 1, status: normalized.length ? "SUCCESS" : "NO_DATA" });
    }
    const seasonResolutionRequests = unresolved.length ? 1 : 0;
    const logicalRequests = seasonResolutionRequests + standingsRequests;
    const providerRequestsAfter = active.provider.getRequestCount?.() ?? null;
    const totalRequests = providerRequestsBefore == null || providerRequestsAfter == null ? logicalRequests : providerRequestsAfter - providerRequestsBefore;
    const selectedSeasons = [...seasonByLeague.entries()].filter(([leagueId]) => selected.some((item) => item.leagueId === leagueId));
    const beforeRows = await this.prisma.leagueStanding.count({ where: { OR: selectedSeasons.map(([leagueId, season]) => ({ leagueId, season })) } }) - createdCount;
    const afterRows = beforeRows + createdCount;
    const duplicateGroups = await this.prisma.leagueStanding.groupBy({ by: ["leagueId", "season", "teamId", "group"], where: { OR: selectedSeasons.map(([leagueId, season]) => ({ leagueId, season })) }, _count: true });
    const result = {
      status: storedCount ? (mappingRequired.length ? "PARTIAL" : "SUCCESS") : "NO_DATA",
      businessDate: input.businessDate,
      uniqueLeagueCount: byLeague.size,
      requestedLeagueCount: selected.length,
      seasonRule: "API fixture league.season via one batched getMatchesByIds request",
      seasonResolutionRequests,
      standingsRequests,
      totalRequests,
      logicalRequests,
      standingsRequestCost: standingsRequests,
      storedCount,
      beforeRows,
      afterRows,
      createdCount,
      updatedCount,
      duplicateKeys: duplicateGroups.filter((item) => item._count > 1).length,
      mappingRequiredCount: mappingRequired.length,
      mappingRequired,
      leagueResults,
      validationSamples,
      normalizedRows,
      apiRemaining: active.provider.getApiRemaining?.() ?? null,
      schedulerEnabled: false,
    };
    await this.log(active.config.id, active.config.name, "TEAM_INTELLIGENCE_STANDINGS", totalRequests, storedCount, mappingRequired.length, result, startedAt);
    this.logger.log(`[TEAM INTELLIGENCE] standings ${JSON.stringify({ businessDate: input.businessDate, standingsRequests, storedCount })}`);
    return result;
  }

  async syncAvailability(input: AvailabilitySyncInput) {
    this.assertBusinessDate(input.businessDate);
    const startedAt = Date.now();
    const active = await this.factory.getApiFootballProvider();
    const providerRequestsBefore = active.provider.getRequestCount?.() ?? null;
    if (!active.provider.getInjuriesByDate || !active.adapter.normalizeAvailability) throw new BadRequestException("当前 API-Football Provider 未提供结构化 injuries 能力");
    const entries = await this.officialMatches(input.businessDate);
    const fixtures = new Map<string, { matchId: number; homeTeamId: number; awayTeamId: number }>();
    for (const entry of entries) {
      if (!entry.match) continue;
      const fixtureId = this.fixtureId(entry, active.config.name);
      if (fixtureId) fixtures.set(fixtureId, { matchId: entry.match.id, homeTeamId: entry.match.homeTeamId, awayTeamId: entry.match.awayTeamId });
    }
    const window = this.time.getChinaLotteryBusinessWindow(input.businessDate);
    const fixtureDates = new Set(entries.filter((entry) => entry.match).map((entry) => this.beijingDate(entry.match!.matchTimeUTC)));
    const requestedFilter = input.naturalDates?.length ? new Set(input.naturalDates) : null;
    const requestedDates = window.requestedDates.filter((date) => fixtureDates.has(date) && (!requestedFilter || requestedFilter.has(date)));
    let injuryRequests = 0;
    let sourceRows = 0;
    let relevantRows = 0;
    let storedCount = 0;
    let createdCount = 0;
    let updatedCount = 0;
    const sourceKeyOccurrences = new Map<string, { fixtureId: string; playerId: string; dates: Set<string>; count: number }>();
    const mappingRequired: Array<Record<string, unknown>> = [];
    const validationSamples: Array<{ raw: Record<string, unknown>; adapter: PlayerAvailabilityDTO }> = [];
    for (const date of requestedDates) {
      const rows = await active.provider.getInjuriesByDate(date);
      injuryRequests += 1;
      sourceRows += rows.length;
      for (const raw of rows as any[]) {
        const normalized = active.adapter.normalizeAvailability(raw);
        const fixture = fixtures.get(normalized.fixtureId);
        if (!fixture) continue;
        relevantRows += 1;
        const sourceKey = `${normalized.fixtureId}:${normalized.playerId}`;
        const occurrence = sourceKeyOccurrences.get(sourceKey) ?? { fixtureId: normalized.fixtureId, playerId: normalized.playerId, dates: new Set<string>(), count: 0 };
        occurrence.dates.add(date);
        occurrence.count += 1;
        sourceKeyOccurrences.set(sourceKey, occurrence);
        if (validationSamples.length < 10) validationSamples.push({ raw: { player: raw.player, team: raw.team, fixture: raw.fixture, update: raw.update }, adapter: normalized });
        const aliases = await this.verifiedTeamMap([normalized.providerTeamId]);
        const teamIds = aliases.get(normalized.providerTeamId) ?? [];
        const teamId = teamIds.length === 1 && [fixture.homeTeamId, fixture.awayTeamId].includes(teamIds[0]) ? teamIds[0] : null;
        if (!teamId || !normalized.playerId) {
          mappingRequired.push({ fixtureId: normalized.fixtureId, providerTeamId: normalized.providerTeamId, playerId: normalized.playerId, playerName: normalized.playerName, reason: "TEAM_MAPPING_REQUIRED" });
          continue;
        }
        const uniqueKey = { sourceProvider: "API_FOOTBALL", fixtureId: normalized.fixtureId, playerId: normalized.playerId };
        const existing = await this.prisma.playerAvailability.findUnique({ where: { sourceProvider_fixtureId_playerId: uniqueKey }, select: { id: true } });
        await this.prisma.playerAvailability.upsert({
          where: { sourceProvider_fixtureId_playerId: uniqueKey },
          create: { fixtureId: normalized.fixtureId, matchId: fixture.matchId, teamId, providerTeamId: normalized.providerTeamId, playerId: normalized.playerId, playerName: normalized.playerName, type: normalized.type as PlayerAvailabilityType, reason: normalized.reason, status: normalized.status, sourceProvider: "API_FOOTBALL", sourceUpdatedAt: normalized.sourceUpdatedAt },
          update: { matchId: fixture.matchId, teamId, providerTeamId: normalized.providerTeamId, playerName: normalized.playerName, type: normalized.type as PlayerAvailabilityType, reason: normalized.reason, status: normalized.status, sourceUpdatedAt: normalized.sourceUpdatedAt, capturedAt: new Date() },
        });
        existing ? updatedCount += 1 : createdCount += 1;
        storedCount += 1;
      }
    }
    const fixtureIds = [...fixtures.keys()];
    const afterRows = await this.prisma.playerAvailability.count({ where: { sourceProvider: "API_FOOTBALL", fixtureId: { in: fixtureIds } } });
    const beforeRows = afterRows - createdCount;
    const duplicateGroups = await this.prisma.playerAvailability.groupBy({ by: ["sourceProvider", "fixtureId", "playerId"], where: { sourceProvider: "API_FOOTBALL", fixtureId: { in: fixtureIds } }, _count: true });
    const repeatedSourceKeys = [...sourceKeyOccurrences.values()].filter((item) => item.count > 1).map((item) => ({ fixtureId: item.fixtureId, playerId: item.playerId, occurrences: item.count, requestedDates: [...item.dates] }));
    const providerRequestsAfter = active.provider.getRequestCount?.() ?? null;
    const actualRequests = providerRequestsBefore == null || providerRequestsAfter == null ? injuryRequests : providerRequestsAfter - providerRequestsBefore;
    const result = {
      status: mappingRequired.length ? "PARTIAL" : "SUCCESS",
      businessDate: input.businessDate,
      requestedDates,
      officialFixtureCount: fixtures.size,
      injuryRequests,
      totalRequests: actualRequests,
      logicalRequests: injuryRequests,
      injuryRequestCost: injuryRequests,
      sourceRows,
      relevantRows,
      storedCount,
      beforeRows,
      afterRows,
      createdCount,
      updatedCount,
      uniqueSourceKeys: sourceKeyOccurrences.size,
      repeatedSourceRows: relevantRows - sourceKeyOccurrences.size,
      repeatedSourceKeys,
      duplicateKeys: duplicateGroups.filter((item) => item._count > 1).length,
      mappingRequiredCount: mappingRequired.length,
      mappingRequired,
      validationSamples,
      apiRemaining: active.provider.getApiRemaining?.() ?? null,
      schedulerEnabled: false,
    };
    await this.log(active.config.id, active.config.name, "TEAM_INTELLIGENCE_AVAILABILITY", injuryRequests, storedCount, mappingRequired.length, result, startedAt);
    this.logger.log(`[TEAM INTELLIGENCE] availability ${JSON.stringify({ businessDate: input.businessDate, injuryRequests, storedCount })}`);
    return result;
  }

  async replayLatestStandings(input: { leagueIds?: number[] } = {}) {
    const log = await this.prisma.syncLog.findFirst({ where: { type: "TEAM_INTELLIGENCE_STANDINGS" }, orderBy: { createdAt: "desc" } });
    if (!log) throw new BadRequestException("没有可本地重放的 standings 同步记录");
    const saved = JSON.parse(log.message) as { normalizedRows?: Array<Omit<StandingDTO, "sourceUpdatedAt"> & { sourceUpdatedAt: string | null }> };
    const selectedIds = input.leagueIds?.length ? new Set(input.leagueIds) : null;
    const rows = (saved.normalizedRows ?? []).filter((row) => !selectedIds || selectedIds.has(Number(row.leagueId))).map((row) => ({ ...row, sourceUpdatedAt: row.sourceUpdatedAt ? new Date(row.sourceUpdatedAt) : null }));
    if (!rows.length) throw new BadRequestException("最新同步记录没有完整 normalizedRows，不能安全本地重放");
    const pairs = [...new Map(rows.map((row) => [`${row.leagueId}:${row.season}`, { leagueId: row.leagueId, season: row.season }])).values()];
    const beforeRows = await this.prisma.leagueStanding.count({ where: { OR: pairs } });
    const aliases = await this.verifiedTeamMap(rows.map((row) => row.providerTeamId));
    let createdCount = 0;
    let updatedCount = 0;
    const mappingRequired: Array<{ leagueId: number; season: number; providerTeamId: string; teamName: string }> = [];
    for (const row of rows) {
      const teamIds = aliases.get(row.providerTeamId) ?? [];
      if (teamIds.length !== 1) { mappingRequired.push({ leagueId: row.leagueId, season: row.season, providerTeamId: row.providerTeamId, teamName: row.teamName }); continue; }
      const key = { leagueId: row.leagueId, season: row.season, teamId: teamIds[0], group: row.group };
      const existing = await this.prisma.leagueStanding.findUnique({ where: { leagueId_season_teamId_group: key }, select: { id: true } });
      await this.prisma.leagueStanding.upsert({
        where: { leagueId_season_teamId_group: key },
        create: { leagueId: row.leagueId, season: row.season, teamId: teamIds[0], providerTeamId: row.providerTeamId, rank: row.rank, points: row.points, played: row.played, won: row.won, drawn: row.drawn, lost: row.lost, goalsFor: row.goalsFor, goalsAgainst: row.goalsAgainst, goalDifference: row.goalDifference, form: row.form, group: row.group, sourceProvider: "API_FOOTBALL", sourceUpdatedAt: row.sourceUpdatedAt },
        update: { providerTeamId: row.providerTeamId, rank: row.rank, points: row.points, played: row.played, won: row.won, drawn: row.drawn, lost: row.lost, goalsFor: row.goalsFor, goalsAgainst: row.goalsAgainst, goalDifference: row.goalDifference, form: row.form, sourceProvider: "API_FOOTBALL", sourceUpdatedAt: row.sourceUpdatedAt, capturedAt: new Date() },
      });
      existing ? updatedCount += 1 : createdCount += 1;
    }
    const afterRows = await this.prisma.leagueStanding.count({ where: { OR: pairs } });
    const groups = await this.prisma.leagueStanding.groupBy({ by: ["leagueId", "season", "teamId", "group"], where: { OR: pairs }, _count: true });
    return { status: mappingRequired.length ? "PARTIAL" : "SUCCESS", sourceSyncLogId: log.id, providerRows: rows.length, beforeRows, afterRows, createdCount, updatedCount, duplicateKeys: groups.filter((item) => item._count > 1).length, mappingRequired, externalApiRequests: 0 };
  }

  private officialMatches(businessDate: string) {
    return this.prisma.officialMarketEntry.findMany({
      where: { businessDate, matchId: { not: null } },
      include: { match: { include: { dataSources: true } } },
      orderBy: { id: "asc" },
    });
  }

  private fixtureId(entry: Awaited<ReturnType<TeamIntelligenceSyncService["officialMatches"]>>[number], providerName: string) {
    return entry.match?.dataSources.find((source) => source.providerName === providerName || /api.?football/i.test(source.providerName))?.externalId
      ?? entry.matchedFixtureId
      ?? entry.externalFixtureId
      ?? null;
  }

  private async verifiedTeamMap(providerTeamIds: string[]) {
    const unique = [...new Set(providerTeamIds.filter(Boolean))];
    const [sources, aliases] = await Promise.all([
      this.prisma.teamDataSource.findMany({ where: { providerName: "API_FOOTBALL", externalId: { in: unique }, verified: true }, select: { externalId: true, teamId: true } }),
      this.prisma.teamAlias.findMany({ where: { apiTeamId: { in: unique }, verified: true }, select: { apiTeamId: true, teamId: true } }),
    ]);
    const map = new Map<string, number[]>();
    for (const source of sources) {
      const values = map.get(source.externalId) ?? [];
      if (!values.includes(source.teamId)) values.push(source.teamId);
      map.set(source.externalId, values);
    }
    for (const alias of aliases) {
      const values = map.get(alias.apiTeamId) ?? [];
      if (!values.includes(alias.teamId)) values.push(alias.teamId);
      map.set(alias.apiTeamId, values);
    }
    return map;
  }

  private async log(providerId: number, provider: string, type: string, requestCount: number, successCount: number, failedCount: number, result: object, startedAt: number) {
    await this.prisma.syncLog.create({ data: { provider, providerId, type, syncType: SyncType.MATCH, status: successCount ? (failedCount ? SyncStatus.FAILED : SyncStatus.SUCCESS) : SyncStatus.FAILED, requestCount, successCount, failedCount, message: JSON.stringify(result), syncDuration: Date.now() - startedAt, recordCount: successCount } });
  }

  private assertBusinessDate(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new BadRequestException("businessDate 必须为 YYYY-MM-DD");
    this.time.getChinaLotteryBusinessWindow(value);
  }

  private beijingDate(value: Date) {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(value);
  }
}
