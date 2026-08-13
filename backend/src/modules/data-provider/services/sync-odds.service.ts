import { Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { OddsMarketType, Prisma } from "@prisma/client";
import { PrismaService } from "../../../prisma/prisma.service";
import { ProviderFactory, type ActiveProvider } from "../../data-source/provider.factory";
import type { OddsDTO } from "../normalized";
import { externalSchedulersDisabled } from "../../../common/scheduler/scheduler-flags";

@Injectable()
export class SyncOddsService {
  private readonly logger = new Logger(SyncOddsService.name);

  constructor(private readonly factory: ProviderFactory, private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_MINUTE)
  syncScheduled() {
    if (externalSchedulersDisabled()) return { status: "SKIPPED", reason: "EXTERNAL_SCHEDULERS_DISABLED", externalRequests: 0 };
    return this.syncOdds();
  }

  async syncOdds() {
    const startedAt = Date.now();
    let active: ActiveProvider | null = null;
    try {
      active = await this.factory.getProvider();
      const limited = await this.quotaReachedToday(active);
      if (limited) return this.limitResult(active, limited.createdAt);
      return await this.run(active, startedAt);
    } catch (error) {
      const quotaLimited = this.isLimitError(error);
      this.logger.error(`[SYNC] Provider: ${active?.config.name ?? "unavailable"} | 赔率同步失败: ${this.message(error)}`);
      if (!quotaLimited && active && active.config.providerType !== "MOCK" && this.factory.isMockEnabled()) {
        active = await this.factory.getMockProvider();
        this.logger.warn("[SYNC] 自动降级 Mock Provider");
        try { return await this.run(active, startedAt); } catch (fallbackError) { error = fallbackError; }
      }
      const message = this.message(error);
      const limited = this.isLimitError(error);
      await this.prisma.syncLog.create({ data: { provider: active?.config.name ?? "unavailable", providerId: active?.config.id, type: "ODDS", syncType: "ODDS", status: limited ? "LIMIT_REACHED" : "FAILED", requestCount: 1, failedCount: 1, apiRemaining: limited ? 0 : null, message: JSON.stringify({ resultStatus: limited ? "LIMIT_REACHED" : "FAILED", error: message }), syncDuration: Date.now() - startedAt, recordCount: 0 } }).catch(() => undefined);
      return { status: "failed", resultStatus: limited ? "LIMIT_REACHED" : "FAILED", provider: active?.config.name ?? "unavailable", oddsCount: 0, dataUpdatedAt: await this.lastUpdatedAt(), statusWarning: limited ? "API额度已耗尽，继续使用数据库缓存" : undefined };
    }
  }

  private async run(active: ActiveProvider, startedAt: number) {
    const { provider, adapter, config } = active;
    let updates = 0;
    let attempted = 1;
    let failed = 0;
    let limitMessage: string | null = null;
    const normalized = (await provider.getTodayMatches()).map((raw) => adapter.normalizeMatch(raw));
    if (normalized.length === 0) throw new Error("暂无实时赛事数据");

    for (const item of normalized) {
      let source = await this.prisma.dataSource.findUnique({ where: { providerName_externalId: { providerName: config.name, externalId: item.id } } });
      if (!source) {
        const match = await this.prisma.match.findFirst({ where: { homeTeam: { name: item.homeTeam.name }, awayTeam: { name: item.awayTeam.name }, matchTimeUTC: item.startTime }, select: { id: true } });
        if (!match) continue;
        source = await this.prisma.dataSource.create({ data: { matchId: match.id, providerName: config.name, externalId: item.id } });
      }
      attempted++;
      try {
        const oddsItems = (await provider.getOdds(item.id)).map((raw) => adapter.normalizeOdds(raw)).filter((entry) => entry.homeOdds > 0 && entry.awayOdds > 0);
        for (const odds of oddsItems) {
          const marketType = odds.market as OddsMarketType;
          const latest = await this.prisma.oddsHistory.findFirst({ where: { matchId: source.matchId, marketType, company: odds.company }, orderBy: { createdAt: "desc" } });
          if (!latest || this.hasChanged(latest, odds)) {
            await this.prisma.oddsHistory.create({ data: { matchId: source.matchId, marketType, company: odds.company, homeOdds: odds.homeOdds, drawOdds: odds.drawOdds, awayOdds: odds.awayOdds, line: odds.line } });
            updates++;
          }
        }
      } catch (error) {
        failed++;
        if (this.isLimitError(error)) { limitMessage = this.message(error); break; }
        this.logger.warn(`[ODDS SYNC] match=${item.id} 同步失败: ${this.message(error)}`);
      }
    }

    const duration = Date.now() - startedAt;
    const resultStatus = limitMessage ? "LIMIT_REACHED" : failed > 0 && updates > 0 ? "PARTIAL" : failed > 0 ? "FAILED" : "SUCCESS";
    const message = JSON.stringify({ resultStatus, matches: normalized.length, attempted, updates, failed, error: limitMessage });
    await this.prisma.syncLog.create({ data: { provider: config.name, providerId: config.id, type: "ODDS", syncType: "ODDS", status: resultStatus === "LIMIT_REACHED" ? "LIMIT_REACHED" : resultStatus === "FAILED" ? "FAILED" : "SUCCESS", requestCount: attempted, successCount: updates, failedCount: failed, apiRemaining: limitMessage ? 0 : null, message, syncDuration: duration, recordCount: updates } });
    this.logger.log(`[SYNC] ${message} | SyncLog: created`);
    return { status: resultStatus === "SUCCESS" || resultStatus === "PARTIAL" ? "success" : "failed", resultStatus, provider: config.name, oddsCount: updates, failed, dataUpdatedAt: updates > 0 ? new Date().toISOString() : await this.lastUpdatedAt(), statusWarning: limitMessage ? "API额度已耗尽，继续使用数据库缓存" : undefined };
  }

  private async quotaReachedToday(active: ActiveProvider) { if (active.config.providerType === "MOCK") return null; const { start, end } = this.beijingDay(); return this.prisma.syncLog.findFirst({ where: { providerId: active.config.id, syncType: "ODDS", status: "LIMIT_REACHED", createdAt: { gte: start, lt: end } }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }); }
  private async limitResult(active: ActiveProvider, limitedAt: Date) { const dataUpdatedAt = await this.lastUpdatedAt(); this.logger.warn("[ODDS SYNC] 今日API额度已耗尽，跳过赔率请求"); return { status: "failed", resultStatus: "LIMIT_REACHED", provider: active.config.name, oddsCount: 0, limitedAt: limitedAt.toISOString(), dataUpdatedAt, statusWarning: "API额度已耗尽，继续使用数据库缓存" }; }
  private async lastUpdatedAt() { const log = await this.prisma.syncLog.findFirst({ where: { syncType: "ODDS", status: "SUCCESS", successCount: { gt: 0 } }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }); return log?.createdAt.toISOString() ?? null; }
  private beijingDay() { const now = new Date(); const local = new Date(now.getTime() + 8 * 60 * 60 * 1000); const start = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - 8 * 60 * 60 * 1000); return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) }; }
  private hasChanged(latest: { homeOdds: Prisma.Decimal; drawOdds: Prisma.Decimal | null; awayOdds: Prisma.Decimal; line: Prisma.Decimal | null }, next: OddsDTO) { const number = (value: Prisma.Decimal | null | undefined) => value == null ? null : Number(value); return number(latest.homeOdds) !== next.homeOdds || number(latest.drawOdds) !== (next.drawOdds ?? null) || number(latest.awayOdds) !== next.awayOdds || number(latest.line) !== (next.line ?? null); }
  private isLimitError(error: unknown) { return /429|request limit|quota|exhausted/i.test(this.message(error)); }
  private message(error: unknown) { return error instanceof Error ? error.message : String(error); }
}
