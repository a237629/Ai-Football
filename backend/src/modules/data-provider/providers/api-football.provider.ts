import { Injectable, Logger } from "@nestjs/common";
import type { DataProviderConfig } from "@prisma/client";
import { waitForApiFootballRateSlot } from "../../../common/scheduler/api-football-request-gate";
import type { FootballProvider } from "./football-provider.interface";

type ApiEnvelope = { response?: unknown[]; errors?: Record<string, string> | string[] };

@Injectable()
export class ApiFootballProvider implements FootballProvider {
  readonly providerName = "api-football";
  private readonly logger = new Logger(ApiFootballProvider.name);
  private baseUrl = process.env.API_FOOTBALL_BASE_URL ?? "https://v3.football.api-sports.io";
  private apiKey = process.env.API_FOOTBALL_KEY ?? "";
  private readonly timeoutMs = 8_000;
  private oddsCache: { date: string; rows: Array<Record<string, any>> } | null = null;
  private newsCache: { date: string; rows: Array<Record<string, any>> } | null = null;
  private apiRemaining: number | null = null;
  private requestCount = 0;

  configure(config?: DataProviderConfig) {
    this.baseUrl = config?.apiBaseUrl || process.env.API_FOOTBALL_BASE_URL || "https://v3.football.api-sports.io";
    this.apiKey = config?.apiKey || process.env.API_FOOTBALL_KEY || "";
  }

  async getTodayMatches(date?: string) {
    const queryDate = date ?? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    return this.request("/fixtures", { date: queryDate, timezone: "Asia/Shanghai" });
  }
  async getMatchDetail(id: string) { return (await this.request("/fixtures", { id }))[0] ?? null; }
  async getMatchesByIds(ids: string[]) {
    if (ids.length === 0) return [];
    if (ids.length > 20) throw new Error("API-Football fixtures ids 批量上限为20");
    return this.request("/fixtures", { ids: ids.join("-") });
  }
  async getFinishedMatchesByTeam(teamId: string, last = 5) {
    const safeLast = String(Math.max(1, Math.min(20, Math.trunc(last))));
    return this.request("/fixtures", { team: teamId, last: safeLast, status: "FT", timezone: "Asia/Shanghai" }, 1);
  }
  async getLiveMatches() { return this.request("/fixtures", { live: "all" }); }
  getApiRemaining() { return this.apiRemaining; }
  getRequestCount() { return this.requestCount; }
  async getTeam(id: string) { return (await this.request("/teams", { id }))[0] ?? null; }
  async getNews(id: string) {
    const date = this.today();
    if (this.newsCache?.date !== date) this.newsCache = { date, rows: await this.request("/injuries", { date, timezone: "Asia/Shanghai" }) as Array<Record<string, any>> };
    return this.newsCache.rows.filter((item) => String(item.fixture?.id) === id);
  }
  async getStandings(leagueId: string, season: string) {
    return this.request("/standings", { league: leagueId, season });
  }
  async getInjuriesByDate(date: string) {
    if (this.newsCache?.date !== date) this.newsCache = { date, rows: await this.request("/injuries", { date, timezone: "Asia/Shanghai" }) as Array<Record<string, any>> };
    return this.newsCache.rows;
  }

  async getOdds(id: string) {
    const date = this.today();
    if (this.oddsCache?.date !== date) this.oddsCache = { date, rows: await this.request("/odds", { date, timezone: "Asia/Shanghai" }) as Array<Record<string, any>> };
    const fixtures = this.oddsCache.rows.filter((item) => String(item.fixture?.id) === id);
    const rows: unknown[] = [];
    for (const raw of fixtures as Array<Record<string, any>>) {
      for (const bookmaker of raw.bookmakers ?? []) {
        for (const bet of bookmaker.bets ?? []) rows.push({ fixtureId: String(raw.fixture?.id ?? id), bookmaker: bookmaker.name, bet });
      }
    }
    return rows;
  }

  private today() { return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }

  private async request(path: string, params: Record<string, string>, maximumAttempts = 2) {
    if (!this.apiKey) throw new Error("API_FOOTBALL_KEY 未配置");
    const url = new URL(path, this.baseUrl);
    Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
    let lastError: unknown;
    for (let attempt = 1; attempt <= maximumAttempts; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        await waitForApiFootballRateSlot();
        this.requestCount += 1;
        const response = await fetch(url, { headers: { "x-apisports-key": this.apiKey }, signal: controller.signal });
        this.captureRemaining(response.headers);
        if (response.status === 401 || response.status === 403) throw new Error(`API-Football CONFIG_ERROR HTTP ${response.status}`);
        if (response.status === 429) throw new Error("API-Football RATE_LIMITED HTTP 429");
        if (!response.ok) throw new Error(`${response.status >= 500 ? "API-Football SOURCE_5XX" : "API-Football NON_RETRYABLE"} HTTP ${response.status}`);
        const payload = await response.json() as ApiEnvelope;
        if (payload.errors && Object.keys(payload.errors).length) throw new Error(`API-Football: ${JSON.stringify(payload.errors)}`);
        return payload.response ?? [];
      } catch (error) {
        lastError = error;
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(`[API-FOOTBALL] 请求失败 ${attempt}/${maximumAttempts}: ${message}`);
        if (/CONFIG_ERROR|RATE_LIMITED|NON_RETRYABLE|free plans do not have access|429|request limit|quota|exhausted|API-Football:/i.test(message)) throw error;
        if (attempt < maximumAttempts) await new Promise((resolve) => setTimeout(resolve, 300));
      } finally { clearTimeout(timer); }
    }
    throw lastError instanceof Error ? lastError : new Error("API-Football 请求失败");
  }

  private captureRemaining(headers: Headers) {
    const raw = headers.get("x-ratelimit-requests-remaining") ?? headers.get("x-ratelimit-remaining");
    if (raw != null && Number.isFinite(Number(raw))) this.apiRemaining = Number(raw);
  }

}
