import { Injectable } from "@nestjs/common";
import { appendFile, mkdir } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { PrismaService } from "../../prisma/prisma.service";
import { normalizeTeamName } from "../team-identity/team-name-normalizer";

export type OverlapEntry = {
  id: number;
  businessDate: string;
  marketType: string;
  officialCode: string;
  leagueName: string;
  homeTeamName: string;
  awayTeamName: string;
  kickoffTime: Date;
  matchId: number | null;
  matchedFixtureId: string | null;
  externalFixtureId: string | null;
  aggregateId?: bigint | null;
};

export type OverlapMatch = {
  id: number;
  homeTeamId: number;
  awayTeamId: number;
  matchTimeUTC: Date;
  leagueId?: number | null;
  competitionId?: number | null;
  dataSources: Array<{ providerName: string; externalId: string }>;
};

export type ResolvedEntry<E extends OverlapEntry, M extends OverlapMatch> = {
  entry: E;
  match: M | null;
  fixtureId: string | null;
  canonicalHomeTeamId: number | null;
  canonicalAwayTeamId: number | null;
  canonicalLeagueId: number | null;
  competitionStage: string | null;
};

@Injectable()
export class OfficialMarketOverlapResolver {
  constructor(private readonly prisma: PrismaService) {}

  async resolve<E extends OverlapEntry, M extends OverlapMatch>(entries: E[], matches: M[], businessDate: string) {
    const [assets, leagues] = await Promise.all([
      this.prisma.officialTeamAsset.findMany({ where: { businessDate, status: "REAL" } }),
      this.prisma.officialLeagueIdentity.findMany({ where: { verified: true } }),
    ]);
    const assetMap = new Map(assets.map((asset) => [this.assetKey(asset.officialName, asset.leagueName), asset]));
    const leagueMap = new Map(leagues.map((league) => [normalizeTeamName(league.officialLeagueName), league]));
    const matchMap = new Map(matches.map((match) => [match.id, match]));
    return entries.map((entry): ResolvedEntry<E, M> => {
      const home = assetMap.get(this.assetKey(entry.homeTeamName, entry.leagueName));
      const away = assetMap.get(this.assetKey(entry.awayTeamName, entry.leagueName));
      const league = leagueMap.get(normalizeTeamName(entry.leagueName));
      const candidate = entry.matchId == null ? null : matchMap.get(entry.matchId) ?? null;
      const canonicalHomeTeamId = home?.canonicalTeamId ?? null;
      const canonicalAwayTeamId = away?.canonicalTeamId ?? null;
      const match = candidate && this.matchCompatible(candidate, canonicalHomeTeamId, canonicalAwayTeamId) ? candidate : null;
      const staleMatchReference = Boolean(candidate && !match);
      return {
        entry,
        match,
        fixtureId: this.fixtureId(entry, match, staleMatchReference),
        canonicalHomeTeamId,
        canonicalAwayTeamId,
        canonicalLeagueId: league?.canonicalLeagueId ?? league?.providerLeagueId ?? match?.leagueId ?? match?.competitionId ?? null,
        competitionStage: league?.competitionStage ?? null,
      };
    });
  }

  same<E extends OverlapEntry, M extends OverlapMatch>(left: ResolvedEntry<E, M>, right: ResolvedEntry<E, M>) {
    if (left.entry.businessDate !== right.entry.businessDate) return false;
    if (this.canonicalConflict(left, right)) return false;
    if (left.fixtureId && right.fixtureId && left.fixtureId === right.fixtureId) return true;
    if (left.match && right.match && left.match.id === right.match.id) return true;
    if (!this.sameKickoff(left.entry.kickoffTime, right.entry.kickoffTime)) return false;
    const sameCanonicalTeams = left.canonicalHomeTeamId != null && left.canonicalAwayTeamId != null
      && left.canonicalHomeTeamId === right.canonicalHomeTeamId && left.canonicalAwayTeamId === right.canonicalAwayTeamId;
    if (sameCanonicalTeams) return true;
    return false;
  }

  async persistGroup<E extends OverlapEntry, M extends OverlapMatch>(resolved: Array<ResolvedEntry<E, M>>, businessDate: string) {
    const first = resolved[0];
    const primaryMatch = resolved.flatMap((item) => item.match ? [item.match] : []).sort((a, b) => a.id - b.id)[0] ?? null;
    const identityKey = this.identityKey(resolved, businessDate);
    const existingIds = resolved.flatMap((item) => item.entry.aggregateId != null ? [item.entry.aggregateId] : []).sort((a, b) => Number(a - b));
    const data = {
      businessDate,
      canonicalHomeTeamId: first.canonicalHomeTeamId,
      canonicalAwayTeamId: first.canonicalAwayTeamId,
      canonicalLeagueId: first.canonicalLeagueId,
      competitionStage: first.competitionStage,
      kickoffAnchor: new Date(Math.min(...resolved.map((item) => item.entry.kickoffTime.getTime()))),
      primaryMatchId: primaryMatch?.id ?? null,
    };
    const aggregate = existingIds.length
      ? await this.prisma.officialMatchAggregate.update({ where: { id: existingIds[0] }, data })
      : await this.prisma.officialMatchAggregate.upsert({ where: { identityKey }, update: data, create: { identityKey, ...data } });
    await this.prisma.officialMarketEntry.updateMany({ where: { id: { in: resolved.map((item) => item.entry.id) } }, data: { aggregateId: aggregate.id } });
    return aggregate;
  }

  publicDetailId(aggregateId: bigint) { return -(100_000_000 + Number(aggregateId)); }
  aggregateIdFromPublicDetailId(detailId: number) { return detailId <= -100_000_001 ? BigInt(Math.abs(detailId) - 100_000_000) : null; }

  async audit(businessDate: string, groups: Array<{ aggregateId: bigint; entries: OverlapEntry[]; reason: string }>, originalCount: number) {
    const root = basename(process.cwd()).toLowerCase() === "backend" ? resolve(process.cwd(), "..") : process.cwd();
    const dir = resolve(root, "logs", "phase8.2.10");
    await mkdir(dir, { recursive: true });
    const payload = {
      timestamp: new Date().toISOString(), businessDate, originalCount, afterMergeCount: groups.length,
      removedDuplicates: originalCount - groups.length,
      overlaps: groups.filter((group) => group.entries.some((entry) => entry.marketType === "JINGCAI") && group.entries.some((entry) => entry.marketType === "BEIDAN")).map((group) => ({
        aggregateId: group.aggregateId.toString(), reason: group.reason,
        entries: group.entries.map((entry) => ({ id: entry.id, marketType: entry.marketType, officialCode: entry.officialCode, home: entry.homeTeamName, away: entry.awayTeamName, kickoffTime: entry.kickoffTime.toISOString() })),
      })),
    };
    await appendFile(resolve(dir, "lottery-overlap.log"), `${JSON.stringify(payload)}\n`, "utf8");
  }

  private matchCompatible(match: OverlapMatch, home: number | null, away: number | null) {
    return (home == null || match.homeTeamId === home) && (away == null || match.awayTeamId === away);
  }
  private canonicalConflict<E extends OverlapEntry, M extends OverlapMatch>(a: ResolvedEntry<E, M>, b: ResolvedEntry<E, M>) {
    return (a.canonicalHomeTeamId != null && b.canonicalHomeTeamId != null && a.canonicalHomeTeamId !== b.canonicalHomeTeamId)
      || (a.canonicalAwayTeamId != null && b.canonicalAwayTeamId != null && a.canonicalAwayTeamId !== b.canonicalAwayTeamId);
  }
  private fixtureId(entry: OverlapEntry, match: OverlapMatch | null, staleMatchReference = false) {
    return (staleMatchReference ? entry.externalFixtureId : entry.matchedFixtureId ?? entry.externalFixtureId)
      ?? match?.dataSources.find((source) => /api.?football/i.test(source.providerName))?.externalId
      ?? match?.dataSources.find((source) => !/mock/i.test(source.providerName))?.externalId ?? null;
  }
  private sameKickoff(a: Date, b: Date) { return Math.abs(a.getTime() - b.getTime()) <= 10 * 60_000; }
  private assetKey(name: string, league: string) { return `${normalizeTeamName(name)}::${normalizeTeamName(league)}`; }
  private identityKey<E extends OverlapEntry, M extends OverlapMatch>(items: Array<ResolvedEntry<E, M>>, businessDate: string) {
    const first = items[0];
    const bucket = Math.round(first.entry.kickoffTime.getTime() / (30 * 60_000)) * 30 * 60_000;
    if (first.canonicalHomeTeamId != null && first.canonicalAwayTeamId != null) return `v1:${businessDate}:teams:${first.canonicalHomeTeamId}:${first.canonicalAwayTeamId}:${new Date(bucket).toISOString()}`;
    const fixture = items.map((item) => item.fixtureId).find(Boolean);
    if (fixture) return `v1:${businessDate}:fixture:${fixture}`;
    const match = items.map((item) => item.match?.id).find((id) => id != null);
    if (match != null) return `v1:${businessDate}:match:${match}`;
    return `v1:${businessDate}:official:${first.entry.marketType}:${first.entry.id}`;
  }
}
