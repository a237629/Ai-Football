import { Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { MatchNewsType, MatchStatus } from "@prisma/client";
import { PrismaService } from "../../../prisma/prisma.service";
import { ProviderFactory, type ActiveProvider } from "../../data-source/provider.factory";
import { TranslationService } from "../../translation/translation.service";
import { MatchTimeService } from "../../match-time/match-time.service";
import { OfficialMatchIntegrityService } from "../../official-match/official-match-integrity.service";
import { externalSchedulersDisabled } from "../../../common/scheduler/scheduler-flags";

@Injectable()
export class SyncMatchService {
  private readonly logger = new Logger(SyncMatchService.name);
  constructor(private readonly factory: ProviderFactory, private readonly prisma: PrismaService, private readonly translation: TranslationService, private readonly time: MatchTimeService, private readonly integrity: OfficialMatchIntegrityService) {}
  @Cron("0 0 10,18,23 * * *", { timeZone: "Asia/Shanghai" })
  syncScheduled() {
    if (externalSchedulersDisabled()) return { status: "SKIPPED", reason: "EXTERNAL_SCHEDULERS_DISABLED", externalRequests: 0 };
    return this.syncMatches();
  }

  async syncMatches(date?: string, options: { forceApiFootball?: boolean; exactDate?: boolean; requestedDates?: string[] } = {}) {
    const startedAt = Date.now();
    let active: ActiveProvider | null = null;
    try {
      active = options.forceApiFootball ? await this.factory.getApiFootballProvider() : await this.factory.getProvider();
      const limited = options.forceApiFootball ? null : await this.quotaReachedToday(active, "MATCH");
      if (limited) return this.limitResult(active, "MATCH", limited.createdAt);
      return await this.run(active, startedAt, date, options.exactDate ?? false, options.requestedDates);
    } catch (error) {
      this.logger.error(`[SYNC] Provider: ${active?.config.name ?? "unavailable"} | 比赛同步失败: ${this.message(error)}`);
      const quotaLimited = this.isLimitError(error);
      if (!options.forceApiFootball && !quotaLimited && active && active.config.providerType !== "MOCK" && this.factory.isMockEnabled()) {
        active = await this.factory.getMockProvider();
        this.logger.warn("[SYNC] 自动降级 Mock Provider");
        try { return await this.run(active, startedAt, date, options.exactDate ?? false, options.requestedDates); } catch (fallbackError) { error = fallbackError; }
      }
      if (active) await this.failed(active, "MATCH", error, startedAt);
      else await this.prisma.syncLog.create({ data: { provider: "unavailable", type: "MATCH", syncType: "MATCH", status: "FAILED", requestCount: 1, failedCount: 1, message: this.message(error), syncDuration: Date.now() - startedAt } }).catch(() => undefined);
      return { status: "failed", resultStatus: quotaLimited ? "LIMIT_REACHED" : "FAILED", provider: active?.config.name ?? "unavailable", matchCount: 0, dataUpdatedAt: await this.lastUpdatedAt("MATCH"), statusWarning: quotaLimited ? "API额度已耗尽，继续使用数据库缓存" : undefined };
    }
  }

  private async run(active: ActiveProvider, startedAt: number, date?: string, exactDate = false, requestedDateFilter?: string[]) {
    const { provider, adapter, config } = active;
    // Match is canonical history and may be referenced by an immutable official
    // market snapshot. Status lag must never cause physical deletion here.
    const range = this.time.getRange(date);
    const businessDate = date ?? range.jingCaiDate;
    const window = this.time.getChinaLotteryBusinessWindow(businessDate);
    const allowedDates = new Set(window.requestedDates);
    const requestedDates = requestedDateFilter?.length
      ? [...new Set(requestedDateFilter)].filter((value): value is string => allowedDates.has(value as typeof window.requestedDates[number]))
      : [...window.requestedDates];
    if (!requestedDates.length) throw new Error("Bootstrap requestedDates do not intersect the business window");
    const fetchedByDate = new Map<string, unknown[]>();
    const requestErrors: Array<{ date: string; message: string; limitReached: boolean }> = [];
    for (const requestedDate of requestedDates) {
      try {
        fetchedByDate.set(requestedDate, await provider.getTodayMatches(requestedDate));
      } catch (error) {
        const limitReached = this.isLimitError(error);
        requestErrors.push({ date: requestedDate, message: this.message(error), limitReached });
        if (limitReached) break;
      }
    }
    const requestedDatesCompleted = requestedDates.filter((requestedDate) => fetchedByDate.has(requestedDate));
    const requestedDatesMissing = requestedDates.filter((requestedDate) => !fetchedByDate.has(requestedDate));
    const currentDayMatches = fetchedByDate.get(requestedDates[0]) ?? [];
    const nextDayMatches = fetchedByDate.get(requestedDates[1]) ?? [];
    const rawMatches = [...currentDayMatches, ...nextDayMatches];
    const mergedMatches = [...new Map(rawMatches.map((raw) => { const item = adapter.normalizeMatch(raw); return [item.id, item] as const; })).values()];
    const apiMatches = mergedMatches.filter((item) => item.startTime >= window.startUtc && item.startTime < window.endUtc);
    const matches = apiMatches;
    let chineseMapped = 0, createdCount = 0, updatedCount = 0;
    for (const item of matches) {
      const [leagueNameZh, homeTeamNameZh, awayTeamNameZh] = await Promise.all([this.translation.translateLeague(item.league, item.leagueId), this.translation.translateTeam(item.homeTeam.name, item.homeTeam.id, item.homeTeam.logo, item.country), this.translation.translateTeam(item.awayTeam.name, item.awayTeam.id, item.awayTeam.logo, item.country)]);
      chineseMapped += Number(leagueNameZh !== item.league) + Number(homeTeamNameZh !== item.homeTeam.name) + Number(awayTeamNameZh !== item.awayTeam.name);
      const home = await this.prisma.team.upsert({ where: { name: item.homeTeam.name }, update: { country: item.homeTeam.country, ranking: item.homeTeam.ranking, logo: item.homeTeam.logo, logoUrl: item.homeTeam.logo }, create: { name: item.homeTeam.name, country: item.homeTeam.country, ranking: item.homeTeam.ranking, logo: item.homeTeam.logo, logoUrl: item.homeTeam.logo } });
      const away = await this.prisma.team.upsert({ where: { name: item.awayTeam.name }, update: { country: item.awayTeam.country, ranking: item.awayTeam.ranking, logo: item.awayTeam.logo, logoUrl: item.awayTeam.logo }, create: { name: item.awayTeam.name, country: item.awayTeam.country, ranking: item.awayTeam.ranking, logo: item.awayTeam.logo, logoUrl: item.awayTeam.logo } });
      const source = await this.prisma.dataSource.findUnique({ where: { providerName_externalId: { providerName: config.name, externalId: item.id } }, include: { match: true } });
      const existing = source?.match ?? await this.prisma.match.findFirst({ where: { homeTeamId: home.id, awayTeamId: away.id, matchTimeUTC: item.startTime } });
      const metadata = { league: item.league, leagueId: item.leagueId, competitionId: item.leagueId, competitionCategory: leagueNameZh, competitionNameZh: leagueNameZh, leagueNameZh, homeTeamNameZh, awayTeamNameZh, homeTeamLogo: item.homeTeam.logo, awayTeamLogo: item.awayTeam.logo, status: item.status as MatchStatus, statusDetail: item.statusDetail, minute: item.minute, homeScore: item.homeScore, awayScore: item.awayScore, homeTeamId: home.id, awayTeamId: away.id, matchTimeUTC: item.startTime };
      const saved = existing ? await this.prisma.match.update({ where: { id: existing.id }, data: metadata }) : await this.prisma.match.create({ data: metadata });
      if (existing) updatedCount++; else createdCount++;
      await this.prisma.dataSource.upsert({ where: { providerName_externalId: { providerName: config.name, externalId: item.id } }, update: { matchId: saved.id }, create: { matchId: saved.id, providerName: config.name, externalId: item.id } });
      if (!exactDate) {
        const news = (await provider.getNews(item.id)).map((raw) => adapter.normalizeNews(raw));
        for (const entry of news) if (!await this.prisma.matchNews.findFirst({ where: { matchId: saved.id, title: entry.title } })) await this.prisma.matchNews.create({ data: { matchId: saved.id, type: entry.type as MatchNewsType, title: entry.title, content: entry.content, importance: entry.importance } });
      }
    }
    const databaseWindowCount = await this.prisma.match.count({ where: { matchTimeUTC: { gte: window.startUtc, lt: window.endUtc }, dataSources: { some: { providerName: config.name } } } });
    const limitReached = requestErrors.some((entry) => entry.limitReached);
    const resultStatus = limitReached ? "LIMIT_REACHED" : requestErrors.length > 0 ? (matches.length > 0 ? "PARTIAL" : "FAILED") : matches.length > 0 ? "SUCCESS" : "FAILED";
    const logStatus = resultStatus === "LIMIT_REACHED" ? "LIMIT_REACHED" : resultStatus === "SUCCESS" ? "SUCCESS" : "FAILED";
    const requestCount = requestedDatesCompleted.length + requestErrors.length;
    const completeness = {
      resultStatus,
      businessDate,
      requestedDates,
      requestedDatesCompleted,
      requestedDatesMissing,
      startBeijing: window.startBeijing,
      endBeijing: window.endBeijing,
      startUtc: window.startUtc.toISOString(),
      endUtc: window.endUtc.toISOString(),
      currentDayApiCount: currentDayMatches.length,
      nextDayApiCount: nextDayMatches.length,
      mergedUniqueCount: mergedMatches.length,
      businessWindowCount: apiMatches.length,
      createdCount,
      updatedCount,
      persistedWindowCount: databaseWindowCount,
      chineseMapped,
      requestErrors,
    };
    await this.prisma.syncLog.create({ data: { provider: config.name, providerId: config.id, type: "FILTER", syncType: "MATCH", status: logStatus, requestCount, successCount: matches.length, failedCount: requestErrors.length, apiRemaining: limitReached ? 0 : null, message: JSON.stringify(completeness), syncDuration: Date.now() - startedAt, recordCount: matches.length } });
    const duration = Date.now() - startedAt; const message = JSON.stringify(completeness);
    await this.prisma.syncLog.create({ data: { provider: config.name, providerId: config.id, type: "MATCH", syncType: "MATCH", status: logStatus, requestCount, successCount: matches.length, failedCount: requestErrors.length, apiRemaining: limitReached ? 0 : null, message, syncDuration: duration, recordCount: matches.length } });
    await this.integrity.auditAndWarn("MATCH_SYNC", businessDate);
    this.logger.log(`[SYNC] ${message} | SyncLog: created`);
    return { status: resultStatus === "SUCCESS" || resultStatus === "PARTIAL" ? "success" : "failed", resultStatus, provider: config.name, matchCount: matches.length, dataUpdatedAt: matches.length > 0 ? new Date().toISOString() : await this.lastUpdatedAt("MATCH"), completeness };
  }
  private async failed(active: ActiveProvider, type: string, error: unknown, startedAt: number) { const message = this.message(error); const limited = this.isLimitError(error); await this.prisma.syncLog.create({ data: { provider: active.config.name, providerId: active.config.id, type, syncType: "MATCH", status: limited ? "LIMIT_REACHED" : "FAILED", requestCount: 1, failedCount: 1, apiRemaining: limited ? 0 : null, message: JSON.stringify({ resultStatus: limited ? "LIMIT_REACHED" : "FAILED", error: message }), syncDuration: Date.now() - startedAt, recordCount: 0 } }).catch(() => undefined); }
  private async quotaReachedToday(active: ActiveProvider, syncType: "MATCH" | "LIVE" | "ODDS") { if (active.config.providerType === "MOCK") return null; const { start, end } = this.beijingDay(); return this.prisma.syncLog.findFirst({ where: { providerId: active.config.id, syncType, status: "LIMIT_REACHED", createdAt: { gte: start, lt: end } }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }); }
  private async limitResult(active: ActiveProvider, syncType: "MATCH" | "LIVE" | "ODDS", limitedAt: Date) { const dataUpdatedAt = await this.lastUpdatedAt(syncType); this.logger.warn(`[SYNC] ${syncType} 今日额度已耗尽，跳过外部请求`); return { status: "failed", resultStatus: "LIMIT_REACHED", provider: active.config.name, matchCount: 0, limitedAt: limitedAt.toISOString(), dataUpdatedAt, statusWarning: "API额度已耗尽，继续使用数据库缓存" }; }
  private async lastUpdatedAt(syncType: "MATCH" | "LIVE" | "ODDS") { const log = await this.prisma.syncLog.findFirst({ where: { syncType, status: "SUCCESS" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }); return log?.createdAt.toISOString() ?? null; }
  private beijingDay() { const now = new Date(); const local = new Date(now.getTime() + 8 * 60 * 60 * 1000); const start = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - 8 * 60 * 60 * 1000); return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) }; }
  private isLimitError(error: unknown) { return /429|request limit|quota|exhausted/i.test(this.message(error)); }
  private message(error: unknown) { return error instanceof Error ? error.message : String(error); }
}
