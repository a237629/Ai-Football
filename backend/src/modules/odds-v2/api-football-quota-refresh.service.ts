import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { SyncStatus, SyncType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { waitForApiFootballRateSlot } from '../../common/scheduler/api-football-request-gate';
import { apiFootballQuotaWindow } from './api-football-quota-window';
import { OddsBudgetGuard } from './odds-budget-guard.service';

@Injectable()
export class ApiFootballQuotaRefreshService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly budget: OddsBudgetGuard,
  ) {}

  async refresh() {
    const previous = await this.budget.current();
    const apiKey = process.env.API_FOOTBALL_KEY ?? '';
    const baseUrl = process.env.API_FOOTBALL_BASE_URL ?? 'https://v3.football.api-sports.io';
    if (!apiKey) throw new ServiceUnavailableException('API_FOOTBALL_KEY is not configured');

    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      await waitForApiFootballRateSlot();
      const response = await fetch(new URL('/status', baseUrl), {
        headers: { 'x-apisports-key': apiKey },
        signal: controller.signal,
      });
      const payload = await response.json() as any;
      if (!response.ok) throw new ServiceUnavailableException(`API-Football /status HTTP ${response.status}`);
      if (payload?.errors && Object.keys(payload.errors).length > 0) {
        throw new ServiceUnavailableException(`API-Football /status: ${JSON.stringify(payload.errors)}`);
      }

      const requests = payload?.response?.requests ?? {};
      const dailyLimit = this.number(response.headers.get('x-ratelimit-requests-limit')) ?? this.number(requests.limit_day);
      const current = this.number(requests.current);
      const dailyRemaining = this.number(response.headers.get('x-ratelimit-requests-remaining'))
        ?? (dailyLimit !== null && current !== null ? Math.max(0, dailyLimit - current) : null);
      const minuteLimit = this.number(response.headers.get('x-ratelimit-limit'));
      const minuteRemaining = this.number(response.headers.get('x-ratelimit-remaining'));
      if (dailyLimit === null || dailyRemaining === null) {
        throw new ServiceUnavailableException('API-Football /status quota fields are incomplete');
      }

      const observedAt = new Date();
      const window = apiFootballQuotaWindow(observedAt);
      const observation = this.budget.observeStatus({
        dailyLimit,
        dailyRemaining,
        minuteLimit,
        minuteRemaining,
        observedAt,
      });
      await this.prisma.syncLog.create({
        data: {
          provider: 'API_FOOTBALL',
          type: 'API_FOOTBALL_QUOTA',
          syncType: SyncType.ODDS,
          status: SyncStatus.SUCCESS,
          requestCount: 1,
          successCount: 1,
          failedCount: 0,
          apiRemaining: dailyRemaining,
          message: JSON.stringify({
            dailyLimit,
            dailyRemaining,
            minuteLimit,
            minuteRemaining,
            observedAt: observedAt.toISOString(),
            source: 'STATUS_ENDPOINT',
            quotaWindowKey: window.key,
          }),
          syncDuration: Date.now() - startedAt,
          recordCount: 1,
        },
      });
      return {
        previous,
        dailyLimit,
        dailyRemaining,
        remainingRatio: dailyLimit > 0 ? dailyRemaining / dailyLimit : 0,
        minuteLimit,
        minuteRemaining,
        observedAt: observedAt.toISOString(),
        source: observation.source,
        freshness: observation.freshness,
        requestCost: 1,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private number(value: unknown) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
}
