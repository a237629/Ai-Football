import { Injectable } from "@nestjs/common";
import { XMLParser } from "fast-xml-parser";
import type { OfficialMarketMatchInput } from "../dto/official-market-match.input";
import type { OfficialMarketFetchInfo, OfficialMarketProvider, OfficialMarketSnapshotPayload } from "./official-market.provider";

type XmlNode = Record<string, unknown>;

@Injectable()
export class BeijingDanchangProvider implements OfficialMarketProvider {
  private readonly url = "https://www.bjlot.com.cn/data/200ParlayGetGame.xml";
  private snapshot: OfficialMarketSnapshotPayload | null = null;
  private cachedAt = 0;
  private etag = "";
  private lastModified = "";
  private fetchInfo: OfficialMarketFetchInfo | null = null;

  async fetchMatches(businessDate: string): Promise<OfficialMarketMatchInput[]> {
    const rawPayload = await this.request();
    this.snapshot = { source: this.url, rawPayload };
    const payload = new XMLParser({ ignoreAttributes: false, parseTagValue: false, trimValues: true }).parse(rawPayload) as XmlNode;
    const info = this.object(payload.info);
    if (Object.keys(info).length === 0) throw new Error("PARSE_ERROR: Beijing Danchang payload is missing info");
    const gameinfos = this.object(info.gameinfos);
    const periodNumber = this.text(this.object(gameinfos.thisDraw).no);
    const matches = [...this.extractItems(this.object(info.matches)), ...this.extractItems(this.object(info.matchesp))];
    const unique = new Map<string, OfficialMarketMatchInput>();
    for (const item of matches) {
      const stopTime = this.text(item.endTime);
      if (!this.inBusinessWindow(stopTime, businessDate)) continue;
      const number = this.text(item.no);
      const officialCode = this.text(item.matchupUniqueNo) || `${periodNumber}-${number}`;
      unique.set(officialCode, {
        marketType: "BEIDAN",
        businessDate,
        officialCode,
        periodNumber: periodNumber || null,
        leagueName: this.text(item.leagueName),
        homeTeamName: this.text(item.hostFull) || this.text(item.host),
        awayTeamName: this.text(item.guestFull) || this.text(item.guest),
        kickoffTime: stopTime,
        saleStopTime: stopTime || null,
        playTypes: ["HAD"],
        source: "BJLOT_OFFICIAL",
        saleStatus: this.text(item.matchstopstate).includes("已开奖") ? "FINISHED" : "ON_SALE",
      });
    }
    this.fetchInfo = { feedMatches: matches.length, businessWindowMatches: unique.size };
    return [...unique.values()];
  }

  getLastSnapshot() { return this.snapshot; }
  getLastFetchInfo() { return this.fetchInfo; }

  private extractItems(container: XmlNode) {
    const matchInfo = this.array(container.matchInfo);
    return matchInfo.flatMap((group) => this.array(this.object(this.object(group).matchelem).item).map((item) => this.object(item)));
  }

  private inBusinessWindow(value: string, businessDate: string) {
    const instant = new Date(value.replace(" ", "T") + "+08:00");
    const start = new Date(`${businessDate}T10:00:00+08:00`);
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    return !Number.isNaN(instant.getTime()) && instant >= start && instant < end;
  }

  private async request() {
    if (this.snapshot && Date.now() - this.cachedAt < 15 * 60_000) return this.snapshot.rawPayload;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const headers: Record<string, string> = { Accept: "application/xml,text/xml", Referer: "https://www.bjlot.com.cn/ssm/index.shtml", "User-Agent": "AI-Football-Trading-Lab/1.0" };
      if (this.etag) headers["If-None-Match"] = this.etag;
      if (this.lastModified) headers["If-Modified-Since"] = this.lastModified;
      const response = await fetch(this.url, { headers, signal: controller.signal });
      if (response.status === 304 && this.snapshot) { this.cachedAt = Date.now(); return this.snapshot.rawPayload; }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      this.etag = response.headers.get("etag") ?? "";
      this.lastModified = response.headers.get("last-modified") ?? "";
      this.cachedAt = Date.now();
      return await response.text();
    } finally { clearTimeout(timeout); }
  }

  private object(value: unknown): XmlNode { return value && typeof value === "object" && !Array.isArray(value) ? value as XmlNode : {}; }
  private array(value: unknown): unknown[] { return value == null ? [] : Array.isArray(value) ? value : [value]; }
  private text(value: unknown) { return value == null ? "" : String(value).trim(); }
}
