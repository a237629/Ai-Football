import { BadRequestException, Injectable } from "@nestjs/common";
import { OddsV2Phase, OddsV2SourceType, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { freshness, slug } from "./adapters/odds-v2-adapter.utils";

type LatestQuery = { sourceType?: string; phase?: string; bookmaker?: string; marketKey?: string };
type HistoryQuery = LatestQuery & { provider?: string; selectionKey?: string; lineKey?: string; from?: string; to?: string; page?: string; pageSize?: string };

@Injectable()
export class BookmakerOddsQueryService {
  constructor(private readonly prisma: PrismaService) {}

  async latest(matchId: number, query: LatestQuery) {
    this.bookmakerScope(query.sourceType, query.phase);
    const latest = await this.prisma.oddsLatestV2.findMany({
      where: { snapshot: {
        matchId, sourceType: OddsV2SourceType.BOOKMAKER, phase: OddsV2Phase.PRE_MATCH,
        ...(query.marketKey ? { marketKey: query.marketKey } : {}),
        ...(query.bookmaker ? { bookmaker: this.bookmakerWhere(query.bookmaker) } : {}),
      } },
      include: { snapshot: { include: { bookmaker: true, selections: { orderBy: { selectionKey: "asc" } } } } },
      orderBy: { identityHash: "asc" },
    });
    return {
      status: latest.length ? "OK" : "NO_ODDS_DATA", matchId,
      sourceType: "BOOKMAKER", phase: "PRE_MATCH", legacyFallback: false,
      snapshots: latest.map((row) => this.dto(row.snapshot, row.lastSeenAt)),
    };
  }

  async history(matchId: number, query: HistoryQuery) {
    this.bookmakerScope(query.sourceType, query.phase);
    const required = ["provider", "phase", "bookmaker", "marketKey", "selectionKey", "lineKey", "from", "to"] as const;
    for (const key of required) if (!query[key]?.trim()) throw new BadRequestException(`${key} is required`);
    if (query.provider !== "API_FOOTBALL") throw new BadRequestException("provider must be API_FOOTBALL");
    const from = this.date(query.from!, "from");
    const to = this.date(query.to!, "to");
    if (from >= to) throw new BadRequestException("from must be before to");
    const page = this.integer(query.page, 1, 1, 100_000, "page");
    const pageSize = this.integer(query.pageSize, 20, 1, 100, "pageSize");
    const where: Prisma.OddsSnapshotV2WhereInput = {
      matchId, sourceType: OddsV2SourceType.BOOKMAKER, phase: OddsV2Phase.PRE_MATCH,
      provider: query.provider, bookmaker: this.bookmakerWhere(query.bookmaker!),
      marketKey: query.marketKey, lineKey: query.lineKey,
      capturedAt: { gte: from, lt: to }, selections: { some: { selectionKey: query.selectionKey } },
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.oddsSnapshotV2.count({ where }),
      this.prisma.oddsSnapshotV2.findMany({
        where, include: { bookmaker: true, selections: { where: { selectionKey: query.selectionKey } } },
        orderBy: { capturedAt: "asc" }, skip: (page - 1) * pageSize, take: pageSize,
      }),
    ]);
    return {
      status: total ? "OK" : "NO_ODDS_DATA", matchId, provider: query.provider,
      sourceType: "BOOKMAKER", phase: "PRE_MATCH", bookmaker: query.bookmaker,
      marketKey: query.marketKey, selectionKey: query.selectionKey, lineKey: query.lineKey,
      from: from.toISOString(), to: to.toISOString(), page, pageSize, total, legacyFallback: false,
      snapshots: rows.map((row) => this.dto(row, row.capturedAt)),
    };
  }

  private dto(snapshot: any, lastSeenAt: Date) {
    const capturedAt = snapshot.capturedAt.toISOString();
    const sourceUpdatedAt = snapshot.sourceUpdatedAt?.toISOString() ?? null;
    return {
      snapshotId: snapshot.id.toString(), matchId: snapshot.matchId, fixtureId: snapshot.fixtureId,
      provider: snapshot.provider, sourceType: snapshot.sourceType, phase: snapshot.phase,
      bookmaker: snapshot.bookmaker ? { id: snapshot.bookmaker.id.toString(), externalBookmakerId: snapshot.bookmaker.externalBookmakerId, name: snapshot.bookmaker.name, normalizedName: snapshot.bookmaker.normalizedName } : null,
      marketKey: snapshot.marketKey, providerMarketId: snapshot.providerMarketId, providerMarketName: snapshot.providerMarketName,
      lineKey: snapshot.lineKey, lineValue: snapshot.lineValue === null ? null : Number(snapshot.lineValue), lineRaw: snapshot.lineRaw,
      capturedAt, lastSeenAt: lastSeenAt.toISOString(), sourceUpdatedAt, sourceUpdateKnown: sourceUpdatedAt !== null,
      ...freshness(capturedAt, sourceUpdatedAt, "PRE_MATCH", snapshot.freshnessThresholdSecs),
      selections: snapshot.selections.map((selection: any) => ({ selectionKey: selection.selectionKey, selectionLabel: selection.selectionLabel, odds: selection.odds === null ? null : Number(selection.odds), handicap: selection.handicap, main: selection.main, suspended: selection.suspended })),
    };
  }

  private bookmakerScope(sourceType?: string, phase?: string) {
    if (sourceType && sourceType !== "BOOKMAKER") throw new BadRequestException("sourceType must be BOOKMAKER");
    if (phase && phase !== "PRE_MATCH") throw new BadRequestException("phase must be PRE_MATCH");
  }

  private bookmakerWhere(value: string): Prisma.BookmakerV2WhereInput {
    return { provider: "API_FOOTBALL", OR: [{ externalBookmakerId: value }, { name: { equals: value, mode: "insensitive" } }, { normalizedName: slug(value) }] };
  }

  private date(value: string, name: string) {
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
