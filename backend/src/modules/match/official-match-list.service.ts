import { Injectable } from "@nestjs/common";
import { DataFreshness, Prisma } from "@prisma/client";
import { XMLParser } from "fast-xml-parser";
import { PrismaService } from "../../prisma/prisma.service";
import { readBusinessDayBootstrapState } from "../../common/bootstrap/business-day-bootstrap-state";
import { MatchTimeService } from "../match-time/match-time.service";
import type {
  OfficialMarketListType,
  OfficialMarketStateStats,
  OfficialMatchListItemDto,
  OfficialMatchListStats,
} from "./dto/official-match-list-item.dto";
import { MatchAggregationService, type AggregatedMatchGroup } from "./match-aggregation.service";
import { TeamAssetResolver } from "../team-identity/team-asset-resolver.service";
import { normalizeTeamName } from "../team-identity/team-name-normalizer";

const matchInclude = {
  homeTeam: true,
  awayTeam: true,
  odds: { orderBy: { createdAt: "asc" as const } },
  handicaps: { orderBy: { createdAt: "asc" as const } },
  analyses: { orderBy: { score: "desc" as const } },
  dataSources: true,
} satisfies Prisma.MatchInclude;

type MatchData = Prisma.MatchGetPayload<{ include: typeof matchInclude }>;
type MarketEntry = Awaited<ReturnType<PrismaService["officialMarketEntry"]["findMany"]>>[number];
type ListMode = "all" | "jingcai" | "beidan";
type Group = AggregatedMatchGroup<MarketEntry, MatchData>;
type V2Summary = {
  hasBookmaker: boolean;
  sportteryOdds: OfficialMatchListItemDto["sportteryOdds"];
};

const decimal = (value: Prisma.Decimal | null | undefined) => value == null ? null : Number(value);

@Injectable()
export class OfficialMatchListService {
  constructor(private readonly prisma: PrismaService, private readonly time: MatchTimeService, private readonly aggregation: MatchAggregationService, private readonly teamAssets: TeamAssetResolver) {}

  async activeResponse(mode: ListMode, businessDate?: string) {
    return this.response(mode, businessDate, ["SCHEDULED", "LIVE", "MATCHING"]);
  }

  async historyResponse(businessDate?: string) {
    return this.response("all", businessDate, ["FINISHED"]);
  }

  async liveResponse(businessDate?: string) {
    return this.response("all", businessDate, ["LIVE"]);
  }

  async detailForMatch(matchId: number) {
    const linkedEntries = await this.prisma.officialMarketEntry.findMany({
      where: { matchId },
      select: { id: true, businessDate: true, aggregateId: true },
      orderBy: { businessDate: "desc" },
    });
    const businessDate = linkedEntries[0]?.businessDate;
    if (!businessDate) return null;
    const response = await this.response("all", businessDate, ["SCHEDULED", "LIVE", "FINISHED", "POSTPONED", "CANCELLED", "MATCHING"]);
    const linkedIds = new Set(linkedEntries.map((entry) => entry.id));
    return response.data.find((item) => item.matchId === matchId || item.officialEntryIds.some((id) => linkedIds.has(id))) ?? null;
  }

  async detailForAggregate(aggregateId: bigint) {
    const aggregate = await this.prisma.officialMatchAggregate.findUnique({ where: { id: aggregateId }, select: { businessDate: true } });
    if (!aggregate) return null;
    const response = await this.response("all", aggregate.businessDate, ["SCHEDULED", "LIVE", "FINISHED", "POSTPONED", "CANCELLED", "MATCHING"]);
    return response.data.find((item) => item.aggregateId === aggregateId.toString()) ?? null;
  }

  async detailForOfficialEntry(entryId: number) {
    const entry = await this.prisma.officialMarketEntry.findUnique({ where: { id: entryId }, select: { businessDate: true } });
    if (!entry) return null;
    const response = await this.response("all", entry.businessDate, ["SCHEDULED", "LIVE", "FINISHED", "POSTPONED", "CANCELLED", "MATCHING"]);
    return response.data.find((item) => item.officialEntryIds.includes(entryId)) ?? null;
  }

  private async response(mode: ListMode, date: string | undefined, visibleStatuses: OfficialMatchListItemDto["status"][]) {
    const businessDate = this.time.getRange(date).jingCaiDate;
    try {
      const [entries, bootstrap] = await Promise.all([
        this.prisma.officialMarketEntry.findMany({
          where: { businessDate },
          orderBy: [{ kickoffTime: "asc" }, { officialCode: "asc" }],
        }),
        readBusinessDayBootstrapState(this.prisma, businessDate),
      ]);
      const aggregation = await this.buildGroups(entries, businessDate);
      const groups = aggregation.groups;
      const v2ByMatch = await this.v2Summary(groups);
      const logoFallbacks = await this.logoFallbacks(groups, businessDate);
      const allItems = groups.map((group) => this.toDto(group, businessDate, v2ByMatch.get(group.key), logoFallbacks)).sort(this.compareItems);
      const selected = allItems.filter((item) => mode === "all" || (mode === "jingcai" ? item.markets.jingcai : item.markets.beidan)).map((item) => this.forMode(item, mode)).sort(mode === "all" ? this.compareItems : mode === "jingcai" ? (a, b) => this.compareCode(a.officialNumbers.jingcai, b.officialNumbers.jingcai) : (a, b) => this.compareCode(a.officialNumbers.beidan, b.officialNumbers.beidan));
      const data = selected.filter((item) => visibleStatuses.includes(item.status));
      const stats = await this.stats(entries, allItems, selected, businessDate);
      const matchedUniqueMatches = allItems.filter((item) => item.matched).length;
      const matchedEntries = entries.filter((entry) => entry.matchStatus === "MATCHED").length;
      const matchCoverage = {
        officialUniqueMatches: allItems.length,
        matchedUniqueMatches,
        unmatchedEntries: entries.filter((entry) => entry.matchStatus === "UNMATCHED").length,
        matchRate: entries.length ? matchedEntries / entries.length : 0,
        uniqueMatchRate: allItems.length ? matchedUniqueMatches / allItems.length : 0,
      };
      const updated = await this.prisma.syncLog.findFirst({
        where: { status: "SUCCESS", syncType: { in: ["MATCH", "LIVE"] } },
        orderBy: { createdAt: "desc" }, select: { createdAt: true },
      });
      return {
        success: true,
        range: this.time.serialize(businessDate),
        dataUpdatedAt: updated?.createdAt ?? null,
        dataState: bootstrap.dataState,
        bootstrapStatus: bootstrap.bootstrapStatus,
        matchCoverage,
        matchQuality: matchedUniqueMatches === 0 ? "NONE" : matchedUniqueMatches === allItems.length ? "FULL" : "PARTIAL",
        stats,
        aggregation: { originalCount: aggregation.originalCount, afterMergeCount: aggregation.afterMergeCount, removedDuplicates: aggregation.removedDuplicates },
        data,
      };
    } catch {
      return {
        success: false,
        message: "赛事服务暂时不可用，请稍后重试",
        range: this.time.serialize(businessDate),
        dataUpdatedAt: null,
        dataState: "SOURCE_ERROR" as const,
        bootstrapStatus: "LIST_QUERY_FAILED",
        matchCoverage: { officialUniqueMatches: 0, matchedUniqueMatches: 0, unmatchedEntries: 0, matchRate: 0, uniqueMatchRate: 0 },
        matchQuality: "NONE" as const,
        stats: this.emptyStats(),
        data: [] as OfficialMatchListItemDto[],
      };
    }
  }

  private async buildGroups(entries: MarketEntry[], businessDate: string) {
    const matchIds = [...new Set(entries.map((entry) => entry.matchId).filter((id): id is number => id != null))];
    const matches = await this.prisma.match.findMany({ where: { id: { in: matchIds } }, include: matchInclude });
    return this.aggregation.aggregate(entries, matches, businessDate);
  }

  private toDto(group: Group, businessDate: string, v2: V2Summary | undefined, logos: Map<string, string>): OfficialMatchListItemDto {
    const jingcai = group.entries.find((entry) => entry.marketType === "JINGCAI");
    const beidan = group.entries.find((entry) => entry.marketType === "BEIDAN");
    const official = jingcai ?? beidan ?? group.entries[0];
    const match = group.match;
    const analysis = match?.analyses[0] ?? null;
    const handicap = match?.handicaps.at(-1) ?? null;
    const odds = match ? [...match.odds].reverse().find((item) => item.type === "EUROPEAN" || item.type === "THREE_WAY") ?? null : null;
    const fixture = group.providerFixtureId;
    const jcCode = jingcai ? this.jingcaiCode(jingcai.officialCode) : undefined;
    const bdCode = beidan ? this.beidanCode(beidan.officialCode) : undefined;
    const lotteryCodes = [...(jcCode ? [{ type: "JC" as const, code: jcCode }] : []), ...(bdCode ? [{ type: "BD" as const, code: bdCode }] : [])];
    const homeLogo = match?.homeTeamLogo ?? match?.homeTeam.logoUrl ?? match?.homeTeam.logo ?? logos.get(this.normalizeTeam(official.homeTeamName)) ?? null;
    const awayLogo = match?.awayTeamLogo ?? match?.awayTeam.logoUrl ?? match?.awayTeam.logo ?? logos.get(this.normalizeTeam(official.awayTeamName)) ?? null;
    const status: OfficialMatchListItemDto["status"] = !match ? "MATCHING" : match.status;
    const freshness = this.freshness(match);
    const liveAge = match?.lastLiveSyncAt ? Date.now() - match.lastLiveSyncAt.getTime() : Number.POSITIVE_INFINITY;
    const staleAfterKickoff = status === "SCHEDULED" && Date.now() > official.kickoffTime.getTime() + 5 * 60_000;
    const statusDisplay: OfficialMatchListItemDto["statusDisplay"] = status === "MATCHING" ? "MATCHING"
      : status === "FINISHED" ? "FINISHED"
      : status === "POSTPONED" ? "POSTPONED"
      : status === "CANCELLED" ? "CANCELLED"
      : status === "SCHEDULED" ? staleAfterKickoff ? "STATUS_STALE_AFTER_KICKOFF" : "SCHEDULED"
      : freshness === DataFreshness.CACHE ? "CACHE"
      : freshness === DataFreshness.UNKNOWN || liveAge > 30 * 60_000 ? "STATUS_PENDING"
      : freshness === DataFreshness.STALE ? "DATA_DELAYED"
      : match?.statusDetail === "HT" ? "HALFTIME" : "LIVE";
    return {
      displayId: `aggregate-${group.aggregateId.toString()}`,
      aggregateId: group.aggregateId.toString(),
      detailMatchId: group.detailMatchId,
      aggregatedMatchId: match?.id ?? null,
      businessDate,
      officialEntryIds: group.entries.map((entry) => entry.id),
      matchId: group.detailMatchId,
      fixtureId: fixture ?? official.externalFixtureId ?? null,
      providerFixtureId: fixture,
      lotteryCodes,
      marketTypes: lotteryCodes.map((item) => item.type),
      displayCode: lotteryCodes.map((item) => `${item.type === "JC" ? "竞彩" : "北单"}${item.code}`).join(" | "),
      oddsSource: jingcai ? "JC" : null,
      oddsAvailable: Boolean(jingcai && v2?.sportteryOdds.length),
      logoStatus: homeLogo && awayLogo ? "REAL" : "FALLBACK",
      league: { id: match?.leagueId ?? match?.competitionId ?? null, nameZh: official.leagueName, logo: null },
      homeTeam: { id: match?.homeTeamId ?? null, nameZh: official.homeTeamName, logo: homeLogo, logoStatus: homeLogo ? "REAL" : "FALLBACK" },
      awayTeam: { id: match?.awayTeamId ?? null, nameZh: official.awayTeamName, logo: awayLogo, logoStatus: awayLogo ? "REAL" : "FALLBACK" },
      kickoffTimeBeijing: this.time.toBeijing(official.kickoffTime),
      kickoffTimeUtc: official.kickoffTime.toISOString(),
      status,
      statusDetail: match?.statusDetail ?? null,
      statusDisplay,
      minute: statusDisplay === "LIVE" ? match?.minute ?? null : null,
      score: status === "LIVE" || status === "FINISHED" ? { home: match?.homeScore ?? 0, away: match?.awayScore ?? 0 } : null,
      markets: { jingcai: Boolean(jingcai), beidan: Boolean(beidan) },
      officialNumbers: { ...(jcCode ? { jingcai: jcCode } : {}), ...(bdCode ? { beidan: bdCode } : {}) },
      matched: Boolean(match),
      resolutionLevel: !match ? "OFFICIAL_ONLY" : fixture ? "FULL" : "PARTIAL",
      matchConfidence: Math.max(...group.entries.map((entry) => entry.matchConfidence ?? 0)) || null,
      lastLiveSyncAt: match?.lastLiveSyncAt?.toISOString() ?? null,
      dataFreshness: freshness,
      dataAvailability: {
        live: Boolean(match) && freshness === DataFreshness.LIVE,
        odds: Boolean(jingcai && v2?.sportteryOdds.length),
        sporttery: Boolean(jingcai && v2?.sportteryOdds.length),
        bookmaker: Boolean(v2?.hasBookmaker),
        ai: Boolean(analysis),
      },
      sportteryOdds: jingcai ? v2?.sportteryOdds ?? [] : [],
      ai: analysis ? { score: analysis.score, recommendation: analysis.recommendation, confidence: decimal(analysis.confidence) ?? 0, risk: analysis.risk } : null,
      handicap: handicap ? { market: handicap.market, line: decimal(handicap.line) ?? 0, homeOdds: decimal(handicap.homeOdds) ?? 0, awayOdds: decimal(handicap.awayOdds) ?? 0, changeType: handicap.changeType } : null,
      odds: odds ? { type: odds.type, company: odds.company, home: decimal(odds.home) ?? 0, draw: decimal(odds.draw), away: decimal(odds.away) ?? 0, createdAt: odds.createdAt.toISOString() } : null,
    };
  }

  private async v2Summary(groups: Group[]) {
    const matchIds = [...new Set(groups.flatMap((group) => group.matches.map((match) => match.id)))];
    const entryIds = groups.flatMap((group) => group.entries.map((entry) => entry.id));
    const fixtureIds = groups.flatMap((group) => group.providerFixtureId ? [group.providerFixtureId] : []);
    if (!matchIds.length && !entryIds.length) return new Map<string, V2Summary>();
    const latest = await this.prisma.oddsLatestV2.findMany({
      where: { snapshot: { phase: "PRE_MATCH", sourceType: "SPORTTERY", OR: [{ matchId: { in: matchIds } }, { officialMarketEntryId: { in: entryIds } }, { fixtureId: { in: fixtureIds } }] } },
      include: { snapshot: { include: { selections: { orderBy: { selectionKey: "asc" } } } } },
    });
    const result = new Map<string, V2Summary>();
    for (const row of latest) {
      const snapshot = row.snapshot;
      const group = groups.find((item) => (snapshot.matchId != null && item.matches.some((match) => match.id === snapshot.matchId)) || (snapshot.officialMarketEntryId != null && item.entries.some((entry) => entry.id === snapshot.officialMarketEntryId)) || (snapshot.fixtureId != null && item.providerFixtureId === snapshot.fixtureId));
      if (!group) continue;
      const current = result.get(group.key) ?? { hasBookmaker: false, sportteryOdds: [] };
      if (!current.sportteryOdds.some((item) => item.marketKey === snapshot.marketKey)) {
        current.sportteryOdds.push({
          marketKey: snapshot.marketKey,
          label: snapshot.marketKey === "SPORTTERY_HAD" ? "胜平负" : snapshot.marketKey === "SPORTTERY_HHAD" ? "让球胜平负" : snapshot.providerMarketName,
          lineValue: snapshot.lineValue == null ? null : Number(snapshot.lineValue),
          capturedAt: snapshot.capturedAt.toISOString(),
          selections: snapshot.selections.map((selection) => ({ selectionKey: selection.selectionKey, odds: decimal(selection.odds) })),
        });
      }
      result.set(group.key, current);
    }
    for (const summary of result.values()) summary.sportteryOdds.sort((a, b) => a.marketKey.localeCompare(b.marketKey));
    return result;
  }

  private async logoFallbacks(groups: Group[], businessDate: string) {
    const names = [...new Set(groups.flatMap((group) => group.entries.flatMap((entry) => [entry.homeTeamName, entry.awayTeamName])))];
    const translations = await this.prisma.teamTranslation.findMany({ where: { OR: [{ zhName: { in: names } }, { nameZh: { in: names } }] } });
    const englishNames = translations.flatMap((row) => [row.apiName, row.nameEn].filter((value): value is string => Boolean(value)));
    const teams = await this.prisma.team.findMany({ where: { name: { in: englishNames } } });
    const teamByName = new Map(teams.map((team) => [team.name, team.logoUrl ?? team.logo]));
    const result = new Map<string, string>();
    for (const row of translations) { const logo = row.logoUrl ?? teamByName.get(row.apiName) ?? (row.nameEn ? teamByName.get(row.nameEn) : null); if (logo) { result.set(this.normalizeTeam(row.zhName), logo); if (row.nameZh) result.set(this.normalizeTeam(row.nameZh), logo); } }
    const persisted = await this.teamAssets.assetsForBusinessDate(businessDate);
    for (const group of groups) for (const entry of group.entries) {
      for (const name of [entry.homeTeamName, entry.awayTeamName]) {
        const asset = persisted.get(`${normalizeTeamName(name)}::${normalizeTeamName(entry.leagueName)}`);
        if (asset?.status === "REAL" && asset.logoUrl) result.set(this.normalizeTeam(name), asset.logoUrl);
      }
    }
    return result;
  }

  private freshness(match: MatchData | null): DataFreshness {
    if (!match) return DataFreshness.UNKNOWN;
    if (match.dataFreshness === DataFreshness.CACHE) return DataFreshness.CACHE;
    if (!match.lastLiveSyncAt) return DataFreshness.UNKNOWN;
    if (match.status === "LIVE" && Date.now() - match.lastLiveSyncAt.getTime() > 2 * 60_000) return DataFreshness.STALE;
    return match.dataFreshness;
  }

  private async stats(entries: MarketEntry[], all: OfficialMatchListItemDto[], selected: OfficialMatchListItemDto[], businessDate: string): Promise<OfficialMatchListStats> {
    const jingcaiItems = all.filter((item) => item.markets.jingcai);
    const beidanItems = all.filter((item) => item.markets.beidan);
    const active = (items: OfficialMatchListItemDto[]) => items.filter((item) => ["SCHEDULED", "LIVE", "MATCHING"].includes(item.status));
    const selectedActive = active(selected);
    const feeds = await Promise.all([
      this.currentFeedCount("JINGCAI", businessDate),
      this.currentFeedCount("BEIDAN", businessDate),
    ]);
    const marketState = (items: OfficialMatchListItemDto[], snapshotTotal: number, currentOfficialFeedCount: number | null): OfficialMarketStateStats => ({
      snapshotTotal,
      scheduled: items.filter((item) => item.status === "SCHEDULED" || item.status === "MATCHING").length,
      live: items.filter((item) => item.status === "LIVE").length,
      finished: items.filter((item) => item.status === "FINISHED").length,
      active: active(items).length,
      currentOfficialFeedCount,
    });
    const overlapActive = selectedActive.filter((item) => item.markets.jingcai && item.markets.beidan).length;
    return {
      jingcaiCount: active(jingcaiItems).length,
      beidanCount: active(beidanItems).length,
      unionCount: active(all).length,
      overlapCount: overlapActive,
      matchedCount: selectedActive.filter((item) => item.matched).length,
      unmatchedCount: selectedActive.filter((item) => !item.matched).length,
      officialSnapshotCount: selected.length,
      scheduledCount: selected.filter((item) => item.status === "SCHEDULED" || item.status === "MATCHING").length,
      liveCount: selected.filter((item) => item.status === "LIVE").length,
      finishedCount: selected.filter((item) => item.status === "FINISHED").length,
      activeCount: selectedActive.length,
      jingcai: marketState(jingcaiItems, entries.filter((entry) => entry.marketType === "JINGCAI").length, feeds[0]),
      beidan: marketState(beidanItems, entries.filter((entry) => entry.marketType === "BEIDAN").length, feeds[1]),
      unionSnapshotTotal: all.length,
      unionActiveTotal: active(all).length,
    };
  }

  private async currentFeedCount(marketType: OfficialMarketListType, businessDate: string) {
    const snapshot = await this.prisma.officialMarketSnapshot.findFirst({ where: { marketType, businessDate }, orderBy: { fetchedAt: "desc" }, select: { rawPayload: true } });
    if (!snapshot) return null;
    try {
      if (marketType === "JINGCAI") {
        const payload = JSON.parse(snapshot.rawPayload) as { value?: { matchInfoList?: Array<{ businessDate?: string; subMatchList?: Array<{ businessDate?: string; matchDate?: string }> }> } };
        return (payload.value?.matchInfoList ?? []).flatMap((group) => group.subMatchList ?? []).filter((match) => (match.businessDate ?? match.matchDate) === businessDate).length;
      }
      const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
      const array = (value: unknown): unknown[] => value == null ? [] : Array.isArray(value) ? value : [value];
      const text = (value: unknown) => value == null ? "" : String(value).trim();
      const payload = object(new XMLParser({ ignoreAttributes: false, parseTagValue: false, trimValues: true }).parse(snapshot.rawPayload));
      const info = object(payload.info);
      const collect = (container: unknown) => array(object(container).matchInfo).flatMap((group) => array(object(object(group).matchelem).item).map(object));
      const rows = [...collect(info.matches), ...collect(info.matchesp)];
      const window = this.time.getChinaLotteryBusinessWindow(businessDate);
      const codes = new Set(rows.filter((row) => {
        const instant = new Date(text(row.endTime).replace(" ", "T") + "+08:00");
        return !Number.isNaN(instant.getTime()) && instant >= window.startUtc && instant < window.endUtc;
      }).map((row) => text(row.matchupUniqueNo) || text(row.no)));
      return codes.size;
    } catch { return null; }
  }

  private officialIdentity(entry: MarketEntry) {
    const normalize = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[\s.·・\-_]/g, "");
    return [entry.kickoffTime.toISOString(), normalize(entry.homeTeamName), normalize(entry.awayTeamName)].join(":");
  }

  private jingcaiCode(value: string) { return value.match(/(\d{3,4})\s*$/)?.[1] ?? value.trim(); }
  private beidanCode(value: string) { return value.match(/^[^-]+-(\d{4})(?:-|$)/)?.[1] ?? value.match(/(\d{4})/)?.[1] ?? value.trim(); }
  private normalizeTeam(value: string) { return value.normalize("NFKC").toLocaleLowerCase("zh-CN").replace(/[\s._'’·・\-]/g, ""); }
  private compareCode(a?: string, b?: string) { return Number(a ?? Number.MAX_SAFE_INTEGER) - Number(b ?? Number.MAX_SAFE_INTEGER) || String(a ?? "").localeCompare(String(b ?? "")); }
  private forMode(item: OfficialMatchListItemDto, mode: ListMode): OfficialMatchListItemDto {
    if (mode === "all") return item;
    if (mode === "jingcai") {
      const code = item.officialNumbers.jingcai!;
      return { ...item, officialNumbers: { jingcai: code }, lotteryCodes: [{ type: "JC", code }], marketTypes: ["JC"], displayCode: `竞彩${code}` };
    }
    const code = item.officialNumbers.beidan!;
    return { ...item, officialNumbers: { beidan: code }, lotteryCodes: [{ type: "BD", code }], marketTypes: ["BD"], displayCode: `北单${code}` };
  }

  private compareItems(a: OfficialMatchListItemDto, b: OfficialMatchListItemDto) {
    return a.kickoffTimeUtc.localeCompare(b.kickoffTimeUtc)
      || (a.officialNumbers.jingcai ?? a.officialNumbers.beidan ?? "").localeCompare(b.officialNumbers.jingcai ?? b.officialNumbers.beidan ?? "", "zh-CN");
  }

  private emptyStats(): OfficialMatchListStats {
    const market = { snapshotTotal: 0, scheduled: 0, live: 0, finished: 0, active: 0, currentOfficialFeedCount: null };
    return { jingcaiCount: 0, beidanCount: 0, unionCount: 0, overlapCount: 0, matchedCount: 0, unmatchedCount: 0, officialSnapshotCount: 0, scheduledCount: 0, liveCount: 0, finishedCount: 0, activeCount: 0, jingcai: market, beidan: { ...market }, unionSnapshotTotal: 0, unionActiveTotal: 0 };
  }
}
