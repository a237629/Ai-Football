import { Injectable } from "@nestjs/common";
import type { OfficialMarketMatchInput } from "../dto/official-market-match.input";
import type { OfficialMarketProvider, OfficialMarketSnapshotPayload } from "./official-market.provider";

type SportteryPool = { poolCode?: string; poolStatus?: string };
type SportteryMatch = {
  businessDate?: string;
  matchNumStr?: string;
  leagueAllName?: string;
  homeTeamAllName?: string;
  awayTeamAllName?: string;
  matchDate?: string;
  matchTime?: string;
  sellStatus?: string;
  poolList?: SportteryPool[];
};
type SportteryGroup = { businessDate?: string; subMatchList?: SportteryMatch[] };
type SportteryResponse = { success?: boolean; errorCode?: string | number; value?: { matchInfoList?: SportteryGroup[] } };

@Injectable()
export class SportteryJingcaiProvider implements OfficialMarketProvider {
  private readonly url = "https://webapi.sporttery.cn/gateway/uniform/football/getMatchListV1.qry?clientCode=3001";
  private snapshot: OfficialMarketSnapshotPayload | null = null;
  private cachedAt = 0;
  private etag = "";
  private lastModified = "";

  async fetchMatches(businessDate: string): Promise<OfficialMarketMatchInput[]> {
    const rawPayload = await this.request(this.url, "https://www.sporttery.cn/jc/zqszsc/index.html");
    this.snapshot = { source: this.url, rawPayload };
    const payload = JSON.parse(rawPayload) as SportteryResponse;
    if (!payload.success || String(payload.errorCode) !== "0") throw new Error(`竞彩官方接口返回失败: ${String(payload.errorCode ?? "UNKNOWN")}`);
    const groups = payload.value?.matchInfoList ?? [];
    return groups.flatMap((group) => group.subMatchList ?? [])
      .filter((match) => (match.businessDate ?? groupDate(match)) === businessDate)
      .map((match) => this.normalize(match, businessDate));
  }

  getLastSnapshot() { return this.snapshot; }

  private normalize(match: SportteryMatch, businessDate: string): OfficialMarketMatchInput {
    const playTypes = (match.poolList ?? []).filter((pool) => pool.poolStatus !== "NotSelling").map((pool) => this.playType(pool.poolCode)).filter((value): value is string => Boolean(value));
    return {
      marketType: "JINGCAI",
      businessDate,
      officialCode: String(match.matchNumStr ?? ""),
      leagueName: String(match.leagueAllName ?? ""),
      homeTeamName: String(match.homeTeamAllName ?? ""),
      awayTeamName: String(match.awayTeamAllName ?? ""),
      kickoffTime: `${match.matchDate} ${match.matchTime}`,
      saleStopTime: null,
      playTypes,
      source: "SPORTTERY_OFFICIAL",
      saleStatus: match.sellStatus === "1" ? "ON_SALE" : "NOT_ON_SALE",
    };
  }

  private playType(code?: string) {
    return ({ HAD: "HAD", HHAD: "HAD_HANDICAP", CRS: "SCORE", TTG: "TOTAL_GOALS", HAFU: "HALF_FULL" } as Record<string, string>)[String(code)] ?? null;
  }

  private async request(url: string, referer: string) {
    if (this.snapshot && Date.now() - this.cachedAt < 15 * 60_000) return this.snapshot.rawPayload;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const headers: Record<string, string> = { Accept: "application/json", Referer: referer, "User-Agent": "AI-Football-Trading-Lab/1.0" };
      if (this.etag) headers["If-None-Match"] = this.etag;
      if (this.lastModified) headers["If-Modified-Since"] = this.lastModified;
      const response = await fetch(url, { headers, signal: controller.signal });
      if (response.status === 304 && this.snapshot) { this.cachedAt = Date.now(); return this.snapshot.rawPayload; }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      this.etag = response.headers.get("etag") ?? "";
      this.lastModified = response.headers.get("last-modified") ?? "";
      this.cachedAt = Date.now();
      return await response.text();
    } finally { clearTimeout(timeout); }
  }
}

function groupDate(match: SportteryMatch) { return match.matchDate ?? ""; }
