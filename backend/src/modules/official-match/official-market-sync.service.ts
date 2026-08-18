import { createHash, randomUUID } from "node:crypto";
import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { OfficialMatchService } from "./official-match.service";
import { BeijingDanchangProvider } from "./providers/beijing-danchang.provider";
import type { OfficialMarketProvider } from "./providers/official-market.provider";
import { SportteryJingcaiProvider } from "./providers/sporttery-jingcai.provider";
import { OfficialMatchIntegrityService } from "./official-match-integrity.service";

@Injectable()
export class OfficialMarketSyncService {
  private readonly logger = new Logger(OfficialMarketSyncService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly importer: OfficialMatchService,
    private readonly jingcaiProvider: SportteryJingcaiProvider,
    private readonly beidanProvider: BeijingDanchangProvider,
    private readonly integrity: OfficialMatchIntegrityService,
  ) {}

  async sync(businessDate: string) {
    const [jingcai, beidan] = await Promise.all([
      this.syncProvider("JINGCAI", businessDate, this.jingcaiProvider),
      this.syncProvider("BEIDAN", businessDate, this.beidanProvider),
    ]);
    const status = await this.importer.status(businessDate);
    await this.integrity.auditAndWarn("OFFICIAL_MARKET_SYNC", businessDate);
    return { businessDate, jingcai, beidan, overlap: status.overlap, union: status.union };
  }

  async syncForBootstrap(businessDate: string) {
    const [jingcai, beidan] = await Promise.all([
      this.syncProvider("JINGCAI", businessDate, this.jingcaiProvider, true),
      this.syncProvider("BEIDAN", businessDate, this.beidanProvider, true),
    ]);
    return { businessDate, jingcai, beidan };
  }

  async syncJingcai(businessDate: string) {
    const result = await this.syncProvider("JINGCAI", businessDate, this.jingcaiProvider);
    await this.integrity.auditAndWarn("OFFICIAL_MARKET_SYNC_JINGCAI", businessDate);
    return result;
  }

  private async syncProvider(marketType: "JINGCAI" | "BEIDAN", businessDate: string, provider: OfficialMarketProvider, deferMatching = false) {
    try {
      const matches = await provider.fetchMatches(businessDate);
      const snapshotId = await this.saveSnapshot(marketType, businessDate, provider);
      const fetchInfo = provider.getLastFetchInfo();
      if (deferMatching) {
        const stored = await this.importer.storeOfficialEntries(matches);
        return {
          sourceStatus: matches.length ? "SOURCE_OK_WITH_DATA" : "SOURCE_OK_EMPTY",
          feedMatches: fetchInfo?.feedMatches ?? matches.length,
          businessWindowMatches: fetchInfo?.businessWindowMatches ?? matches.length,
          createdEntries: stored.created,
          updatedEntries: stored.updated,
          unchangedEntries: stored.unchanged,
          changedNaturalDates: stored.changedNaturalDates,
          snapshotId,
        };
      }
      const result = await this.importer.importMany(matches);
      return { sourceStatus: matches.length ? "SOURCE_OK_WITH_DATA" : "SOURCE_OK_EMPTY", official: matches.length, matched: result.matched, unmatched: result.unmatched, ambiguous: result.ambiguous, snapshotId };
    } catch (error) {
      const snapshotId = await this.saveSnapshot(marketType, businessDate, provider);
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`[${marketType}] ${message}`);
      const cached = await this.prisma.officialMarketEntry.count({ where: { marketType, businessDate } });
      return {
        sourceStatus: /PARSE_ERROR|SyntaxError|JSON|XML/i.test(message) ? "PARSE_ERROR" : "SOURCE_ERROR",
        feedMatches: 0,
        businessWindowMatches: 0,
        createdEntries: 0,
        updatedEntries: 0,
        unchangedEntries: 0,
        changedNaturalDates: [] as string[],
        preservedEntries: cached,
        snapshotId,
        official: cached,
        matched: 0,
        unmatched: 0,
        ambiguous: 0,
        message,
      };
    }
  }

  private async saveSnapshot(marketType: string, businessDate: string, provider: OfficialMarketProvider) {
    const snapshot = provider.getLastSnapshot();
    if (!snapshot) return null;
    // OfficialMarketSnapshot is an access audit trail. Identical source payloads
    // are intentionally allowed as separate fetch observations; Odds V2 performs
    // its own payloadHash deduplication downstream.
    const hash = createHash("sha256").update(`${snapshot.rawPayload}|${new Date().toISOString()}|${randomUUID()}`).digest("hex");
    const saved = await this.prisma.officialMarketSnapshot.create({
      data: { marketType, businessDate, source: snapshot.source, rawPayload: snapshot.rawPayload, hash },
    });
    return saved.id;
  }
}
