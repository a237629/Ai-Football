import { Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../../prisma/prisma.service";
import type { OfficialMarketMatchInput } from "../dto/official-market-match.input";
import type { OfficialMarketFetchInfo, OfficialMarketProvider, OfficialMarketSnapshotPayload } from "./official-market.provider";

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
  private cachedPayload = "";
  private etag = "";
  private lastModified = "";
  private fetchInfo: OfficialMarketFetchInfo | null = null;

  constructor(private readonly prisma: PrismaService = new PrismaService()) {}

  async fetchMatches(businessDate: string): Promise<OfficialMarketMatchInput[]> {
    this.snapshot = null;
    const rawPayload = await this.request(this.url, "https://www.sporttery.cn/jc/zqszsc/index.html", businessDate);
    this.snapshot = { source: this.url, rawPayload };
    let payload: SportteryResponse;
    try { payload = JSON.parse(rawPayload) as SportteryResponse; }
    catch (error) { throw new Error(`PARSE_ERROR: ${error instanceof Error ? error.message : String(error)}`); }
    if (!payload.success || String(payload.errorCode) !== "0") throw new Error(`竞彩官方接口返回失败: ${String(payload.errorCode ?? "UNKNOWN")}`);
    const groups = payload.value?.matchInfoList ?? [];
    const feed = groups.flatMap((group) => group.subMatchList ?? []);
    const matches = feed
      .filter((match) => (match.businessDate ?? groupDate(match)) === businessDate)
      .map((match) => this.normalize(match, businessDate));
    this.fetchInfo = { feedMatches: feed.length, businessWindowMatches: matches.length };
    return matches;
  }

  getLastSnapshot() { return this.snapshot; }
  getLastFetchInfo() { return this.fetchInfo; }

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

  private async request(url: string, referer: string, businessDate: string) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const headers: Record<string, string> = { Accept: "application/json", Referer: referer, "User-Agent": "AI-Football-Trading-Lab/1.0" };
      if (this.etag) headers["If-None-Match"] = this.etag;
      if (this.lastModified) headers["If-Modified-Since"] = this.lastModified;
      const response = await fetch(url, { headers, signal: controller.signal });
      if (response.status === 304 && this.cachedPayload) {
        await this.persistRaw(businessDate, url, 304, response.headers.get("content-type"), this.cachedPayload);
        return this.cachedPayload;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      this.etag = response.headers.get("etag") ?? "";
      this.lastModified = response.headers.get("last-modified") ?? "";
      this.cachedPayload = await response.text();
      await this.persistRaw(businessDate, url, response.status, response.headers.get("content-type"), this.cachedPayload);
      return this.cachedPayload;
    } finally { clearTimeout(timeout); }
  }

  private async persistRaw(businessDate: string, url: string, httpStatus: number, contentType: string | null, rawPayload: string) {
    const payloadHash = createHash("sha256").update(rawPayload).digest("hex");
    await this.prisma.sportteryOddsRawSnapshot.upsert({
      where: { businessDate_payloadHash: { businessDate, payloadHash } },
      create: { businessDate, source: "SPORTTERY_OFFICIAL", endpoint: new URL(url).pathname.split("/").at(-1) ?? "getMatchListV1.qry", requestMethod: "GET", requestHeaders: { accept: "application/json", refererHost: "www.sporttery.cn", conditionalHeaders: "REDACTED" } as Prisma.InputJsonValue, httpStatus, contentType, responseLength: Buffer.byteLength(rawPayload), rawPayload, payloadHash, fetchedAt: new Date(), parseStatus: "PENDING" },
      update: { httpStatus, contentType, responseLength: Buffer.byteLength(rawPayload), fetchedAt: new Date() },
    });
  }
}

function groupDate(match: SportteryMatch) { return match.matchDate ?? ""; }
