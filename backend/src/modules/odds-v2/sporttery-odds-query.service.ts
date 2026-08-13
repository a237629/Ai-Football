import { BadRequestException, Injectable } from "@nestjs/common";
import { OddsV2Phase, OddsV2SourceType } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { freshness } from "./adapters/odds-v2-adapter.utils";

type HistoryQuery = { marketKey?: string; lineKey?: string; from?: string; to?: string; page?: string; pageSize?: string };
const SPORTTERY_MARKETS = ["SPORTTERY_HAD", "SPORTTERY_HHAD", "SPORTTERY_CRS", "SPORTTERY_TTG", "SPORTTERY_HAFU"];

@Injectable()
export class SportteryOddsQueryService {
  constructor(private readonly prisma: PrismaService) {}

  async latest(matchId: number) {
    const entries = await this.prisma.officialMarketEntry.findMany({
      where: { marketType: "JINGCAI", matchId },
      select: { id: true, officialCode: true, businessDate: true },
      orderBy: { businessDate: "desc" },
    });
    if (entries.length === 0) return { status: "NO_SPORTTERY_ODDS", matchId, snapshots: [] };
    const entryById = new Map(entries.map((entry) => [entry.id, entry]));
    const latest = await this.prisma.oddsLatestV2.findMany({
      where: {
        snapshot: {
          officialMarketEntryId: { in: entries.map((entry) => entry.id) },
          sourceType: OddsV2SourceType.SPORTTERY,
          provider: "SPORTTERY",
          phase: OddsV2Phase.PRE_MATCH,
          marketKey: { in: SPORTTERY_MARKETS },
        },
      },
      include: { snapshot: { include: { selections: { orderBy: { selectionKey: "asc" } } } } },
      orderBy: { identityHash: "asc" },
    });
    if (latest.length === 0) return { status: "NO_ODDS_DATA", matchId, officialEntries: entries, snapshots: [] };
    return {
      status: "OK",
      matchId,
      sourceType: "SPORTTERY",
      provider: "SPORTTERY",
      phase: "PRE_MATCH",
      isSourceOpening: false,
      openingLabel: "FIRST_CAPTURED",
      snapshots: latest.map((row) => this.dto(row.snapshot, entryById.get(row.snapshot.officialMarketEntryId!)!, row.lastSeenAt)),
    };
  }

  async history(matchId: number, query: HistoryQuery) {
    const marketKey = query.marketKey;
    if (!marketKey || !SPORTTERY_MARKETS.includes(marketKey)) throw new BadRequestException(`marketKey must be one of ${SPORTTERY_MARKETS.join(", ")}`);
    const lineKey = query.lineKey?.trim();
    if (!lineKey) throw new BadRequestException("lineKey is required");
    const from = this.date(query.from, "from");
    const to = this.date(query.to, "to");
    if (from && to && from >= to) throw new BadRequestException("from must be before to");
    const page = this.integer(query.page, 1, 1, 100_000, "page");
    const pageSize = this.integer(query.pageSize, 20, 1, 100, "pageSize");
    const entries = await this.prisma.officialMarketEntry.findMany({ where: { marketType: "JINGCAI", matchId }, select: { id: true, officialCode: true, businessDate: true } });
    if (entries.length === 0) return { status: "NO_SPORTTERY_ODDS", matchId, page, pageSize, total: 0, snapshots: [] };
    const entryById = new Map(entries.map((entry) => [entry.id, entry]));
    const where = {
      matchId,
      officialMarketEntryId: { in: entries.map((entry) => entry.id) },
      sourceType: OddsV2SourceType.SPORTTERY,
      provider: "SPORTTERY",
      phase: OddsV2Phase.PRE_MATCH,
      marketKey,
      lineKey,
      ...(from || to ? { capturedAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } } : {}),
    };
    const [total, snapshots] = await this.prisma.$transaction([
      this.prisma.oddsSnapshotV2.count({ where }),
      this.prisma.oddsSnapshotV2.findMany({ where, include: { selections: { orderBy: { selectionKey: "asc" } } }, orderBy: { capturedAt: "asc" }, skip: (page - 1) * pageSize, take: pageSize }),
    ]);
    return {
      status: total > 0 ? "OK" : "NO_ODDS_DATA",
      matchId, marketKey, lineKey, page, pageSize, total,
      isSourceOpening: false,
      openingLabel: "FIRST_CAPTURED",
      snapshots: snapshots.map((snapshot) => this.dto(snapshot, entryById.get(snapshot.officialMarketEntryId!)!, snapshot.capturedAt)),
    };
  }

  private dto(snapshot: { id: bigint; officialMarketEntryId: number | null; marketKey: string; lineKey: string; lineValue: unknown; lineRaw: string | null; capturedAt: Date; sourceUpdatedAt: Date | null; freshnessThresholdSecs: number; selections: Array<{ selectionKey: string; selectionLabel: string; odds: unknown; handicap: string | null; main: boolean | null; suspended: boolean | null }> }, entry: { officialCode: string; businessDate: string }, lastSeenAt: Date) {
    const sourceUpdatedAt = snapshot.sourceUpdatedAt?.toISOString() ?? null;
    const capturedAt = snapshot.capturedAt.toISOString();
    return {
      snapshotId: snapshot.id.toString(),
      officialMarketEntryId: snapshot.officialMarketEntryId,
      officialCode: entry.officialCode,
      businessDate: entry.businessDate,
      marketKey: snapshot.marketKey,
      lineKey: snapshot.lineKey,
      lineValue: snapshot.lineValue === null ? null : Number(snapshot.lineValue),
      lineRaw: snapshot.lineRaw,
      capturedAt,
      lastSeenAt: lastSeenAt.toISOString(),
      sourceUpdatedAt,
      sourceUpdateKnown: sourceUpdatedAt !== null,
      ...freshness(capturedAt, sourceUpdatedAt, "PRE_MATCH", snapshot.freshnessThresholdSecs),
      isSourceOpening: false,
      openingLabel: "FIRST_CAPTURED",
      selections: snapshot.selections.map((selection) => ({
        selectionKey: selection.selectionKey,
        selectionLabel: selection.selectionLabel,
        odds: selection.odds === null ? null : Number(selection.odds),
        handicap: selection.handicap,
        main: selection.main,
        suspended: selection.suspended,
      })),
    };
  }

  private date(value: string | undefined, name: string) {
    if (!value) return null;
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) throw new BadRequestException(`${name} must be an ISO date`);
    return parsed;
  }

  private integer(value: string | undefined, fallback: number, min: number, max: number, name: string) {
    if (value === undefined) return fallback;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < min || parsed > max) throw new BadRequestException(`${name} must be an integer from ${min} to ${max}`);
    return parsed;
  }
}
