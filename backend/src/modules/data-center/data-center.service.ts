import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { MatchTimeService } from "../match-time/match-time.service";
import { DataFreshness, MatchStatus } from "@prisma/client";

@Injectable()
export class DataCenterService {
  constructor(private readonly prisma: PrismaService, private readonly time: MatchTimeService) {}
  async status() {
    try {
      const [provider, lastMatchSync, lastLiveSync, lastOddsSync, todayMatchCount, databaseMatchCount, latestLog] = await Promise.all([
        this.prisma.dataProviderConfig.findFirst({ where: { enabled: true }, orderBy: { priority: "desc" }, select: { name: true, apiKey: true } }),
        this.prisma.syncLog.findFirst({ where: { syncType: "MATCH" }, orderBy: { createdAt: "desc" } }),
        this.prisma.syncLog.findFirst({ where: { syncType: "LIVE" }, orderBy: { createdAt: "desc" } }),
        this.prisma.syncLog.findFirst({ where: { syncType: "ODDS" }, orderBy: { createdAt: "desc" } }),
        this.prisma.match.count({ where: { ...this.time.matchTimeFilter(), status: { in: ["SCHEDULED", "LIVE"] } } }),
        this.prisma.match.count(),
        this.prisma.syncLog.findFirst({ orderBy: { createdAt: "desc" }, select: { apiRemaining: true, status: true } }),
      ]);
      const limited = latestLog?.status === "LIMIT_REACHED" || [lastMatchSync, lastLiveSync, lastOddsSync].some((log) => log?.status === "LIMIT_REACHED");
      const hasApiKey = Boolean(provider?.apiKey || process.env.API_FOOTBALL_KEY);
      return { success: true, apiStatus: !hasApiKey ? "NOT_CONFIGURED" : limited ? "LIMIT_REACHED" : "AVAILABLE", lastMatchSync, lastLiveSync, lastOddsSync, todayMatchCount, databaseMatchCount, apiRemaining: latestLog?.apiRemaining ?? null, dataUpdatedAt: [lastMatchSync, lastLiveSync, lastOddsSync].map((log) => log?.createdAt).filter(Boolean).sort().at(-1) ?? null };
    } catch { return { success: false, apiStatus: "UNKNOWN", lastMatchSync: null, lastLiveSync: null, lastOddsSync: null, todayMatchCount: 0, databaseMatchCount: 0, apiRemaining: null }; }
  }

  async liveStatus() {
    const businessDate = this.time.getRange().jingCaiDate;
    const entries = await this.prisma.officialMarketEntry.findMany({ where: { businessDate }, select: { id: true, matchId: true, matchStatus: true } });
    const matchIds = [...new Set(entries.map((entry) => entry.matchId).filter((id): id is number => id != null))];
    const matches = await this.prisma.match.findMany({
      where: { id: { in: matchIds } },
      select: { id: true, status: true, minute: true, lastLiveSyncAt: true, dataFreshness: true, dataSources: { where: { providerName: { not: "mock" } }, select: { externalId: true }, take: 1 } },
    });
    const byId = new Map(matches.map((match) => [match.id, match]));
    const terminalStatuses = new Set<MatchStatus>([MatchStatus.FINISHED, MatchStatus.CANCELLED, MatchStatus.POSTPONED]);
    const activeEntries = entries.filter((entry) => entry.matchId == null || !terminalStatuses.has(byId.get(entry.matchId)?.status ?? MatchStatus.SCHEDULED));
    const activeKeys = new Set(activeEntries.map((entry) => entry.matchId == null ? `official:${entry.id}` : `match:${entry.matchId}`));
    const activeMatchIds = new Set(activeEntries.map((entry) => entry.matchId).filter((id): id is number => id != null));
    const activeMatches = matches.filter((match) => activeMatchIds.has(match.id));
    const freshness = (match: typeof matches[number]) => {
      if (match.dataFreshness === DataFreshness.CACHE) return DataFreshness.CACHE;
      if (!match.lastLiveSyncAt) return DataFreshness.UNKNOWN;
      if (match.status === MatchStatus.LIVE && Date.now() - match.lastLiveSyncAt.getTime() > 2 * 60_000) return DataFreshness.STALE;
      return match.dataFreshness;
    };
    const [lastLiveSync, quotaLog] = await Promise.all([
      this.prisma.syncLog.findFirst({ where: { syncType: "LIVE" }, orderBy: { createdAt: "desc" }, select: { createdAt: true, status: true, message: true } }),
      this.prisma.syncLog.findFirst({ where: { syncType: "LIVE", apiRemaining: { not: null } }, orderBy: { createdAt: "desc" }, select: { apiRemaining: true } }),
    ]);
    return {
      businessDate,
      activeOfficialMatches: activeKeys.size,
      matchedActiveMatches: activeMatchIds.size,
      scheduledMatches: activeMatches.filter((match) => match.status === MatchStatus.SCHEDULED).length + activeEntries.filter((entry) => entry.matchId == null).length,
      liveMatches: activeMatches.filter((match) => match.status === MatchStatus.LIVE).length,
      staleMatches: activeMatches.filter((match) => freshness(match) === DataFreshness.STALE).length,
      cachedMatches: activeMatches.filter((match) => freshness(match) === DataFreshness.CACHE).length,
      lastLiveSync,
      apiRemaining: quotaLog?.apiRemaining ?? null,
      live: activeMatches.filter((match) => match.status === MatchStatus.LIVE).map((match) => ({ matchId: match.id, fixtureId: match.dataSources[0]?.externalId ?? null, status: match.status, minute: match.minute, lastLiveSyncAt: match.lastLiveSyncAt, freshness: freshness(match) })),
    };
  }
}
