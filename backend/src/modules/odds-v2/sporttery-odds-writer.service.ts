import { createHash } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { OddsV2Phase, OddsV2SourceType, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { SportteryOddsAdapter, type SportteryOddsMatch } from "./adapters/sporttery-odds.adapter";
import type { OddsSnapshotV2Dto } from "./contracts/odds-v2.contract";
import { SportteryOddsRawService } from "./sporttery-odds-raw.service";

type SportteryPayload = { value?: { matchInfoList?: Array<{ subMatchList?: SportteryOddsMatch[] }> } };
const SPORTTERY_POOLS = ["HAD", "HHAD", "CRS", "TTG", "HAFU"] as const;

@Injectable()
export class SportteryOddsWriterService {
  private syncing = false;

  constructor(private readonly prisma: PrismaService, private readonly adapter: SportteryOddsAdapter, private readonly raw: SportteryOddsRawService = new SportteryOddsRawService(prisma)) {}

  async sync(businessDate: string, options: { localReplay?: boolean } = {}) {
    if (this.syncing) return { businessDate, status: "IN_PROGRESS", writeDatabase: true };
    this.syncing = true;
    try {
      let source;
      try { source = options.localReplay ? await this.raw.latestReplay(businessDate) : await this.raw.captureLatestOfficial(businessDate); }
      catch { return this.emptyResult(businessDate, "SOURCE_NO_DATA"); }

      let payload: SportteryPayload;
      try {
        payload = JSON.parse(source.rawPayload) as SportteryPayload;
        await this.raw.markParsed(source.id, "PARSED");
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await this.raw.markParsed(source.id, "PARSE_FAILED", message);
        return this.emptyResult(businessDate, "SOURCE_PARSE_ERROR", source.fetchedAt);
      }

      const feedMatches = (payload.value?.matchInfoList ?? [])
        .flatMap((group) => group.subMatchList ?? [])
        .filter((match) => String(match.businessDate ?? "") === businessDate);
      const entries = await this.prisma.officialMarketEntry.findMany({
        where: { marketType: "JINGCAI", businessDate },
        select: { id: true, matchId: true, officialCode: true, matchedFixtureId: true },
      });
      const entryByCode = new Map(entries.map((entry) => [entry.officialCode, entry]));
      const candidateMatchIds = [...new Set(entries.flatMap((entry) => entry.matchId === null ? [] : [entry.matchId]))];
      const existingMatches = new Set((await this.prisma.match.findMany({ where: { id: { in: candidateMatchIds } }, select: { id: true } })).map((match) => match.id));
      const definitions = await this.marketDefinitions();
      const capturedAt = source.fetchedAt.toISOString();
      let matchedOfficialEntries = 0;
      let createdSnapshots = 0;
      let unchangedSnapshots = 0;
      let createdSelections = 0;
      let updatedLatest = 0;
      let skippedInvalid = 0;
      let skippedNoEntry = 0;

      for (const match of feedMatches) {
        const officialCode = String(match.matchNumStr ?? "");
        const entry = entryByCode.get(officialCode);
        if (!entry) { skippedNoEntry++; continue; }
        matchedOfficialEntries++;
        const binding = { ...entry, matchId: entry.matchId !== null && existingMatches.has(entry.matchId) ? entry.matchId : null };
        const relevantItems = (match.oddsList ?? []).filter((item) => item.poolCode === "HAD" || item.poolCode === "HHAD");
        const snapshots = this.adapter.adapt(match, binding, capturedAt);
        skippedInvalid += Math.max(0, relevantItems.length - snapshots.length);

        const results = await this.prisma.$transaction(async (tx) => {
          const writes = [];
          for (const snapshot of snapshots) writes.push(await this.writeSnapshot(tx, snapshot, definitions.get(snapshot.marketKey)!));
          const aggregateHash = this.sha256(writes.map((write) => `${write.identityHash}:${write.payloadHash}`).sort().join("|"));
          const sourceTimes = snapshots.flatMap((snapshot) => snapshot.sourceUpdatedAt ? [new Date(snapshot.sourceUpdatedAt)] : []);
          const lastSourceUpdatedAt = sourceTimes.sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
          await tx.oddsSyncCursorV2.upsert({
            where: { provider_phase_subjectKey: { provider: "SPORTTERY", phase: OddsV2Phase.PRE_MATCH, subjectKey: `OFFICIAL_ENTRY:${entry.id}` } },
            create: {
              provider: "SPORTTERY", phase: OddsV2Phase.PRE_MATCH, subjectKey: `OFFICIAL_ENTRY:${entry.id}`,
              officialMarketEntryId: entry.id, lastRequestedAt: new Date(), lastSuccessfulAt: new Date(),
              lastSourceUpdatedAt, lastPayloadHash: snapshots.length ? aggregateHash : null,
              lastResult: snapshots.length ? "SUCCESS" : "NO_VALID_ODDS",
            },
            update: {
              officialMarketEntryId: entry.id, lastRequestedAt: new Date(), lastSuccessfulAt: new Date(),
              lastSourceUpdatedAt, lastPayloadHash: snapshots.length ? aggregateHash : null,
              lastResult: snapshots.length ? "SUCCESS" : "NO_VALID_ODDS",
            },
          });
          return writes;
        });
        for (const result of results) {
          if (result.created) { createdSnapshots++; createdSelections += result.selectionCount; }
          else unchangedSnapshots++;
          updatedLatest++;
        }
      }

      const status = feedMatches.length > 0 && matchedOfficialEntries === 0
        ? "UNMATCHED_OFFICIAL_ENTRY"
        : skippedNoEntry > 0 || skippedInvalid > 0 ? "PARTIAL" : "SUCCESS";
      const rawCoverage = Object.fromEntries(SPORTTERY_POOLS.map((poolCode) => {
        const sourceRows = feedMatches.reduce((count, match) => count + (match.oddsList ?? []).filter((item) => item.poolCode === poolCode).length, 0);
        const availableMatches = this.availability(feedMatches, poolCode);
        return [poolCode, { sourceRows, availableMatches, status: availableMatches > 0 ? "SOURCE_AVAILABLE" : "SOURCE_NOT_AVAILABLE" }];
      }));
      return {
        businessDate,
        mode: options.localReplay ? "LOCAL_ODDS_REPLAY" : "NETWORK_CAPTURE",
        externalRequests: options.localReplay ? 0 : undefined,
        rawSnapshotId: source.id.toString(),
        payloadHash: source.payloadHash,
        sourceSnapshotId: source.id.toString(),
        sourceSnapshotFetchedAt: source.fetchedAt.toISOString(),
        officialFeedMatches: feedMatches.length,
        matchedOfficialEntries,
        hadAvailable: this.availability(feedMatches, "HAD"),
        hhadAvailable: this.availability(feedMatches, "HHAD"),
        crsAvailable: this.availability(feedMatches, "CRS"),
        ttgAvailable: this.availability(feedMatches, "TTG"),
        hafuAvailable: this.availability(feedMatches, "HAFU"),
        rawCoverage,
        perMatchCoverage: feedMatches.map((match) => ({
          officialCode: String(match.matchNumStr ?? ""),
          home: String(match.homeTeamAllName ?? ""),
          away: String(match.awayTeamAllName ?? ""),
          ...Object.fromEntries(SPORTTERY_POOLS.map((poolCode) => [poolCode, (match.oddsList ?? []).some((item) => item.poolCode === poolCode && this.adapter.hasAvailable(item)) ? "YES" : "NO"])),
        })),
        createdSnapshots,
        unchangedSnapshots,
        createdSelections,
        updatedLatest,
        skippedInvalid,
        skippedNoEntry,
        status,
        writeDatabase: true,
      };
    } finally { this.syncing = false; }
  }

  private async writeSnapshot(tx: Prisma.TransactionClient, snapshot: OddsSnapshotV2Dto, marketDefinitionId: bigint) {
    const identityHash = this.sha256(snapshot.identityKey);
    const current = await tx.oddsLatestV2.findUnique({ where: { identityHash } });
    const sourceUpdatedAt = snapshot.sourceUpdatedAt ? new Date(snapshot.sourceUpdatedAt) : null;
    if (current?.payloadHash === snapshot.payloadHash) {
      await tx.oddsLatestV2.update({
        where: { identityHash },
        data: { lastSeenAt: new Date(snapshot.capturedAt), sourceUpdatedAt, payloadHash: snapshot.payloadHash },
      });
      return { created: false, selectionCount: 0, identityHash, payloadHash: snapshot.payloadHash };
    }

    const created = await tx.oddsSnapshotV2.create({
      data: {
        matchId: snapshot.matchId,
        officialMarketEntryId: snapshot.officialMarketEntryId,
        fixtureId: snapshot.fixtureId,
        sourceType: OddsV2SourceType.SPORTTERY,
        provider: "SPORTTERY",
        phase: OddsV2Phase.PRE_MATCH,
        bookmakerId: null,
        marketDefinitionId,
        marketKey: snapshot.marketKey,
        providerMarketId: snapshot.providerMarketId,
        providerMarketName: snapshot.providerMarketName,
        lineValue: snapshot.lineValue,
        lineRaw: snapshot.lineRaw,
        lineKey: snapshot.lineKey,
        identityHash,
        capturedAt: new Date(snapshot.capturedAt),
        sourceUpdatedAt,
        freshnessThresholdSecs: snapshot.freshnessThresholdSeconds,
        payloadHash: snapshot.payloadHash,
        selections: {
          create: snapshot.selections.map((selection) => ({
            selectionKey: selection.selectionKey,
            selectionLabel: selection.selectionLabel,
            odds: selection.odds,
            handicap: selection.handicap,
            main: selection.main,
            suspended: selection.suspended,
          })),
        },
      },
    });
    await tx.oddsLatestV2.upsert({
      where: { identityHash },
      create: { identityHash, snapshotId: created.id, lastSeenAt: new Date(snapshot.capturedAt), sourceUpdatedAt, payloadHash: snapshot.payloadHash },
      update: { snapshotId: created.id, lastSeenAt: new Date(snapshot.capturedAt), sourceUpdatedAt, payloadHash: snapshot.payloadHash },
    });
    return { created: true, selectionCount: snapshot.selections.length, identityHash, payloadHash: snapshot.payloadHash };
  }

  private async marketDefinitions() {
    const definitions = new Map<string, bigint>();
    for (const marketKey of ["SPORTTERY_HAD", "SPORTTERY_HHAD"]) {
      const row = await this.prisma.oddsMarketDefinitionV2.upsert({
        where: { provider_sourceType_phase_externalMarketId: { provider: "SPORTTERY", sourceType: OddsV2SourceType.SPORTTERY, phase: OddsV2Phase.PRE_MATCH, externalMarketId: marketKey.replace("SPORTTERY_", "") } },
        create: { provider: "SPORTTERY", sourceType: OddsV2SourceType.SPORTTERY, phase: OddsV2Phase.PRE_MATCH, externalMarketId: marketKey.replace("SPORTTERY_", ""), externalName: marketKey.replace("SPORTTERY_", ""), marketKey },
        update: { externalName: marketKey.replace("SPORTTERY_", ""), marketKey, active: true },
      });
      definitions.set(marketKey, row.id);
    }
    return definitions;
  }

  private availability(matches: SportteryOddsMatch[], poolCode: string) {
    return matches.filter((match) => (match.oddsList ?? []).some((item) => item.poolCode === poolCode && this.adapter.hasAvailable(item))).length;
  }

  private sha256(value: string) {
    return createHash("sha256").update(value).digest("hex");
  }

  private emptyResult(businessDate: string, status: "SOURCE_NO_DATA" | "SOURCE_PARSE_ERROR", fetchedAt?: Date) {
    return {
      businessDate, sourceSnapshotFetchedAt: fetchedAt?.toISOString() ?? null, officialFeedMatches: 0,
      matchedOfficialEntries: 0, hadAvailable: 0, hhadAvailable: 0, createdSnapshots: 0,
      crsAvailable: 0, ttgAvailable: 0, hafuAvailable: 0,
      rawCoverage: Object.fromEntries(SPORTTERY_POOLS.map((poolCode) => [poolCode, { sourceRows: 0, availableMatches: 0, status: "SOURCE_NOT_AVAILABLE" }])),
      perMatchCoverage: [],
      unchangedSnapshots: 0, createdSelections: 0, updatedLatest: 0, skippedInvalid: 0,
      skippedNoEntry: 0, status, writeDatabase: true,
    };
  }
}
