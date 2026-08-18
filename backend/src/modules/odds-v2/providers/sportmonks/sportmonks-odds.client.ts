import { Injectable } from "@nestjs/common";
import type { SportmonksFixture, SportmonksPremiumOdd } from "./sportmonks-audit.types";

type ApiEnvelope<T> = {
  data?: T[];
  pagination?: { current_page?: number; has_more?: boolean; next_page?: string | null };
  rate_limit?: { resets_in_seconds?: number; remaining?: number; requested_entity?: string };
  message?: string;
};

export class SportmonksTokenRequiredError extends Error {}
export class SportmonksSourceLimitedError extends Error {}

@Injectable()
export class SportmonksOddsClient {
  private readonly baseUrl = (process.env.SPORTMONKS_API_BASE_URL ?? "https://api.sportmonks.com/v3").replace(/\/$/, "");
  private requestCounter = 0;

  hasToken() {
    return Boolean(this.token());
  }

  requestCount() {
    return this.requestCounter;
  }

  resetRequestCount() {
    this.requestCounter = 0;
  }

  fixturesByDate(date: string) {
    return this.allPages<SportmonksFixture>(`/football/fixtures/date/${date}`, { include: "participants;league", per_page: "50" });
  }

  premiumOddsByFixture(fixtureId: string) {
    return this.allPages<SportmonksPremiumOdd>(`/football/odds/premium/fixtures/${fixtureId}`, { include: "bookmaker;market;history", per_page: "50" });
  }

  inplayOddsByFixture(fixtureId: string) {
    return this.allPages<SportmonksPremiumOdd>(`/football/odds/inplay/fixtures/${fixtureId}`, { include: "bookmaker;market", per_page: "50" });
  }

  premiumUpdatedBetween(fromUnix: number, toUnix: number) {
    if (toUnix <= fromUnix || toUnix - fromUnix > 300) throw new Error("Sportmonks premium updated-between window must be within five minutes");
    return this.allPages<SportmonksPremiumOdd>(`/football/odds/premium/updated/between/${fromUnix}/${toUnix}`, { include: "bookmaker;market;fixture;history", per_page: "50" });
  }

  private async allPages<T>(path: string, query: Record<string, string>): Promise<T[]> {
    const rows: T[] = [];
    for (let page = 1; page <= 100; page += 1) {
      const result = await this.get<T>(path, { ...query, page: String(page) });
      rows.push(...(result.data ?? []));
      if (!result.pagination?.has_more) break;
    }
    return rows;
  }

  private async get<T>(path: string, query: Record<string, string>): Promise<ApiEnvelope<T>> {
    const token = this.token();
    if (!token) throw new SportmonksTokenRequiredError("SPORTMONKS_API_TOKEN is required");
    const url = new URL(`${this.baseUrl}${path}`);
    Object.entries(query).forEach(([key, value]) => url.searchParams.set(key, value));
    this.requestCounter += 1;
    const response = await fetch(url, { headers: { Authorization: token, Accept: "application/json" } });
    const payload = await response.json() as ApiEnvelope<T>;
    if (response.status === 401) throw new SportmonksTokenRequiredError("Sportmonks rejected the configured token");
    if (response.status === 403) throw new SportmonksSourceLimitedError("Sportmonks plan does not include this feed");
    if (!response.ok) throw new Error(`Sportmonks HTTP ${response.status}: ${payload.message ?? "unknown error"}`);
    return payload;
  }

  private token() {
    return process.env.SPORTMONKS_API_TOKEN?.trim() || process.env.SPORTMONKS_TOKEN?.trim() || null;
  }
}
