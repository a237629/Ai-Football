import { Injectable } from "@nestjs/common";
import { appendFile, mkdir } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { OfficialMarketOverlapResolver, type OverlapEntry, type OverlapMatch, type ResolvedEntry } from "./official-market-overlap-resolver.service";

export type AggregatedMatchGroup<E extends OverlapEntry, M extends OverlapMatch> = {
  key: string;
  aggregateId: bigint;
  detailMatchId: number;
  entries: E[];
  matches: M[];
  match: M | null;
  providerFixtureId: string | null;
  resolutionReason: string;
};

@Injectable()
export class MatchAggregationService {
  constructor(private readonly overlap: OfficialMarketOverlapResolver) {}

  async aggregate<E extends OverlapEntry, M extends OverlapMatch>(entries: E[], matches: M[], businessDate: string) {
    const resolved = await this.overlap.resolve(entries, matches, businessDate);
    const parents = resolved.map((_, index) => index);
    const find = (index: number): number => parents[index] === index ? index : (parents[index] = find(parents[index]));
    const union = (a: number, b: number) => { const left = find(a), right = find(b); if (left !== right) parents[right] = left; };
    for (let left = 0; left < resolved.length; left++) for (let right = left + 1; right < resolved.length; right++) {
      if (this.overlap.same(resolved[left], resolved[right])) union(left, right);
    }
    const buckets = new Map<number, Array<ResolvedEntry<E, M>>>();
    resolved.forEach((item, index) => { const root = find(index); buckets.set(root, [...(buckets.get(root) ?? []), item]); });
    const groups: Array<AggregatedMatchGroup<E, M>> = [];
    for (const bucket of buckets.values()) {
      const aggregate = await this.overlap.persistGroup(bucket, businessDate);
      const groupMatches = [...new Map(bucket.flatMap((item) => item.match ? [[item.match.id, item.match] as const] : [])).values()];
      const match = groupMatches.sort((a, b) => a.id - b.id)[0] ?? null;
      const providerFixtureId = bucket.map((item) => item.fixtureId).find(Boolean) ?? null;
      const entriesInGroup = bucket.map((item) => item.entry);
      groups.push({
        key: `aggregate:${aggregate.id.toString()}`, aggregateId: aggregate.id,
        detailMatchId: this.overlap.publicDetailId(aggregate.id),
        entries: entriesInGroup, matches: groupMatches, match, providerFixtureId,
        resolutionReason: this.reason(bucket),
      });
    }
    const result = { groups, originalCount: entries.length, afterMergeCount: groups.length, removedDuplicates: entries.length - groups.length };
    await Promise.all([
      this.audit(businessDate, result.originalCount, result.afterMergeCount, result.removedDuplicates),
      this.overlap.audit(businessDate, groups.map((group) => ({ aggregateId: group.aggregateId, entries: group.entries, reason: group.resolutionReason })), entries.length),
    ]);
    return result;
  }

  aggregateIdFromPublicDetailId(detailId: number) { return this.overlap.aggregateIdFromPublicDetailId(detailId); }

  private reason<E extends OverlapEntry, M extends OverlapMatch>(items: Array<ResolvedEntry<E, M>>) {
    if (items.length < 2) return "SINGLE_OFFICIAL_ENTRY";
    const fixtures = items.map((item) => item.fixtureId).filter(Boolean);
    if (fixtures.length === items.length && new Set(fixtures).size === 1) return "PROVIDER_FIXTURE_ID";
    const matches = items.map((item) => item.match?.id).filter((id) => id != null);
    if (matches.length === items.length && new Set(matches).size === 1) return "EXISTING_AGGREGATED_MATCH";
    return "CANONICAL_TEAMS_BUSINESS_DATE_KICKOFF_TOLERANCE";
  }
  private async audit(businessDate: string, originalCount: number, afterMergeCount: number, removedDuplicates: number) {
    const root = basename(process.cwd()).toLowerCase() === "backend" ? resolve(process.cwd(), "..") : process.cwd();
    await mkdir(resolve(root, "logs"), { recursive: true });
    await appendFile(resolve(root, "logs", "match-deduplicate.log"), `${new Date().toISOString()} businessDate=${businessDate} originalCount=${originalCount} afterMergeCount=${afterMergeCount} removedDuplicates=${removedDuplicates}\n`, "utf8");
  }
}
