import { createHash } from "node:crypto";
import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { OfficialMatchService } from "./official-match.service";
import { BeijingDanchangProvider } from "./providers/beijing-danchang.provider";
import type { OfficialMarketProvider } from "./providers/official-market.provider";
import { SportteryJingcaiProvider } from "./providers/sporttery-jingcai.provider";

@Injectable()
export class OfficialMarketSyncService {
  private readonly logger = new Logger(OfficialMarketSyncService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly importer: OfficialMatchService,
    private readonly jingcaiProvider: SportteryJingcaiProvider,
    private readonly beidanProvider: BeijingDanchangProvider,
  ) {}

  async sync(businessDate: string) {
    const [jingcai, beidan] = await Promise.all([
      this.syncProvider("JINGCAI", businessDate, this.jingcaiProvider),
      this.syncProvider("BEIDAN", businessDate, this.beidanProvider),
    ]);
    const status = await this.importer.status(businessDate);
    return { businessDate, jingcai, beidan, overlap: status.overlap, union: status.union };
  }

  private async syncProvider(marketType: "JINGCAI" | "BEIDAN", businessDate: string, provider: OfficialMarketProvider) {
    try {
      const matches = await provider.fetchMatches(businessDate);
      await this.saveSnapshot(marketType, businessDate, provider);
      const result = await this.importer.importMany(matches);
      return { sourceStatus: "SOURCE_OK", official: matches.length, matched: result.matched, unmatched: result.unmatched, ambiguous: result.ambiguous };
    } catch (error) {
      await this.saveSnapshot(marketType, businessDate, provider);
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`[${marketType}] ${message}`);
      const cached = await this.prisma.officialMarketEntry.count({ where: { marketType, businessDate } });
      return { sourceStatus: cached > 0 ? "SOURCE_STALE" : "SOURCE_ERROR", official: cached, matched: 0, unmatched: 0, ambiguous: 0, message };
    }
  }

  private async saveSnapshot(marketType: string, businessDate: string, provider: OfficialMarketProvider) {
    const snapshot = provider.getLastSnapshot();
    if (!snapshot) return;
    const hash = createHash("sha256").update(snapshot.rawPayload).digest("hex");
    await this.prisma.officialMarketSnapshot.upsert({
      where: { hash },
      update: {},
      create: { marketType, businessDate, source: snapshot.source, rawPayload: snapshot.rawPayload, hash },
    });
  }
}
