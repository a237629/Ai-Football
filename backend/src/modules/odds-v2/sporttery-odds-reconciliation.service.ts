import { Injectable } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { OddsV2SourceType, SyncStatus, SyncType } from "@prisma/client";
import { appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { PrismaService } from "../../prisma/prisma.service";
import { MatchTimeService } from "../match-time/match-time.service";

@Injectable()
export class SportteryOddsReconciliationService {
  private running = false;
  constructor(private readonly prisma: PrismaService, private readonly time: MatchTimeService) {}
  @Cron("0 */10 * * * *", { timeZone: "Asia/Shanghai" })
  async retryPending() { if (this.running) return; this.running = true; try { await this.reconcile(this.time.getRange().jingCaiDate); } finally { this.running = false; } }
  async reconcile(businessDate: string) {
    const entries = await this.prisma.officialMarketEntry.findMany({ where: { businessDate, marketType: "JINGCAI" }, select: { id: true, matchId: true, matchedFixtureId: true, externalFixtureId: true, officialCode: true, homeTeamName: true, awayTeamName: true, kickoffTime: true } });
    let linkedByOfficialEntry = 0, linkedByAggregatedMatch = 0, linkedByProviderFixture = 0;
    for (const entry of entries) {
      const fixtureId = entry.matchedFixtureId ?? entry.externalFixtureId;
      const snapshots = await this.prisma.oddsSnapshotV2.findMany({ where: { sourceType: OddsV2SourceType.SPORTTERY, OR: [{ officialMarketEntryId: entry.id }, ...(entry.matchId ? [{ matchId: entry.matchId }] : []), ...(fixtureId ? [{ fixtureId }] : [])] }, select: { id: true, officialMarketEntryId: true, matchId: true, fixtureId: true } });
      for (const snapshot of snapshots) {
        const data = { ...(snapshot.officialMarketEntryId == null ? { officialMarketEntryId: entry.id } : {}), ...(snapshot.matchId == null && entry.matchId != null ? { matchId: entry.matchId } : {}), ...(snapshot.fixtureId == null && fixtureId ? { fixtureId } : {}) };
        if (Object.keys(data).length) await this.prisma.oddsSnapshotV2.update({ where: { id: snapshot.id }, data });
        if (snapshot.officialMarketEntryId === entry.id) linkedByOfficialEntry += 1; else if (entry.matchId != null && snapshot.matchId === entry.matchId) linkedByAggregatedMatch += 1; else linkedByProviderFixture += 1;
      }
    }
    const marketRows = await this.prisma.oddsSnapshotV2.findMany({ where: { sourceType: OddsV2SourceType.SPORTTERY, officialMarketEntryId: { in: entries.map((entry) => entry.id) } }, select: { officialMarketEntryId: true, marketKey: true } });
    const resolvedEntryIds = new Set(marketRows.flatMap((row) => row.officialMarketEntryId == null ? [] : [row.officialMarketEntryId]));
    const raw = await this.prisma.sportteryOddsRawSnapshot.findFirst({ where: { businessDate }, orderBy: { fetchedAt: "desc" }, select: { rawPayload: true } });
    const published = this.publishedMarkets(raw?.rawPayload, businessDate);
    const rows = entries.map((entry) => {
      const available = published.get(entry.officialCode) ?? new Set<string>();
      const resolved = new Set(marketRows.filter((row) => row.officialMarketEntryId === entry.id).map((row) => row.marketKey));
      const state = (pool: "HAD" | "HHAD") => !available.has(pool) ? "NOT_PUBLISHED" : resolved.has(`SPORTTERY_${pool}`) ? "RESOLVED" : "FAILED";
      return { code: entry.officialCode, officialMarketEntryId: entry.id, aggregatedMatchId: entry.matchId, providerFixtureId: entry.matchedFixtureId ?? entry.externalFixtureId, homeTeam: entry.homeTeamName, awayTeam: entry.awayTeamName, kickoff: entry.kickoffTime.toISOString(), HAD: state("HAD"), HHAD: state("HHAD"), reason: resolved.size ? "OFFICIAL_MARKET_ENTRY_ID" : available.size ? "PUBLISHED_SNAPSHOT_MISSING" : "OFFICIAL_NOT_PUBLISHED" };
    });
    const pending = entries.filter((entry) => !resolvedEntryIds.has(entry.id));
    const hadPublished = rows.filter((row) => row.HAD !== "NOT_PUBLISHED").length, hhadPublished = rows.filter((row) => row.HHAD !== "NOT_PUBLISHED").length;
    const hadResolved = rows.filter((row) => row.HAD === "RESOLVED").length, hhadResolved = rows.filter((row) => row.HHAD === "RESOLVED").length;
    const result = { businessDate, officialJcMatches: entries.length, oddsResolved: resolvedEntryIds.size, oddsPending: pending.length, oddsFailed: rows.filter((row) => row.HAD === "FAILED" || row.HHAD === "FAILED").length, coverageRate: entries.length ? resolvedEntryIds.size / entries.length : 1, had: { published: hadPublished, resolved: hadResolved, publishedResolvedRate: hadPublished ? hadResolved / hadPublished : 1 }, hhad: { published: hhadPublished, resolved: hhadResolved, publishedResolvedRate: hhadPublished ? hhadResolved / hhadPublished : 1 }, matchPriority: { officialMarketEntryId: linkedByOfficialEntry, aggregatedMatchId: linkedByAggregatedMatch, providerFixtureId: linkedByProviderFixture, strictCanonicalFallback: 0 }, pendingCodes: pending.map((entry) => entry.officialCode), rows, retry: "每 10 分钟，至比赛开始或赔率成功", observedAt: new Date().toISOString() };
    await this.prisma.syncLog.create({ data: { provider: "SPORTTERY", type: "PHASE8_2_7_ODDS_RECONCILIATION", syncType: SyncType.ODDS, status: SyncStatus.SUCCESS, requestCount: 0, successCount: result.oddsResolved, failedCount: 0, recordCount: entries.length, message: JSON.stringify(result) } });
    const dir = join(process.cwd(), "logs", "phase8.2.8"); await mkdir(dir, { recursive: true }); await appendFile(join(dir, "jc-odds-reconciliation.log"), `${JSON.stringify(result)}\n`, "utf8");
    return result;
  }

  private publishedMarkets(rawPayload: string | undefined, businessDate: string) {
    const result = new Map<string, Set<string>>();
    if (!rawPayload) return result;
    try {
      const payload = JSON.parse(rawPayload) as any;
      const matches = (payload?.value?.matchInfoList ?? []).flatMap((group: any) => group.subMatchList ?? []).filter((match: any) => String(match.businessDate ?? "") === businessDate);
      for (const match of matches) {
        const markets = new Set<string>();
        for (const row of match.oddsList ?? []) if (["HAD", "HHAD"].includes(row.poolCode) && [row.h, row.d, row.a].every((value) => Number(value) > 0)) markets.add(row.poolCode);
        result.set(String(match.matchNumStr ?? ""), markets);
      }
    } catch { return result; }
    return result;
  }
}
