import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { apiFootballQuotaWindow, isCurrentApiFootballQuotaObservation } from "./api-football-quota-window";

export const ODDS_BUDGET_BUCKETS = {
  MATCH_SYNC: 300,
  LIVE_STATUS: 2250,
  ODDS_PREMATCH: 1200,
  ODDS_LIVE: 600,
  DETAIL_DATA: 1200,
  RESERVE: 1950,
} as const;

export type ApiQuotaState = {
  dailyLimit: number;
  dailyRemaining: number;
  minuteLimit: number | null;
  minuteRemaining: number | null;
  limitReached: boolean;
  observedAt: string | null;
  freshness: "CURRENT" | "STALE_QUOTA" | "UNKNOWN_QUOTA";
  source: "SIMULATED" | "RESPONSE_HEADER" | "STATUS_ENDPOINT" | "SYNC_LOG" | "CONFIG";
};

@Injectable()
export class OddsBudgetGuard {
  private observed: ApiQuotaState | null = null;

  constructor(private readonly prisma: PrismaService) {}

  observeResponse(headers: Headers | Record<string, string | number | undefined>, status?: number) {
    const get = (names: string[]) => {
      for (const name of names) {
        const raw = headers instanceof Headers ? headers.get(name) : headers[name] ?? headers[name.toLowerCase()];
        const value = Number(raw);
        if (Number.isFinite(value)) return value;
      }
      return null;
    };
    const dailyLimit = get(["x-ratelimit-requests-limit", "x-requests-limit"]);
    const dailyRemaining = get(["x-ratelimit-requests-remaining", "x-requests-remaining"]);
    const minuteLimit = get(["x-ratelimit-limit", "x-ratelimit-minute-limit", "x-minute-limit"]);
    const minuteRemaining = get(["x-ratelimit-remaining", "x-ratelimit-minute-remaining", "x-minute-remaining"]);
    if (dailyLimit !== null && dailyRemaining !== null) {
      const observedAt = new Date();
      this.observed = {
        dailyLimit, dailyRemaining, minuteLimit, minuteRemaining,
        limitReached: status === 429 || dailyRemaining <= 0,
        observedAt: observedAt.toISOString(), freshness: "CURRENT", source: "RESPONSE_HEADER",
      };
    }
    return this.observed;
  }

  simulated(dailyRemaining = 7500): ApiQuotaState {
    return { dailyLimit: 7500, dailyRemaining, minuteLimit: 300, minuteRemaining: 300, limitReached: dailyRemaining <= 0, observedAt: new Date().toISOString(), freshness: "CURRENT", source: "SIMULATED" };
  }

  observeStatus(input: { dailyLimit: number; dailyRemaining: number; minuteLimit: number | null; minuteRemaining: number | null; observedAt: Date }) {
    this.observed = {
      dailyLimit: input.dailyLimit,
      dailyRemaining: input.dailyRemaining,
      minuteLimit: input.minuteLimit,
      minuteRemaining: input.minuteRemaining,
      limitReached: input.dailyRemaining <= 0,
      observedAt: input.observedAt.toISOString(),
      freshness: "CURRENT",
      source: "STATUS_ENDPOINT",
    };
    return this.observed;
  }

  async current(): Promise<ApiQuotaState> {
    if (this.observed) {
      const observedAt = this.observed.observedAt ? new Date(this.observed.observedAt) : null;
      const current = observedAt && !Number.isNaN(observedAt.getTime()) && isCurrentApiFootballQuotaObservation(observedAt);
      return current ? this.observed : { ...this.observed, freshness: "STALE_QUOTA" };
    }
    const latestObservation = await this.prisma.syncLog.findFirst({
      where: { provider: "API_FOOTBALL", apiRemaining: { not: null }, message: { contains: "\"quotaWindowKey\"" } },
      orderBy: { createdAt: "desc" }, select: { apiRemaining: true, status: true, message: true, createdAt: true },
    });
    const configuredLimit = Number(process.env.API_FOOTBALL_DAILY_LIMIT ?? 7500);
    if (latestObservation?.apiRemaining != null) {
      const parsed = this.parseObservation(latestObservation.message);
      const observedAt = parsed.observedAt ?? latestObservation.createdAt;
      const current = isCurrentApiFootballQuotaObservation(observedAt) && parsed.quotaWindowKey === apiFootballQuotaWindow().key;
      return {
        dailyLimit: parsed.dailyLimit ?? configuredLimit,
        dailyRemaining: parsed.dailyRemaining ?? latestObservation.apiRemaining,
        minuteLimit: parsed.minuteLimit,
        minuteRemaining: parsed.minuteRemaining,
        limitReached: latestObservation.status === "LIMIT_REACHED" || latestObservation.apiRemaining <= 0,
        observedAt: observedAt.toISOString(),
        freshness: current ? "CURRENT" : "STALE_QUOTA",
        source: parsed.source === "STATUS_ENDPOINT" ? "STATUS_ENDPOINT" : parsed.source === "RESPONSE_HEADER" ? "RESPONSE_HEADER" : "SYNC_LOG",
      };
    }
    const legacy = await this.prisma.syncLog.findFirst({
      where: { provider: { contains: "API", mode: "insensitive" }, apiRemaining: { not: null } },
      orderBy: { createdAt: "desc" }, select: { apiRemaining: true, status: true, createdAt: true },
    });
    if (legacy?.apiRemaining != null) {
      return {
        dailyLimit: configuredLimit,
        dailyRemaining: legacy.apiRemaining,
        minuteLimit: null,
        minuteRemaining: null,
        limitReached: legacy.status === "LIMIT_REACHED" || legacy.apiRemaining <= 0,
        observedAt: legacy.createdAt.toISOString(),
        freshness: "STALE_QUOTA",
        source: "SYNC_LOG",
      };
    }
    return { dailyLimit: configuredLimit, dailyRemaining: 0, minuteLimit: null, minuteRemaining: null, limitReached: false, observedAt: null, freshness: "UNKNOWN_QUOTA", source: "CONFIG" };
  }

  allow(input: { quota: ApiQuotaState; minutesToKickoff: number; dueNode: string; expectedCost: number; prematchConsumed: number }) {
    const { quota, minutesToKickoff, dueNode, expectedCost, prematchConsumed } = input;
    if (quota.freshness !== "CURRENT") return { allowed: false, reason: "BUDGET_GUARD" as const };
    if (quota.limitReached || quota.dailyRemaining <= 0) return { allowed: false, reason: "LIMIT_REACHED" as const };
    if (prematchConsumed + expectedCost > ODDS_BUDGET_BUCKETS.ODDS_PREMATCH) return { allowed: false, reason: "BUDGET_GUARD" as const };
    if (quota.minuteRemaining !== null && quota.minuteRemaining < expectedCost) return { allowed: false, reason: "BUDGET_GUARD" as const };
    const ratio = quota.dailyLimit > 0 ? quota.dailyRemaining / quota.dailyLimit : 0;
    if (ratio < 0.1 && dueNode !== "FINAL_15M") return { allowed: false, reason: "BUDGET_GUARD" as const };
    if (ratio >= 0.1 && ratio < 0.2 && minutesToKickoff >= 120) return { allowed: false, reason: "BUDGET_GUARD" as const };
    if (ratio >= 0.2 && ratio <= 0.4 && minutesToKickoff > 360) return { allowed: false, reason: "BUDGET_GUARD" as const };
    return { allowed: true, reason: null };
  }

  private parseObservation(message: string) {
    try {
      const value = JSON.parse(message) as Record<string, unknown>;
      const observedAt = typeof value.observedAt === "string" ? new Date(value.observedAt) : null;
      return {
        dailyLimit: this.number(value.dailyLimit),
        dailyRemaining: this.number(value.dailyRemaining),
        minuteLimit: this.number(value.minuteLimit),
        minuteRemaining: this.number(value.minuteRemaining),
        observedAt: observedAt && !Number.isNaN(observedAt.getTime()) ? observedAt : null,
        quotaWindowKey: typeof value.quotaWindowKey === "string" ? value.quotaWindowKey : null,
        source: typeof value.source === "string" ? value.source : null,
      };
    } catch {
      return { dailyLimit: null, dailyRemaining: null, minuteLimit: null, minuteRemaining: null, observedAt: null, quotaWindowKey: null, source: null };
    }
  }

  private number(value: unknown) {
    if (value === null || value === undefined || value === "") return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
}
