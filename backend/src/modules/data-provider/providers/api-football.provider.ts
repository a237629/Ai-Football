import { Injectable, Logger } from "@nestjs/common";
import type { DataProviderConfig } from "@prisma/client";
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
  async getLiveMatches() { return this.request("/fixtures", { live: "all" }); }
  getApiRemaining() { return this.apiRemaining; }
  async getTeam(id: string) { return (await this.request("/teams", { id }))[0] ?? null; }
  async getNews(id: string) {
    const date = this.today();
    if (this.newsCache?.date !== date) this.newsCache = { date, rows: await this.request("/injuries", { date, timezone: "Asia/Shanghai" }) as Array<Record<string, any>> };
    return this.newsCache.rows.filter((item) => String(item.fixture?.id) === id);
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

  private async request(path: string, params: Record<string, string>) {
    if (!this.apiKey) throw new Error("API_FOOTBALL_KEY 未配置");
    const url = new URL(path, this.baseUrl);
    Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
    let lastError: unknown;
    for (let attempt = 1; attempt <= 3; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const response = await fetch(url, { headers: { "x-apisports-key": this.apiKey }, signal: controller.signal });
        this.captureRemaining(response.headers);
        if (!response.ok) throw new Error(`API-Football HTTP ${response.status}`);
        const payload = await response.json() as ApiEnvelope;
        if (payload.errors && Object.keys(payload.errors).length) throw new Error(`API-Football: ${JSON.stringify(payload.errors)}`);
        return payload.response ?? [];
      } catch (error) {
        lastError = error;
        this.logger.error(`[API-FOOTBALL] 请求失败 ${attempt}/3: ${error instanceof Error ? error.message : String(error)}`);
        if (/free plans do not have access|429|request limit|quota|exhausted/i.test(error instanceof Error ? error.message : String(error))) throw error;
        if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, attempt * 300));
      } finally { clearTimeout(timer); }
    }
    throw lastError instanceof Error ? lastError : new Error("API-Football 请求失败");
  }

  private captureRemaining(headers: Headers) {
    const raw = headers.get("x-ratelimit-requests-remaining") ?? headers.get("x-ratelimit-remaining");
    if (raw != null && Number.isFinite(Number(raw))) this.apiRemaining = Number(raw);
  }
}
