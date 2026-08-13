import { Injectable, NotFoundException } from "@nestjs/common";
import { DataFreshness, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { TranslationService } from "../translation/translation.service";
import { MatchTimeService } from "../match-time/match-time.service";
import { TeamIntelligenceQueryService } from "../team-intelligence/team-intelligence-query.service";

const include = {
  homeTeam: true,
  awayTeam: true,
  odds: { orderBy: { createdAt: "asc" as const } },
  handicaps: { orderBy: { createdAt: "asc" as const } },
  analyses: { orderBy: { score: "desc" as const } },
  news: { orderBy: { importance: "desc" as const } },
  dataSources: true,
  officialMarketEntries: { orderBy: [{ businessDate: "desc" as const }, { marketType: "asc" as const }] },
} satisfies Prisma.MatchInclude;

type MatchWithData = Prisma.MatchGetPayload<{ include: typeof include }>;
const decimal = (value: Prisma.Decimal | null | undefined) => value == null ? null : Number(value);

@Injectable()
export class MatchService {
  constructor(private readonly prisma: PrismaService, private readonly translation: TranslationService, private readonly time: MatchTimeService, private readonly intelligence: TeamIntelligenceQueryService) {}

  async findToday(jingCaiDate?: string) {
    const matches = await this.prisma.match.findMany({
      where: { ...this.time.matchTimeFilter(jingCaiDate), status: { in: ["SCHEDULED", "LIVE"] }, dataSources: { some: { providerName: { not: "mock" } } }, OR: [{ jingcaiMatch: { isNot: null } }, { beidanMatch: { isNot: null } }] },
      include,
      orderBy: { matchTimeUTC: "asc" },
    });
    return Promise.all(matches.map((match) => this.toListItem(match)));
  }

  async findTodayResponse(jingCaiDate?: string) {
    try {
      const matches = await this.findToday(jingCaiDate);
      const updated = await this.prisma.syncLog.findFirst({ where: { status: "SUCCESS", syncType: { in: ["MATCH", "LIVE"] } }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
      const jingcaiCount = matches.filter((match) => match.isJczq).length;
      const beidanCount = matches.filter((match) => match.isBjd).length;
      const overlapCount = matches.filter((match) => match.isJczq && match.isBjd).length;
      const stats = { jingcaiCount, beidanCount, overlapCount, unionCount: jingcaiCount + beidanCount - overlapCount };
      return { success: true, message: matches.length ? undefined : "暂无官方竞彩或北单赛事", range: this.time.serialize(jingCaiDate), dataUpdatedAt: updated?.createdAt ?? null, stats, data: matches };
    } catch {
      return { success: false, message: "赛事服务暂时不可用，请稍后重试", range: this.time.serialize(), data: [] };
    }
  }

  async findHistory() {
    const matches = await this.prisma.match.findMany({ where: { status: "FINISHED", ...this.time.matchTimeFilter() }, include, orderBy: { matchTimeUTC: "desc" } });
    return Promise.all(matches.map((match) => this.toListItem(match)));
  }

  async findOfficial(type: "jingcai" | "beidan", date?: string) {
    try {
      const matches = await this.prisma.match.findMany({
        where: { ...this.time.matchTimeFilter(date), status: { in: ["SCHEDULED", "LIVE"] }, ...(type === "jingcai" ? { jingcaiMatch: { isNot: null } } : { beidanMatch: { isNot: null } }) },
        include,
        orderBy: { matchTimeUTC: "asc" },
      });
      const updated = await this.prisma.syncLog.findFirst({ where: { status: "SUCCESS", syncType: { in: ["MATCH", "LIVE"] } }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
      return { success: true, range: this.time.serialize(date), dataUpdatedAt: updated?.createdAt ?? null, data: await Promise.all(matches.map((match) => this.toListItem(match))) };
    } catch { return { success: false, message: "赛事数据暂时不可用", range: this.time.serialize(date), dataUpdatedAt: null, data: [] }; }
  }

  async getFilterStatus() {
    const latest = await this.prisma.syncLog.findFirst({ where: { type: "FILTER", status: "SUCCESS" }, orderBy: { createdAt: "desc" }, select: { message: true } });
    if (!latest) return { totalApiMatches: 0, filteredMatches: 0, removedMatches: 0, chineseMapped: 0 };
    try { return JSON.parse(latest.message) as { totalApiMatches: number; filteredMatches: number; removedMatches: number; chineseMapped: number }; }
    catch { return { totalApiMatches: 0, filteredMatches: 0, removedMatches: 0, chineseMapped: 0 }; }
  }

  async getTodayDebug() {
    try {
      const latest = await this.prisma.syncLog.findFirst({ where: { type: "FILTER" }, orderBy: { createdAt: "desc" }, select: { message: true } });
      let apiTotal = 0;
      try { apiTotal = Number(JSON.parse(latest?.message ?? "{}").totalApiMatches ?? 0); } catch { apiTotal = 0; }
      const timeWhere = this.time.matchTimeFilter();
      const [timeFiltered, jczqFiltered, bjdFiltered, finalDisplayed] = await Promise.all([
        this.prisma.match.count({ where: timeWhere }),
        this.prisma.match.count({ where: { ...timeWhere, jingcaiMatch: { isNot: null } } }),
        this.prisma.match.count({ where: { ...timeWhere, beidanMatch: { isNot: null } } }),
        this.prisma.match.count({ where: { ...timeWhere, status: { in: ["SCHEDULED", "LIVE"] } } }),
      ]);
      return { success: true, range: this.time.serialize(), apiTotal, timeFiltered, jczqFiltered, bjdFiltered, finalDisplayed };
    } catch { return { success: false, message: "调试数据暂时不可用", apiTotal: 0, timeFiltered: 0, jczqFiltered: 0, bjdFiltered: 0, finalDisplayed: 0 }; }
  }

  async findOne(id: number) {
    const match = await this.prisma.match.findUnique({ where: { id }, include });
    if (!match) throw new NotFoundException("比赛不存在");
    const base = await this.toListItem(match);
    const teamIntelligence = await this.intelligence.forMatch(id);
    return {
      ...base,
      oddsHistory: match.odds.map((item) => ({ id: item.id, type: item.type, company: item.company, home: decimal(item.home), draw: decimal(item.draw), away: decimal(item.away), createdAt: item.createdAt })),
      handicapHistory: match.handicaps.map((item) => ({ id: item.id, market: item.market, line: decimal(item.line), homeOdds: decimal(item.homeOdds), awayOdds: decimal(item.awayOdds), changeType: item.changeType, createdAt: item.createdAt })),
      aiAnalysis: match.analyses[0] ? { ...match.analyses[0], confidence: decimal(match.analyses[0].confidence) } : null,
      news: match.news,
      riskWarnings: match.news.filter((item) => item.importance >= 4).map((item) => ({ type: item.type, title: item.title, content: item.content, importance: item.importance })),
      teamIntelligence,
    };
  }

  private async toListItem(match: MatchWithData) {
    const analysis = match.analyses[0] ?? null;
    const handicap = match.handicaps.at(-1) ?? null;
    const odds = [...match.odds].reverse().find((item) => item.type === "EUROPEAN" || item.type === "THREE_WAY") ?? null;
    const jingcai = match.officialMarketEntries.find((entry) => entry.marketType === "JINGCAI");
    const beidan = match.officialMarketEntries.find((entry) => entry.marketType === "BEIDAN");
    const official = jingcai ?? beidan;
    const [league, homeName, awayName] = await Promise.all([
      official?.leagueName ? Promise.resolve(official.leagueName) : match.competitionNameZh && match.competitionNameZh !== match.league ? Promise.resolve(match.competitionNameZh) : this.translation.translateLeague(match.league),
      official?.homeTeamName ? Promise.resolve(official.homeTeamName) : match.homeTeamNameZh && match.homeTeamNameZh !== match.homeTeam.name ? Promise.resolve(match.homeTeamNameZh) : this.translation.translateTeam(match.homeTeam.name, `db:${match.homeTeam.id}`, match.homeTeamLogo ?? match.homeTeam.logoUrl ?? undefined, match.homeTeam.country),
      official?.awayTeamName ? Promise.resolve(official.awayTeamName) : match.awayTeamNameZh && match.awayTeamNameZh !== match.awayTeam.name ? Promise.resolve(match.awayTeamNameZh) : this.translation.translateTeam(match.awayTeam.name, `db:${match.awayTeam.id}`, match.awayTeamLogo ?? match.awayTeam.logoUrl ?? undefined, match.awayTeam.country),
    ]);
    const kickoff = official?.kickoffTime ?? match.matchTimeUTC;
    const fixture = match.dataSources.find((source) => source.providerName.toLowerCase().includes("api-football")) ?? null;
    const officialMarkets = [jingcai ? "JINGCAI" : null, beidan ? "BEIDAN" : null].filter((value): value is "JINGCAI" | "BEIDAN" => value != null);
    const officialCodes = { ...(jingcai ? { JINGCAI: jingcai.officialCode } : {}), ...(beidan ? { BEIDAN: beidan.officialCode } : {}) };
    const isRealData = match.dataSources.some((source) => source.providerName.toLowerCase() !== "mock");
    const freshness = match.dataFreshness === DataFreshness.CACHE ? DataFreshness.CACHE
      : !match.lastLiveSyncAt ? DataFreshness.UNKNOWN
      : match.status === "LIVE" && Date.now() - match.lastLiveSyncAt.getTime() > 2 * 60_000 ? DataFreshness.STALE
      : match.dataFreshness;
    const liveAge = match.lastLiveSyncAt ? Date.now() - match.lastLiveSyncAt.getTime() : Number.POSITIVE_INFINITY;
    const staleAfterKickoff = match.status === "SCHEDULED" && Date.now() > kickoff.getTime() + 5 * 60_000;
    const liveStatusLabel = staleAfterKickoff ? "状态更新中" : match.status !== "LIVE" ? this.statusLabel(match.statusDetail, match.status)
      : freshness === DataFreshness.CACHE ? "缓存数据"
      : freshness === DataFreshness.UNKNOWN || liveAge > 30 * 60_000 ? "状态待更新"
      : freshness === DataFreshness.STALE ? "数据延迟"
      : match.statusDetail === "HT" ? "半场" : "进行中";
    return {
      id: match.id, matchId: match.id, fixtureId: fixture?.externalId ?? null,
      league, leagueName: match.league, leagueNameZh: league, leagueLogo: null, apiLeague: match.league, leagueId: match.leagueId, competitionId: match.competitionId ?? match.leagueId, competitionCategory: match.competitionCategory ?? league, competitionNameZh: league,
      homeTeam: { ...match.homeTeam, apiName: match.homeTeam.name, name: homeName, nameZh: homeName, logoUrl: match.homeTeamLogo ?? match.homeTeam.logoUrl ?? match.homeTeam.logo },
      awayTeam: { ...match.awayTeam, apiName: match.awayTeam.name, name: awayName, nameZh: awayName, logoUrl: match.awayTeamLogo ?? match.awayTeam.logoUrl ?? match.awayTeam.logo },
      homeTeamId: match.homeTeamId, homeTeamName: match.homeTeam.name, homeTeamNameZh: homeName, homeTeamLogo: match.homeTeamLogo ?? match.homeTeam.logoUrl ?? match.homeTeam.logo,
      awayTeamId: match.awayTeamId, awayTeamName: match.awayTeam.name, awayTeamNameZh: awayName, awayTeamLogo: match.awayTeamLogo ?? match.awayTeam.logoUrl ?? match.awayTeam.logo,
      kickoff: kickoff.toISOString(), kickoffTimeBeijing: this.time.toBeijing(kickoff), matchTimeUTC: kickoff.toISOString(), matchTimeBeijing: this.time.toBeijing(kickoff), apiMatchTimeUTC: match.matchTimeUTC.toISOString(), status: match.status, statusDetail: match.statusDetail, statusDisplay: liveStatusLabel, statusLabel: liveStatusLabel, homeScore: match.homeScore, awayScore: match.awayScore, minute: match.status === "LIVE" && freshness === DataFreshness.LIVE ? match.minute : null, lastLiveSyncAt: match.lastLiveSyncAt?.toISOString() ?? null, dataFreshness: freshness,
      officialMarkets, officialCodes,
      officialDisplay: {
        ...(jingcai ? { JINGCAI: { code: jingcai.officialCode, leagueName: jingcai.leagueName, homeTeamName: jingcai.homeTeamName, awayTeamName: jingcai.awayTeamName } } : {}),
        ...(beidan ? { BEIDAN: { code: beidan.officialCode, leagueName: beidan.leagueName, homeTeamName: beidan.homeTeamName, awayTeamName: beidan.awayTeamName } } : {}),
      },
      isJczq: Boolean(jingcai), isBjd: Boolean(beidan), isJingcai: Boolean(jingcai), isBeidan: Boolean(beidan), jczqType: null, jingcaiCode: jingcai?.officialCode ?? null, beidanCode: beidan?.officialCode ?? null, isRealData,
      aiScore: isRealData ? analysis?.score ?? 0 : 0,
      recommendation: isRealData ? analysis?.recommendation ?? "暂无推荐" : "等待真实数据",
      confidence: isRealData ? decimal(analysis?.confidence) : null,
      risk: isRealData ? analysis?.risk ?? "UNKNOWN" : "UNKNOWN",
      handicap: handicap ? { market: handicap.market, line: decimal(handicap.line), homeOdds: decimal(handicap.homeOdds), awayOdds: decimal(handicap.awayOdds), changeType: handicap.changeType } : null,
      odds: odds ? { type: odds.type, company: odds.company, home: decimal(odds.home), draw: decimal(odds.draw), away: decimal(odds.away), createdAt: odds.createdAt } : null,
    };
  }

  private async teamIntelligence(match: MatchWithData) {
    const historySelect = { id: true, matchTimeUTC: true, homeTeamId: true, awayTeamId: true, homeScore: true, awayScore: true, leagueNameZh: true, league: true } as const;
    const [homeRecent, awayRecent, h2h] = await Promise.all([
      this.prisma.match.findMany({ where: { id: { not: match.id }, status: "FINISHED", matchTimeUTC: { lt: match.matchTimeUTC }, OR: [{ homeTeamId: match.homeTeamId }, { awayTeamId: match.homeTeamId }] }, select: historySelect, orderBy: { matchTimeUTC: "desc" }, take: 5 }),
      this.prisma.match.findMany({ where: { id: { not: match.id }, status: "FINISHED", matchTimeUTC: { lt: match.matchTimeUTC }, OR: [{ homeTeamId: match.awayTeamId }, { awayTeamId: match.awayTeamId }] }, select: historySelect, orderBy: { matchTimeUTC: "desc" }, take: 5 }),
      this.prisma.match.findMany({ where: { id: { not: match.id }, status: "FINISHED", matchTimeUTC: { lt: match.matchTimeUTC }, OR: [{ homeTeamId: match.homeTeamId, awayTeamId: match.awayTeamId }, { homeTeamId: match.awayTeamId, awayTeamId: match.homeTeamId }] }, select: historySelect, orderBy: { matchTimeUTC: "desc" }, take: 5 }),
    ]);
    const form = (rows: typeof homeRecent, teamId: number) => rows.map((row) => {
      const home = row.homeTeamId === teamId;
      const goalsFor = home ? row.homeScore : row.awayScore;
      const goalsAgainst = home ? row.awayScore : row.homeScore;
      return { matchId: row.id, kickoff: row.matchTimeUTC.toISOString(), result: goalsFor > goalsAgainst ? "W" : goalsFor < goalsAgainst ? "L" : "D", goalsFor, goalsAgainst };
    });
    const injuries = match.news.filter((item) => item.type === "INJURY");
    const lineups = match.news.filter((item) => item.type === "LINEUP");
    const news = match.news.filter((item) => item.type === "NEWS");
    return {
      standings: { available: match.homeTeam.ranking != null || match.awayTeam.ranking != null, dataQuality: "PARTIAL", home: { ranking: match.homeTeam.ranking }, away: { ranking: match.awayTeam.ranking } },
      recent: { available: homeRecent.length > 0 || awayRecent.length > 0, home: form(homeRecent, match.homeTeamId), away: form(awayRecent, match.awayTeamId) },
      h2h: { available: h2h.length > 0, matches: h2h.map((row) => ({ matchId: row.id, kickoff: row.matchTimeUTC.toISOString(), homeTeamId: row.homeTeamId, awayTeamId: row.awayTeamId, homeScore: row.homeScore, awayScore: row.awayScore })) },
      injuries: { available: injuries.length > 0, items: injuries },
      suspensions: { available: false, items: [] },
      lineups: { available: lineups.length > 0, items: lineups },
      expectedLineups: { available: false, items: [] },
      news: { available: news.length > 0, items: news },
    };
  }

  private statusLabel(detail: string | null, status: string) { return ({ NS: "未开始", "1H": "上半场", HT: "中场", "2H": "下半场", FT: "完场", ET: "加时", PEN: "点球", LIVE: "进行中" } as Record<string, string>)[detail ?? ""] ?? (status === "FINISHED" ? "完场" : status === "LIVE" ? "进行中" : "未开始"); }
}
