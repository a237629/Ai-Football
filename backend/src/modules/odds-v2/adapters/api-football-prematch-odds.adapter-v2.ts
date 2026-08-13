import { Injectable } from "@nestjs/common";
import { CanonicalMarketKey, OddsPhase, OddsSourceType, type OddsSelectionV2Dto, type OddsSnapshotV2Dto } from "../contracts/odds-v2.contract";
import { canonicalDecimal, identityKey, isoOrNull, normalizeLine, nullableNumber, payloadHash, slug, snapshotWithFreshness } from "./odds-v2-adapter.utils";

type ApiValue = { value?: string; odd?: string | number; handicap?: string | number; main?: boolean; suspended?: boolean };
type ApiBet = { id?: string | number; name?: string; values?: ApiValue[] };
type ApiBookmaker = { id?: string | number; name?: string; update?: string; bets?: ApiBet[] };
export type ApiFootballPreMatchOddsRaw = { fixture?: { id?: string | number }; update?: string; bookmakers?: ApiBookmaker[] };

const BOOKMAKER_WHITELIST = new Set(["BET365", "PINNACLE", "SBO", "BETFAIR"]);
const MARKET_SELECTIONS: Record<string, string[]> = {
  [CanonicalMarketKey.MATCH_WINNER]: ["HOME", "DRAW", "AWAY"],
  [CanonicalMarketKey.ASIAN_HANDICAP]: ["HOME", "AWAY"],
  [CanonicalMarketKey.OVER_UNDER]: ["OVER", "UNDER"],
};

/** Production PRE_MATCH adapter. Unknown bookmakers and markets are deliberately not guessed. */
@Injectable()
export class ApiFootballPreMatchOddsAdapterV2 {
  adapt(raw: ApiFootballPreMatchOddsRaw, matchId: number | null, capturedAt: string): OddsSnapshotV2Dto[] {
    const fixtureId = raw.fixture?.id === undefined ? null : String(raw.fixture.id);
    const subjectIdentity = matchId ?? (fixtureId ? `FIXTURE:${fixtureId}` : "UNBOUND");
    const snapshots: OddsSnapshotV2Dto[] = [];
    for (const bookmaker of raw.bookmakers ?? []) {
      if (bookmaker.id === undefined || !bookmaker.name || !BOOKMAKER_WHITELIST.has(slug(bookmaker.name))) continue;
      const externalBookmakerId = String(bookmaker.id);
      for (const bet of bookmaker.bets ?? []) {
        const marketKey = this.marketKey(bet);
        if (!marketKey) continue;
        const lineGroups = this.lineGroups(bet.values ?? [], marketKey);
        for (const group of this.primaryLines(lineGroups, marketKey)) {
          const selections = this.validSelections(group.values, marketKey, group.line.lineKey);
          if (!selections) continue;
          const sourceUpdatedAt = isoOrNull(bookmaker.update ?? raw.update);
          snapshots.push(snapshotWithFreshness({
            identityKey: identityKey([OddsSourceType.BOOKMAKER, "API_FOOTBALL", OddsPhase.PRE_MATCH, subjectIdentity, externalBookmakerId, marketKey, group.line.lineKey]),
            matchId,
            officialMarketEntryId: null,
            fixtureId,
            sourceType: OddsSourceType.BOOKMAKER,
            provider: "API_FOOTBALL",
            phase: OddsPhase.PRE_MATCH,
            bookmaker: { provider: "API_FOOTBALL", externalBookmakerId, name: bookmaker.name, normalizedName: slug(bookmaker.name) },
            marketKey,
            providerMarketId: bet.id === undefined ? null : String(bet.id),
            providerMarketName: String(bet.name ?? "UNKNOWN"),
            ...group.line,
            capturedAt,
            sourceUpdatedAt,
            payloadHash: payloadHash({ fixtureId, bookmakerId: bookmaker.id, betId: bet.id, marketKey, lineKey: group.line.lineKey, selections }),
            selections,
          }));
        }
      }
    }
    return snapshots;
  }

  private marketKey(bet: ApiBet): CanonicalMarketKey | null {
    const name = String(bet.name ?? "");
    if (/^(Match Winner|Fulltime Result|1x2)$/i.test(name)) return CanonicalMarketKey.MATCH_WINNER;
    if (/^Asian Handicap$/i.test(name)) return CanonicalMarketKey.ASIAN_HANDICAP;
    if (/^(Goals Over\/Under|Over\/Under Line)$/i.test(name)) return CanonicalMarketKey.OVER_UNDER;
    return null;
  }

  private lineGroups(values: ApiValue[], marketKey: string) {
    const groups = new Map<string, { line: ReturnType<typeof normalizeLine>; values: ApiValue[]; explicitlyMain: boolean }>();
    for (const value of values) {
      const line = this.marketLine(value, marketKey);
      const group = groups.get(line.lineKey) ?? { line, values: [], explicitlyMain: false };
      group.values.push(value);
      group.explicitlyMain ||= value.main === true;
      groups.set(line.lineKey, group);
    }
    return [...groups.values()];
  }

  private marketLine(value: ApiValue, marketKey: string) {
    if (marketKey === CanonicalMarketKey.MATCH_WINNER) return normalizeLine(null);
    const parsed = normalizeLine(value.handicap ?? value.value);
    if (marketKey !== CanonicalMarketKey.ASIAN_HANDICAP || parsed.lineValue === null) return parsed;
    const key = this.selectionKey(String(value.value ?? ""), marketKey);
    const homeLine = key === "AWAY" ? -parsed.lineValue : parsed.lineValue;
    return { lineValue: homeLine, lineRaw: canonicalDecimal(homeLine), lineKey: canonicalDecimal(homeLine) };
  }

  /**
   * A unique explicit provider `main` line wins. Without that signal, retain at most
   * two deterministic complete candidates and never label either as an official main line.
   */
  private primaryLines<T extends { line: ReturnType<typeof normalizeLine>; values: ApiValue[]; explicitlyMain: boolean }>(groups: T[], marketKey: string) {
    if (marketKey === CanonicalMarketKey.MATCH_WINNER) return groups.slice(0, 1);
    const complete = groups.filter((group) => this.hasExpectedSelections(group.values, marketKey));
    const explicit = complete.filter((group) => group.explicitlyMain);
    if (explicit.length === 1) return explicit;
    if (complete.length <= 1) return complete;
    return complete.sort((a, b) => {
      const balance = this.balanceScore(a.values) - this.balanceScore(b.values);
      if (balance !== 0) return balance;
      const left = a.line.lineValue ?? Number.POSITIVE_INFINITY;
      const right = b.line.lineValue ?? Number.POSITIVE_INFINITY;
      return Math.abs(left) - Math.abs(right) || left - right || a.line.lineKey.localeCompare(b.line.lineKey);
    }).slice(0, 2);
  }

  private balanceScore(values: ApiValue[]) {
    const odds = values.map((value) => nullableNumber(value.odd)).filter((value): value is number => value !== null && value > 1);
    return odds.length === 2 ? Math.abs(Math.log(odds[0] / odds[1])) : Number.POSITIVE_INFINITY;
  }

  private validSelections(values: ApiValue[], marketKey: string, inferredHandicap: string) {
    const expected = MARKET_SELECTIONS[marketKey];
    const byKey = new Map<string, OddsSelectionV2Dto>();
    for (const value of values) {
      const odds = nullableNumber(value.odd);
      if (odds === null || odds <= 1) continue;
      const key = this.selectionKey(String(value.value ?? ""), marketKey);
      if (!expected.includes(key) || byKey.has(key)) continue;
      const rawHandicap = value.handicap === undefined ? "" : String(value.handicap).trim();
      byKey.set(key, {
        selectionKey: key,
        selectionLabel: String(value.value ?? key).trim(),
        odds,
        handicap: !rawHandicap || /^(null|undefined|n\/a)$/i.test(rawHandicap) ? (inferredHandicap === "NO_LINE" ? null : inferredHandicap) : rawHandicap,
        main: typeof value.main === "boolean" ? value.main : null,
        suspended: typeof value.suspended === "boolean" ? value.suspended : null,
      });
    }
    return expected.every((key) => byKey.has(key)) ? expected.map((key) => byKey.get(key)!) : null;
  }

  private hasExpectedSelections(values: ApiValue[], marketKey: string) {
    const keys = new Set(values.filter((value) => {
      const odds = nullableNumber(value.odd);
      return odds !== null && odds > 1;
    }).map((value) => this.selectionKey(String(value.value ?? ""), marketKey)));
    return MARKET_SELECTIONS[marketKey].every((key) => keys.has(key));
  }

  private selectionKey(label: string, marketKey: string) {
    if (marketKey === CanonicalMarketKey.MATCH_WINNER || marketKey === CanonicalMarketKey.ASIAN_HANDICAP) {
      if (/^(home|1)(\b|$)/i.test(label)) return "HOME";
      if (/^(draw|x)(\b|$)/i.test(label)) return "DRAW";
      if (/^(away|2)(\b|$)/i.test(label)) return "AWAY";
    }
    if (marketKey === CanonicalMarketKey.OVER_UNDER) {
      if (/^over\b/i.test(label)) return "OVER";
      if (/^under\b/i.test(label)) return "UNDER";
    }
    return slug(label);
  }
}
