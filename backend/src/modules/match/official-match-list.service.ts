import { Injectable } from "@nestjs/common";
import { DataFreshness, Prisma } from "@prisma/client";
import { XMLParser } from "fast-xml-parser";
import { PrismaService } from "../../prisma/prisma.service";
import { MatchTimeService } from "../match-time/match-time.service";
import type {
  OfficialMarketListType,
  OfficialMarketStateStats,
  OfficialMatchListItemDto,
  OfficialMatchListStats,
} from "./dto/official-match-list-item.dto";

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
type Group = { key: string; entries: MarketEntry[]; match: MatchData | null };

const decimal = (value: Prisma.Decimal | null | undefined) => value == null ? null : Number(value);

@Injectable()
export class OfficialMatchListService {
  constructor(private readonly prisma: PrismaService, private readonly time: MatchTimeService) {}

  async activeResponse(mode: ListMode, businessDate?: string) {
    return this.response(mode, businessDate, ["SCHEDULED", "LIVE", "MATCHING"]);
  }

  async historyResponse(businessDate?: string) {
    return this.response("all", businessDate, ["FINISHED"]);
  }

  private async response(mode: ListMode, date: string | undefined, visibleStatuses: OfficialMatchListItemDto["status"][]) {
    const businessDate = this.time.getRange(date).jingCaiDate;
    try {
      const entries = await this.prisma.officialMarketEntry.findMany({
        where: { businessDate },
        orderBy: [{ kickoffTime: "asc" }, { officialCode: "asc" }],
      });
      const groups = await this.buildGroups(entries);
      const allItems = groups.map((group) => this.toDto(group, businessDate)).sort(this.compareItems);
      const selected = allItems.filter((item) => mode === "all" || (mode === "jingcai" ? item.markets.jingcai : item.markets.beidan));
      const data = selected.filter((item) => visibleStatuses.includes(item.status));
      const stats = await this.stats(entries, allItems, selected, businessDate);
      const updated = await this.prisma.syncLog.findFirst({
        where: { status: "SUCCESS", syncType: { in: ["MATCH", "LIVE"] } },
        orderBy: { createdAt: "desc" }, select: { createdAt: true },
      });
      return {
        success: true,
        range: this.time.serialize(businessDate),
        dataUpdatedAt: updated?.createdAt ?? null,
        stats,
        data,
      };
    } catch {
      return {
        success: false,
        message: "赛事服务暂时不可用，请稍后重试",
        range: this.time.serialize(businessDate),
        dataUpdatedAt: null,
        stats: this.emptyStats(),
        data: [] as OfficialMatchListItemDto[],
      };
    }
  }

  private async buildGroups(entries: MarketEntry[]) {
    const matchIds = [...new Set(entries.map((entry) => entry.matchId).filter((id): id is number => id != null))];
    const matches = await this.prisma.match.findMany({ where: { id: { in: matchIds } }, include: matchInclude });
    const matchById = new Map(matches.map((match) => [match.id, match]));
    const groups = new Map<string, Group>();
    for (const entry of entries) {
      const key = entry.matchId != null ? `match:${entry.matchId}` : `official:${this.officialIdentity(entry)}`;
      const existing = groups.get(key);
      if (existing) existing.entries.push(entry);
      else groups.set(key, { key, entries: [entry], match: entry.matchId == null ? null : matchById.get(entry.matchId) ?? null });
    }
    return [...groups.values()];
  }

  private toDto(group: Group, businessDate: string): OfficialMatchListItemDto {
    const jingcai = group.entries.find((entry) => entry.marketType === "JINGCAI");
    const beidan = group.entries.find((entry) => entry.marketType === "BEIDAN");
    const official = jingcai ?? beidan ?? group.entries[0];
    const match = group.match;
    const analysis = match?.analyses[0] ?? null;
    const handicap = match?.handicaps.at(-1) ?? null;
    const odds = match ? [...match.odds].reverse().find((item) => item.type === "EUROPEAN" || item.type === "THREE_WAY") ?? null : null;
    const fixture = match?.dataSources.find((source) => source.providerName.toLowerCase().includes("api-football"))
      ?? match?.dataSources.find((source) => source.providerName.toLowerCase() !== "mock") ?? null;
    const status: OfficialMatchListItemDto["status"] = !match ? "MATCHING" : match.status;
    const freshness = this.freshness(match);
    const liveAge = match?.lastLiveSyncAt ? Date.now() - match.lastLiveSyncAt.getTime() : Number.POSITIVE_INFINITY;
    const statusDisplay: OfficialMatchListItemDto["statusDisplay"] = status === "MATCHING" ? "MATCHING"
      : status === "FINISHED" ? "FINISHED"
      : status === "POSTPONED" ? "POSTPONED"
      : status === "CANCELLED" ? "CANCELLED"
      : status === "SCHEDULED" ? "SCHEDULED"
      : freshness === DataFreshness.CACHE ? "CACHE"
      : freshness === DataFreshness.UNKNOWN || liveAge > 30 * 60_000 ? "STATUS_PENDING"
      : freshness === DataFreshness.STALE ? "DATA_DELAYED"
      : match?.statusDetail === "HT" ? "HALFTIME" : "LIVE";
    return {
      displayId: match ? `match-${match.id}` : `official-${official.id}`,
      businessDate,
      officialEntryIds: group.entries.map((entry) => entry.id),
      matchId: match?.id ?? null,
      fixtureId: fixture?.externalId ?? official.externalFixtureId ?? null,
      league: { id: match?.leagueId ?? match?.competitionId ?? null, nameZh: official.leagueName },
      homeTeam: { id: match?.homeTeamId ?? null, nameZh: official.homeTeamName, logo: match?.homeTeamLogo ?? match?.homeTeam.logoUrl ?? match?.homeTeam.logo ?? null },
      awayTeam: { id: match?.awayTeamId ?? null, nameZh: official.awayTeamName, logo: match?.awayTeamLogo ?? match?.awayTeam.logoUrl ?? match?.awayTeam.logo ?? null },
      kickoffTimeBeijing: this.time.toBeijing(official.kickoffTime),
      kickoffTimeUtc: official.kickoffTime.toISOString(),
      status,
      statusDetail: match?.statusDetail ?? null,
      statusDisplay,
      minute: statusDisplay === "LIVE" ? match?.minute ?? null : null,
      score: status === "LIVE" || status === "FINISHED" ? { home: match?.homeScore ?? 0, away: match?.awayScore ?? 0 } : null,
      markets: { jingcai: Boolean(jingcai), beidan: Boolean(beidan) },
      officialNumbers: { ...(jingcai ? { jingcai: jingcai.officialCode } : {}), ...(beidan ? { beidan: beidan.officialCode } : {}) },
      matched: Boolean(match),
      matchConfidence: Math.max(...group.entries.map((entry) => entry.matchConfidence ?? 0)) || null,
      lastLiveSyncAt: match?.lastLiveSyncAt?.toISOString() ?? null,
      dataFreshness: freshness,
      dataAvailability: { live: Boolean(match) && freshness === DataFreshness.LIVE, odds: Boolean(odds || handicap), ai: Boolean(analysis) },
      ai: analysis ? { score: analysis.score, recommendation: analysis.recommendation, confidence: decimal(analysis.confidence) ?? 0, risk: analysis.risk } : null,
      handicap: handicap ? { market: handicap.market, line: decimal(handicap.line) ?? 0, homeOdds: decimal(handicap.homeOdds) ?? 0, awayOdds: decimal(handicap.awayOdds) ?? 0, changeType: handicap.changeType } : null,
      odds: odds ? { type: odds.type, company: odds.company, home: decimal(odds.home) ?? 0, draw: decimal(odds.draw), away: decimal(odds.away) ?? 0, createdAt: odds.createdAt.toISOString() } : null,
    };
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

  private compareItems(a: OfficialMatchListItemDto, b: OfficialMatchListItemDto) {
    return a.kickoffTimeUtc.localeCompare(b.kickoffTimeUtc)
      || (a.officialNumbers.jingcai ?? a.officialNumbers.beidan ?? "").localeCompare(b.officialNumbers.jingcai ?? b.officialNumbers.beidan ?? "", "zh-CN");
  }

  private emptyStats(): OfficialMatchListStats {
    const market = { snapshotTotal: 0, scheduled: 0, live: 0, finished: 0, active: 0, currentOfficialFeedCount: null };
    return { jingcaiCount: 0, beidanCount: 0, unionCount: 0, overlapCount: 0, matchedCount: 0, unmatchedCount: 0, officialSnapshotCount: 0, scheduledCount: 0, liveCount: 0, finishedCount: 0, activeCount: 0, jingcai: market, beidan: { ...market }, unionSnapshotTotal: 0, unionActiveTotal: 0 };
  }
}
