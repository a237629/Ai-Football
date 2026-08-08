import { randomInt } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { ApiFootballLiveOddsAdapterV2, type ApiFootballLiveOddsRaw } from "./adapters/api-football-live-odds.adapter-v2";
import { ApiFootballPreMatchOddsAdapterV2, type ApiFootballPreMatchOddsRaw } from "./adapters/api-football-prematch-odds.adapter-v2";
import { SportteryOddsAdapter, type SportteryOddsMatch } from "./adapters/sporttery-odds.adapter";
import type { OddsPreviewStatus, OddsSnapshotV2Dto } from "./contracts/odds-v2.contract";

type ApiEnvelope<T> = { errors?: Record<string, string> | string[]; results?: number; paging?: { current?: number; total?: number }; response?: T[] };

@Injectable()
export class OddsV2PreviewService {
  private readonly apiBaseUrl = process.env.API_FOOTBALL_BASE_URL ?? "https://v3.football.api-sports.io";
  private readonly apiKey = process.env.API_FOOTBALL_KEY ?? "";

  constructor(
    private readonly prisma: PrismaService,
    private readonly sportteryAdapter: SportteryOddsAdapter,
    private readonly prematchAdapter: ApiFootballPreMatchOddsAdapterV2,
    private readonly liveAdapter: ApiFootballLiveOddsAdapterV2,
  ) {}

  async previewSporttery(businessDate?: string, sampleSize = 5) {
    const snapshot = await this.prisma.officialMarketSnapshot.findFirst({
      where: { marketType: "JINGCAI", ...(businessDate ? { businessDate } : {}) },
      orderBy: { fetchedAt: "desc" },
    });
    if (!snapshot) return this.failure("NO_ODDS_DATA", "未找到已保存的 Sporttery 官方快照");

    const payload = this.parseSporttery(snapshot.rawPayload);
    const allMatches = (payload.value?.matchInfoList ?? []).flatMap((group) => group.subMatchList ?? []);
    const effectiveBusinessDate = businessDate ?? snapshot.businessDate;
    const matches = allMatches.filter((match) => String(match.businessDate ?? "") === effectiveBusinessDate);
    const entries = await this.prisma.officialMarketEntry.findMany({
      where: { marketType: "JINGCAI", businessDate: effectiveBusinessDate },
      select: { id: true, matchId: true, officialCode: true, matchedFixtureId: true },
    });
    const entryByCode = new Map(entries.map((entry) => [entry.officialCode, entry]));
    const capturedAt = snapshot.fetchedAt.toISOString();
    const converted = matches.flatMap((match) => {
      const officialCode = String(match.matchNumStr ?? "");
      const binding = entryByCode.get(officialCode);
      if (!binding) return [];
      return [{
        officialMarketEntryId: binding.id,
        matchId: binding.matchId,
        fixtureId: binding.matchedFixtureId,
        officialCode,
        league: String(match.leagueAllName ?? ""),
        homeTeam: String(match.homeTeamAllName ?? ""),
        awayTeam: String(match.awayTeamAllName ?? ""),
        snapshots: this.sportteryAdapter.adapt(match, binding, capturedAt),
      }];
    });
    const availability = (poolCode: string) => matches.filter((match) => (match.oddsList ?? []).some((item) => item.poolCode === poolCode && this.sportteryAdapter.hasAvailable(item))).length;
    const availableSnapshots = converted.reduce((sum, item) => sum + item.snapshots.length, 0);
    const status: OddsPreviewStatus = availableSnapshots > 0 ? "OK" : "NO_ODDS_DATA";
    return {
      status,
      writeDatabase: false,
      sourceType: "SPORTTERY",
      provider: "SPORTTERY",
      phase: "PRE_MATCH",
      businessDate: effectiveBusinessDate,
      sourceSnapshotId: snapshot.id,
      sourceFetchedAt: snapshot.fetchedAt,
      matches: matches.length,
      boundOfficialEntries: converted.length,
      hadAvailable: availability("HAD"),
      hhadAvailable: availability("HHAD"),
      crsAvailable: availability("CRS"),
      ttgAvailable: availability("TTG"),
      hafuAvailable: availability("HAFU"),
      availableSnapshots,
      samples: this.randomSample(converted.filter((item) => item.snapshots.length > 0), sampleSize),
    };
  }

  async previewApiFootballPrematch(fixtureIds: string[]) {
    const ids = this.validateFixtureIds(fixtureIds);
    const matchMap = await this.matchIdsByFixture(ids);
    const items: Array<{ fixtureId: string; snapshots: OddsSnapshotV2Dto[] }> = [];
    let apiRemaining: number | null = null;
    try {
      for (const fixtureId of ids) {
        const result = await this.apiRequest<ApiFootballPreMatchOddsRaw>("/odds", { fixture: fixtureId });
        apiRemaining = result.remaining;
        const capturedAt = new Date().toISOString();
        const snapshots = result.payload.response?.flatMap((raw) => this.prematchAdapter.adapt(raw, matchMap.get(fixtureId) ?? null, capturedAt)) ?? [];
        items.push({ fixtureId, snapshots });
      }
    } catch (error) {
      return this.sourceFailure(error);
    }
    const snapshotCount = items.reduce((sum, item) => sum + item.snapshots.length, 0);
    return {
      status: snapshotCount > 0 ? "OK" : "NO_ODDS_DATA",
      writeDatabase: false,
      sourceType: "BOOKMAKER",
      provider: "API_FOOTBALL",
      phase: "PRE_MATCH",
      requestedFixtureIds: ids,
      apiRequests: ids.length,
      apiRemaining,
      snapshotCount,
      bookmakerCount: new Set(items.flatMap((item) => item.snapshots.map((snapshot) => snapshot.bookmaker?.externalBookmakerId).filter(Boolean))).size,
      marketKeys: [...new Set(items.flatMap((item) => item.snapshots.map((snapshot) => snapshot.marketKey)))],
      fixtures: items,
    };
  }

  async previewApiFootballLive(fixtureIds: string[], sampleSize = 3) {
    const ids = fixtureIds.length > 0 ? this.validateFixtureIds(fixtureIds) : [];
    try {
      const result = await this.apiRequest<ApiFootballLiveOddsRaw>("/odds/live", {});
      const selectedRaw = (result.payload.response ?? []).filter((raw) => ids.length === 0 || ids.includes(String(raw.fixture?.id ?? ""))).slice(0, sampleSize);
      const selectedIds = selectedRaw.map((raw) => String(raw.fixture?.id ?? ""));
      const matchMap = await this.matchIdsByFixture(selectedIds);
      const capturedAt = new Date().toISOString();
      const fixtures = selectedRaw.map((raw) => {
        const fixtureId = String(raw.fixture?.id ?? "");
        return { fixtureId, snapshots: this.liveAdapter.adapt(raw, matchMap.get(fixtureId) ?? null, capturedAt) };
      });
      const snapshotCount = fixtures.reduce((sum, item) => sum + item.snapshots.length, 0);
      return {
        status: snapshotCount > 0 ? "OK" : "NO_ODDS_DATA",
        writeDatabase: false,
        sourceType: "LIVE_AGGREGATED",
        provider: "API_FOOTBALL",
        phase: "LIVE",
        bookmaker: null,
        requestedFixtureIds: ids,
        apiRequests: 1,
        apiRemaining: result.remaining,
        sourceResultCount: result.payload.results ?? result.payload.response?.length ?? 0,
        snapshotCount,
        marketKeys: [...new Set(fixtures.flatMap((item) => item.snapshots.map((snapshot) => snapshot.marketKey)))],
        fixtures,
      };
    } catch (error) {
      return this.sourceFailure(error);
    }
  }

  private parseSporttery(rawPayload: string): { value?: { matchInfoList?: Array<{ subMatchList?: SportteryOddsMatch[] }> } } {
    try { return JSON.parse(rawPayload) as { value?: { matchInfoList?: Array<{ subMatchList?: SportteryOddsMatch[] }> } }; }
    catch { throw new Error("已保存的 Sporttery 快照不是有效 JSON"); }
  }

  private validateFixtureIds(fixtureIds: string[]) {
    const ids = [...new Set(fixtureIds.map(String).map((id) => id.trim()).filter(Boolean))];
    if (ids.length === 0) throw new Error("至少提供一个 fixtureId");
    if (ids.length > 5) throw new Error("诊断 preview 最多允许 5 个 fixtureId");
    if (ids.some((id) => !/^\d+$/.test(id))) throw new Error("fixtureId 必须为数字字符串");
    return ids;
  }

  private async matchIdsByFixture(fixtureIds: string[]) {
    if (fixtureIds.length === 0) return new Map<string, number>();
    const sources = await this.prisma.dataSource.findMany({ where: { providerName: "API Football", externalId: { in: fixtureIds } }, select: { externalId: true, matchId: true } });
    return new Map(sources.map((source) => [source.externalId, source.matchId]));
  }

  private async apiRequest<T>(path: string, params: Record<string, string>) {
    if (!this.apiKey) throw new Error("API_FOOTBALL_KEY 未配置");
    const url = new URL(path, this.apiBaseUrl);
    Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      const response = await fetch(url, { headers: { "x-apisports-key": this.apiKey }, signal: controller.signal });
      const payload = await response.json() as ApiEnvelope<T>;
      if (!response.ok) throw new Error(`API-Football HTTP ${response.status}`);
      if (payload.errors && Object.keys(payload.errors).length > 0) throw new Error(`API-Football: ${JSON.stringify(payload.errors)}`);
      const remainingValue = response.headers.get("x-ratelimit-requests-remaining") ?? response.headers.get("x-ratelimit-remaining");
      return { payload, remaining: remainingValue === null || Number.isNaN(Number(remainingValue)) ? null : Number(remainingValue) };
    } finally { clearTimeout(timer); }
  }

  private sourceFailure(error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    const limited = /429|limit|quota|exhausted|too many/i.test(message);
    return this.failure(limited ? "SOURCE_LIMITED" : "SOURCE_ERROR", message);
  }

  private failure(status: Exclude<OddsPreviewStatus, "OK">, message: string) {
    return { status, writeDatabase: false, message };
  }

  private randomSample<T>(values: T[], size: number) {
    const copy = [...values];
    for (let index = copy.length - 1; index > 0; index--) {
      const target = randomInt(index + 1);
      [copy[index], copy[target]] = [copy[target], copy[index]];
    }
    return copy.slice(0, Math.min(Math.max(size, 1), 5));
  }
}
