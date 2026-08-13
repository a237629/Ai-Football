import { Injectable } from "@nestjs/common";
import { OddsV2Phase, OddsV2SourceType, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { MatchTimeService } from "../match-time/match-time.service";

export type OddsMonitorMarket = "MATCH_WINNER" | "ASIAN_HANDICAP" | "OVER_UNDER";
export type OddsMonitorFreshness = "CURRENT" | "STALE" | "UNKNOWN";
export type OddsMonitorQuery = {
  businessDate?: string; league?: string; bookmaker?: string; freshness?: string; search?: string;
  matchId?: string; marketIdentity?: string; sort?: string; page?: string; pageSize?: string;
};

const latestInclude = {
  snapshot: { include: {
    bookmaker: true,
    selections: { orderBy: { selectionKey: "asc" as const } },
    officialMarketEntry: true,
    match: { include: {
      homeTeam: true, awayTeam: true,
      officialMarketEntries: { select: { marketType: true, officialCode: true, businessDate: true, leagueName: true, homeTeamName: true, awayTeamName: true, kickoffTime: true } },
    } },
  } },
} satisfies Prisma.OddsLatestV2Include;
type LatestRow = Prisma.OddsLatestV2GetPayload<{ include: typeof latestInclude }>;
type MonitorItem = ReturnType<OddsMonitorQueryService["toItem"]>;

const bookmakerDisplay: Record<string, { displayName: string; englishName: string }> = {
  BET365: { displayName: "Bet365", englishName: "Bet365" },
  PINNACLE: { displayName: "Pinnacle", englishName: "Pinnacle" },
  SBO: { displayName: "SBO", englishName: "SBO" },
  BETFAIR: { displayName: "必发", englishName: "Betfair" },
};
const preferred = ["BET365", "PINNACLE", "SBO", "BETFAIR"];

@Injectable()
export class OddsMonitorQueryService {
  constructor(private readonly prisma: PrismaService, private readonly time: MatchTimeService) {}

  async list(marketKey: OddsMonitorMarket, query: OddsMonitorQuery) {
    const range = this.time.getRange(query.businessDate);
    const rows = await this.prisma.oddsLatestV2.findMany({
      where: { snapshot: { sourceType: OddsV2SourceType.BOOKMAKER, phase: OddsV2Phase.PRE_MATCH, marketKey, match: { matchTimeUTC: { gte: range.startUTC, lt: range.endUTC } } } },
      include: latestInclude,
      orderBy: [{ snapshot: { match: { matchTimeUTC: "asc" } } }, { snapshot: { bookmaker: { normalizedName: "asc" } } }, { snapshot: { lineKey: "asc" } }],
    });
    const mapped = rows.map((row) => this.toItem(row)).filter((item) => this.matchesRow(item, query));
    const firstByIdentity = await this.firstSnapshots(mapped.map((item) => item.identityHash));
    const enriched = mapped.map((item) => {
      const first = firstByIdentity.get(item.identityHash);
      return { ...item, firstCapturedAt: first?.capturedAt ?? item.capturedAt, firstSelections: first?.selections ?? item.selections, change: this.change(first?.selections ?? item.selections, item.selections) };
    });
    const groups = this.group(enriched, marketKey).filter((group) => this.matchesGroup(group, query));
    this.sort(groups, query.sort);
    const page = this.positiveInt(query.page, 1, 10_000);
    const pageSize = this.positiveInt(query.pageSize, 20, 100);
    const data = groups.slice((page - 1) * pageSize, page * pageSize);
    return {
      status: groups.length ? "READY" : "NO_ODDS_DATA", externalApiRequests: 0, businessDate: range.jingCaiDate, marketKey,
      page, pageSize, total: groups.length, totalPages: Math.max(1, Math.ceil(groups.length / pageSize)),
      stats: { current: enriched.filter((item) => item.freshness === "CURRENT").length, stale: enriched.filter((item) => item.freshness === "STALE").length, unknown: enriched.filter((item) => item.freshness === "UNKNOWN").length },
      filters: { leagues: [...new Set(rows.map((row) => this.toItem(row).league.nameZh))].sort((a, b) => a.localeCompare(b, "zh-CN")), bookmakers: [...new Set(rows.map((row) => row.snapshot.bookmaker?.name).filter((name): name is string => Boolean(name)))].sort() },
      data,
    };
  }

  async dashboard(query: OddsMonitorQuery) {
    const [european, asian, totals] = await Promise.all([
      this.list("MATCH_WINNER", { ...query, page: "1", pageSize: "100", sort: "movement" }),
      this.list("ASIAN_HANDICAP", { ...query, page: "1", pageSize: "100", sort: "movement" }),
      this.list("OVER_UNDER", { ...query, page: "1", pageSize: "100", sort: "movement" }),
    ]);
    const movements = [
      ...european.data.map((group) => ({ marketKey: "MATCH_WINNER", ...group })),
      ...asian.data.map((group) => ({ marketKey: "ASIAN_HANDICAP", ...group })),
      ...totals.data.map((group) => ({ marketKey: "OVER_UNDER", ...group })),
    ].sort((a, b) => b.movementScore - a.movementScore || (a.match.kickoffTimeUtc ?? "").localeCompare(b.match.kickoffTimeUtc ?? "")).slice(0, 12);
    return { status: movements.length ? "READY" : "NO_ODDS_DATA", externalApiRequests: 0, businessDate: european.businessDate, counts: { european: european.total, asian: asian.total, totals: totals.total }, movements };
  }

  async match(matchId: number, businessDate?: string) {
    const input = { businessDate, matchId: String(matchId), page: "1", pageSize: "100" };
    const [european, asian, totals] = await Promise.all([this.list("MATCH_WINNER", input), this.list("ASIAN_HANDICAP", input), this.list("OVER_UNDER", input)]);
    return { status: european.total + asian.total + totals.total ? "READY" : "NO_ODDS_DATA", externalApiRequests: 0, matchId, markets: { european: european.data[0] ?? null, asian: asian.data[0] ?? null, totals: totals.data[0] ?? null } };
  }

  private toItem(row: LatestRow) {
    const snapshot = row.snapshot;
    const match = snapshot.match;
    const allEntries = match?.officialMarketEntries ?? [];
    const businessDate = snapshot.officialMarketEntry?.businessDate ?? allEntries[0]?.businessDate ?? "";
    const entries = allEntries.filter((entry) => !businessDate || entry.businessDate === businessDate);
    const official = snapshot.officialMarketEntry ?? entries.find((entry) => entry.marketType === "JINGCAI") ?? entries.find((entry) => entry.marketType === "BEIDAN");
    const sourceUpdatedAt = row.sourceUpdatedAt ?? snapshot.sourceUpdatedAt;
    const freshness: OddsMonitorFreshness = !sourceUpdatedAt ? "UNKNOWN" : Date.now() - sourceUpdatedAt.getTime() > snapshot.freshnessThresholdSecs * 1000 ? "STALE" : "CURRENT";
    const selections = snapshot.selections.map((selection) => ({ selectionKey: selection.selectionKey, selectionLabel: selection.selectionLabel, odds: selection.odds == null ? null : Number(selection.odds), handicap: selection.handicap, main: selection.main, suspended: selection.suspended }));
    const normalizedName = snapshot.bookmaker?.normalizedName ?? "UNKNOWN";
    const display = bookmakerDisplay[normalizedName] ?? { displayName: snapshot.bookmaker?.name ?? "未知公司", englishName: snapshot.bookmaker?.name ?? "Unknown" };
    return {
      identityHash: snapshot.identityHash, snapshotId: snapshot.id.toString(), matchId: match?.id ?? snapshot.matchId, businessDate,
      league: { id: match?.leagueId ?? match?.competitionId ?? null, nameZh: official?.leagueName ?? match?.leagueNameZh ?? match?.competitionNameZh ?? match?.league ?? "未知联赛", logo: null as string | null },
      homeTeam: { id: match?.homeTeamId ?? null, nameZh: official?.homeTeamName ?? match?.homeTeamNameZh ?? match?.homeTeam.name ?? "主队", logo: match?.homeTeamLogo ?? match?.homeTeam.logoUrl ?? match?.homeTeam.logo ?? null },
      awayTeam: { id: match?.awayTeamId ?? null, nameZh: official?.awayTeamName ?? match?.awayTeamNameZh ?? match?.awayTeam.name ?? "客队", logo: match?.awayTeamLogo ?? match?.awayTeam.logoUrl ?? match?.awayTeam.logo ?? null },
      kickoffTimeUtc: official?.kickoffTime.toISOString() ?? match?.matchTimeUTC.toISOString() ?? null,
      kickoffTimeBeijing: official ? this.time.toBeijing(official.kickoffTime) : match ? this.time.toBeijing(match.matchTimeUTC) : null,
      matchStatus: match?.status ?? "SCHEDULED", markets: { jingcai: entries.some((entry) => entry.marketType === "JINGCAI"), beidan: entries.some((entry) => entry.marketType === "BEIDAN") },
      officialNumbers: { jingcai: entries.find((entry) => entry.marketType === "JINGCAI")?.officialCode, beidan: entries.find((entry) => entry.marketType === "BEIDAN")?.officialCode },
      provider: snapshot.provider,
      bookmaker: snapshot.bookmaker ? { id: snapshot.bookmaker.id.toString(), name: snapshot.bookmaker.name, normalizedName, ...display } : { id: "unknown", name: "未知公司", normalizedName, ...display },
      marketKey: snapshot.marketKey, lineKey: snapshot.lineKey, lineValue: snapshot.lineValue == null ? null : Number(snapshot.lineValue), lineRaw: snapshot.lineRaw,
      lineIdentity: snapshot.selections.some((selection) => selection.main === true) ? "PROVIDER_MAIN" as const : "PRIMARY_LINE_CANDIDATE" as const,
      capturedAt: snapshot.capturedAt.toISOString(), lastSeenAt: row.lastSeenAt.toISOString(), sourceUpdatedAt: sourceUpdatedAt?.toISOString() ?? null, freshness, selections,
    };
  }

  private group(items: Array<MonitorItem & { firstCapturedAt: string; firstSelections: MonitorItem["selections"]; change: Record<string, number | null> }>, marketKey: OddsMonitorMarket) {
    const groups = new Map<string, typeof items>();
    for (const item of items) { const key = item.matchId == null ? `identity:${item.identityHash}` : `match:${item.matchId}`; groups.set(key, [...(groups.get(key) ?? []), item]); }
    return [...groups.values()].map((rows) => {
      const head = rows[0];
      const bookmakers = [...new Map(rows.map((row) => [row.bookmaker.normalizedName, row.bookmaker])).values()].map((bookmaker) => ({
        bookmaker,
        freshness: rows.filter((row) => row.bookmaker.normalizedName === bookmaker.normalizedName).some((row) => row.freshness === "STALE") ? "STALE" : rows.filter((row) => row.bookmaker.normalizedName === bookmaker.normalizedName).some((row) => row.freshness === "UNKNOWN") ? "UNKNOWN" : "CURRENT",
        lines: rows.filter((row) => row.bookmaker.normalizedName === bookmaker.normalizedName).sort((a, b) => (Number(b.lineIdentity === "PROVIDER_MAIN") - Number(a.lineIdentity === "PROVIDER_MAIN")) || (a.lineValue ?? 0) - (b.lineValue ?? 0)),
      })).sort((a, b) => { const ai = preferred.indexOf(a.bookmaker.normalizedName); const bi = preferred.indexOf(b.bookmaker.normalizedName); return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi) || a.bookmaker.name.localeCompare(b.bookmaker.name); });
      const deltas = rows.flatMap((row) => Object.values(row.change)).filter((value): value is number => value != null);
      const movementScore = Number(deltas.reduce((sum, value) => sum + Math.abs(value), 0).toFixed(3));
      const key = marketKey === "MATCH_WINNER" ? "HOME" : marketKey === "ASIAN_HANDICAP" ? "HOME" : "OVER";
      const directional = rows.map((row) => row.change[key]).filter((value): value is number => value != null);
      const down = directional.filter((value) => value < 0).length; const up = directional.filter((value) => value > 0).length; const flat = directional.filter((value) => value === 0).length;
      const label = marketKey === "MATCH_WINNER" ? "主胜赔率" : marketKey === "ASIAN_HANDICAP" ? "主队赔率" : "大球赔率";
      return {
        match: { matchId: head.matchId, businessDate: head.businessDate, league: head.league, homeTeam: head.homeTeam, awayTeam: head.awayTeam, kickoffTimeUtc: head.kickoffTimeUtc, kickoffTimeBeijing: head.kickoffTimeBeijing, status: head.matchStatus },
        officialMarkets: [head.markets.jingcai ? "JINGCAI" : null, head.markets.beidan ? "BEIDAN" : null].filter((value): value is string => value != null), officialNumbers: head.officialNumbers,
        bookmakers, movementScore, latestAt: rows.map((row) => row.lastSeenAt).sort().at(-1) ?? null,
        summary: directional.length ? `${label}：${directional.length} 家公司中 ${down} 家下调、${up} 家上调${flat ? `、${flat} 家持平` : ""}` : `${label}：当前仅有首次采集，历史数据不足`,
      };
    });
  }

  private matchesRow(item: MonitorItem, query: OddsMonitorQuery) {
    const bookmaker = query.bookmaker?.trim(); const freshness = query.freshness?.trim().toUpperCase();
    return (!bookmaker || item.bookmaker.name === bookmaker || item.bookmaker.normalizedName === bookmaker.toUpperCase()) && (!freshness || item.freshness === freshness);
  }
  private matchesGroup(group: ReturnType<OddsMonitorQueryService["group"]>[number], query: OddsMonitorQuery) {
    const league = query.league?.trim(); const search = query.search?.trim().toLowerCase(); const matchId = query.matchId ? Number(query.matchId) : null; const identity = query.marketIdentity?.trim().toUpperCase();
    return (!league || group.match.league.nameZh === league) && (!matchId || group.match.matchId === matchId) && (!identity || group.officialMarkets.includes(identity)) && (!search || [group.match.league.nameZh, group.match.homeTeam.nameZh, group.match.awayTeam.nameZh].some((value) => value.toLowerCase().includes(search)));
  }
  private sort(groups: Array<ReturnType<OddsMonitorQueryService["group"]>[number]>, sort?: string) {
    if (sort === "movement") groups.sort((a, b) => b.movementScore - a.movementScore || (a.match.kickoffTimeUtc ?? "").localeCompare(b.match.kickoffTimeUtc ?? ""));
    else if (sort === "updated") groups.sort((a, b) => (b.latestAt ?? "").localeCompare(a.latestAt ?? ""));
    else groups.sort((a, b) => (a.match.kickoffTimeUtc ?? "").localeCompare(b.match.kickoffTimeUtc ?? ""));
  }
  private async firstSnapshots(identityHashes: string[]) {
    if (!identityHashes.length) return new Map<string, { capturedAt: string; selections: MonitorItem["selections"] }>();
    const rows = await this.prisma.oddsSnapshotV2.findMany({ where: { identityHash: { in: identityHashes } }, distinct: ["identityHash"], orderBy: [{ identityHash: "asc" }, { capturedAt: "asc" }], include: { selections: { orderBy: { selectionKey: "asc" } } } });
    return new Map(rows.map((row) => [row.identityHash, { capturedAt: row.capturedAt.toISOString(), selections: row.selections.map((selection) => ({ selectionKey: selection.selectionKey, selectionLabel: selection.selectionLabel, odds: selection.odds == null ? null : Number(selection.odds), handicap: selection.handicap, main: selection.main, suspended: selection.suspended })) }]));
  }
  private change(first: Array<{ selectionKey: string; odds: number | null }>, latest: Array<{ selectionKey: string; odds: number | null }>) { const firstMap = new Map(first.map((selection) => [selection.selectionKey, selection.odds])); return Object.fromEntries(latest.map((selection) => { const initial = firstMap.get(selection.selectionKey); return [selection.selectionKey, initial == null || selection.odds == null ? null : Number((selection.odds - initial).toFixed(3))]; })); }
  private positiveInt(value: string | undefined, fallback: number, max: number) { const parsed = Number(value); return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, max) : fallback; }
}
