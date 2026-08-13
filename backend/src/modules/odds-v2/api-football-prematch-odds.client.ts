import { Injectable } from "@nestjs/common";
import { waitForApiFootballRateSlot } from "../../common/scheduler/api-football-request-gate";
import { OddsBudgetGuard } from "./odds-budget-guard.service";
import type { ApiFootballPreMatchOddsRaw } from "./adapters/api-football-prematch-odds.adapter-v2";

type Envelope = {
  errors?: Record<string, unknown> | unknown[];
  results?: number;
  paging?: { current?: number; total?: number };
  response?: ApiFootballPreMatchOddsRaw[];
};

export class ApiFootballOddsRequestError extends Error {
  constructor(
    message: string,
    readonly kind: "NETWORK_TIMEOUT" | "SOURCE_5XX" | "RATE_LIMITED" | "LIMIT_REACHED" | "BUDGET_BLOCKED" | "NON_RETRYABLE_CONFIG" | "SOURCE_ERROR",
    readonly actualRequestCost: number,
    readonly statusCode: number | null,
  ) { super(message); }
}

@Injectable()
export class ApiFootballPreMatchOddsClient {
  private readonly baseUrl = process.env.API_FOOTBALL_BASE_URL ?? "https://v3.football.api-sports.io";
  private readonly apiKey = process.env.API_FOOTBALL_KEY ?? "";
  private readonly timeoutMs = 12_000;

  constructor(private readonly budget: OddsBudgetGuard) {}

  async fetchFixture(fixtureId: string, beforeRequest?: (nextFixtureRequestCost: number) => Promise<boolean>) {
    if (!this.apiKey) throw new ApiFootballOddsRequestError("API_FOOTBALL_KEY is not configured", "NON_RETRYABLE_CONFIG", 0, null);
    const rows: ApiFootballPreMatchOddsRaw[] = [];
    const pages: Array<{ page: number; results: number; pagingTotal: number }> = [];
    let actualRequestCost = 0;
    let page = 1;
    let total = 1;
    do {
      const response = await this.fetchPage(fixtureId, page, actualRequestCost, beforeRequest);
      actualRequestCost = response.actualRequestCost;
      rows.push(...(response.payload.response ?? []));
      total = Math.max(1, Number(response.payload.paging?.total ?? 1));
      pages.push({ page, results: Number(response.payload.results ?? response.payload.response?.length ?? 0), pagingTotal: total });
      page++;
    } while (page <= total);
    return { rows, pages, actualRequestCost, quota: await this.budget.current() };
  }

  private async fetchPage(fixtureId: string, page: number, priorCost: number, beforeRequest?: (nextFixtureRequestCost: number) => Promise<boolean>) {
    let cost = priorCost;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (beforeRequest && !await beforeRequest(cost + 1)) throw new ApiFootballOddsRequestError("BudgetGuard blocked the next API page or retry", "BUDGET_BLOCKED", cost, null);
      cost++;
      await waitForApiFootballRateSlot();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const url = new URL("/odds", this.baseUrl);
        url.searchParams.set("fixture", fixtureId);
        if (page > 1) url.searchParams.set("page", String(page));
        const response = await fetch(url, { headers: { "x-apisports-key": this.apiKey }, signal: controller.signal });
        this.budget.observeResponse(response.headers, response.status);
        let payload: Envelope = {};
        try { payload = await response.json() as Envelope; }
        catch { throw new ApiFootballOddsRequestError("API-Football returned invalid JSON", "SOURCE_ERROR", cost, response.status); }
        if (response.status === 429) throw new ApiFootballOddsRequestError("API-Football rate limited the request", "RATE_LIMITED", cost, 429);
        if (response.status === 401 || response.status === 403) throw new ApiFootballOddsRequestError(`API-Football HTTP ${response.status}`, "NON_RETRYABLE_CONFIG", cost, response.status);
        if (response.status >= 500) {
          if (attempt === 0) { await this.backoff(); continue; }
          throw new ApiFootballOddsRequestError(`API-Football HTTP ${response.status}`, "SOURCE_5XX", cost, response.status);
        }
        if (!response.ok) throw new ApiFootballOddsRequestError(`API-Football HTTP ${response.status}`, "SOURCE_ERROR", cost, response.status);
        if (payload.errors && Object.keys(payload.errors).length > 0) {
          const text = JSON.stringify(payload.errors);
          const limited = /limit|quota|exhausted|too many/i.test(text);
          throw new ApiFootballOddsRequestError(`API-Football: ${text}`, limited ? "LIMIT_REACHED" : "SOURCE_ERROR", cost, response.status);
        }
        return { payload, actualRequestCost: cost };
      } catch (error) {
        if (error instanceof ApiFootballOddsRequestError) throw error;
        const timeout = error instanceof Error && error.name === "AbortError";
        if (timeout && attempt === 0) { await this.backoff(); continue; }
        throw new ApiFootballOddsRequestError(error instanceof Error ? error.message : String(error), timeout ? "NETWORK_TIMEOUT" : "SOURCE_ERROR", cost, null);
      } finally { clearTimeout(timer); }
    }
    throw new ApiFootballOddsRequestError("API-Football request failed", "SOURCE_ERROR", cost, null);
  }

  private backoff() { return new Promise((resolve) => setTimeout(resolve, 300)); }

}
