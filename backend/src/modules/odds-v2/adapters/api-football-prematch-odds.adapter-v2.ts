import { Injectable } from "@nestjs/common";
import { CanonicalMarketKey, OddsPhase, OddsSourceType, type OddsSelectionV2Dto, type OddsSnapshotV2Dto } from "../contracts/odds-v2.contract";
import { extractLine, identityKey, isoOrNull, nullableNumber, payloadHash, slug, snapshotWithFreshness } from "./odds-v2-adapter.utils";

type ApiValue = { value?: string; odd?: string | number; handicap?: string | number; main?: boolean; suspended?: boolean };
type ApiBet = { id?: string | number; name?: string; values?: ApiValue[] };
type ApiBookmaker = { id?: string | number; name?: string; update?: string; bets?: ApiBet[] };
export type ApiFootballPreMatchOddsRaw = { fixture?: { id?: string | number }; update?: string; bookmakers?: ApiBookmaker[] };

@Injectable()
export class ApiFootballPreMatchOddsAdapterV2 {
  adapt(raw: ApiFootballPreMatchOddsRaw, matchId: number | null, capturedAt: string): OddsSnapshotV2Dto[] {
    const fixtureId = raw.fixture?.id === undefined ? null : String(raw.fixture.id);
    const subjectIdentity = matchId ?? (fixtureId ? `FIXTURE:${fixtureId}` : "UNBOUND");
    const snapshots: OddsSnapshotV2Dto[] = [];
    for (const bookmaker of raw.bookmakers ?? []) {
      if (bookmaker.id === undefined || !bookmaker.name) continue;
      const externalBookmakerId = String(bookmaker.id);
      for (const bet of bookmaker.bets ?? []) {
        const marketKey = this.marketKey(bet);
        const byLine = new Map<string, { line: ReturnType<typeof extractLine>; values: ApiValue[] }>();
        for (const value of bet.values ?? []) {
          const line = extractLine(value.value, value.handicap, marketKey);
          const group = byLine.get(line.lineKey) ?? { line, values: [] };
          group.values.push(value);
          byLine.set(line.lineKey, group);
        }
        for (const { line, values } of byLine.values()) {
          const inferredHandicap = line.lineKey === "NO_LINE" || line.lineKey.startsWith("RAW:") ? null : line.lineKey;
          const selections = values.map((value) => this.selection(value, marketKey, inferredHandicap));
          if (!selections.some((selection) => selection.odds !== null)) continue;
          const sourceUpdatedAt = isoOrNull(bookmaker.update ?? raw.update);
          snapshots.push(snapshotWithFreshness({
            identityKey: identityKey([OddsSourceType.BOOKMAKER, "API_FOOTBALL", OddsPhase.PRE_MATCH, subjectIdentity, externalBookmakerId, marketKey, line.lineKey]),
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
            ...line,
            capturedAt,
            sourceUpdatedAt,
            payloadHash: payloadHash({ fixtureId, bookmakerId: bookmaker.id, bet, lineKey: line.lineKey }),
            selections,
          }));
        }
      }
    }
    return snapshots;
  }

  private marketKey(bet: ApiBet): string {
    const name = String(bet.name ?? "");
    if (/^(Match Winner|Fulltime Result|1x2)$/i.test(name)) return CanonicalMarketKey.MATCH_WINNER;
    if (/^Asian Handicap$/i.test(name)) return CanonicalMarketKey.ASIAN_HANDICAP;
    if (/^(Goals Over\/Under|Over\/Under Line)$/i.test(name)) return CanonicalMarketKey.OVER_UNDER;
    if (/^Both Teams (Score|to Score)$/i.test(name)) return CanonicalMarketKey.BOTH_TEAMS_SCORE;
    if (/^Double Chance$/i.test(name)) return CanonicalMarketKey.DOUBLE_CHANCE;
    if (/^(Exact Score|Correct Score|Final Score)$/i.test(name)) return CanonicalMarketKey.CORRECT_SCORE;
    if (/^(Half.?Time.*Full.?Time|HT\/FT)$/i.test(name)) return CanonicalMarketKey.HALF_TIME_FULL_TIME;
    if (/^Handicap Result$/i.test(name)) return CanonicalMarketKey.HANDICAP_RESULT;
    return `API_FOOTBALL_BET_${bet.id ?? slug(name)}`;
  }

  private selection(value: ApiValue, marketKey: string, inferredHandicap: string | null): OddsSelectionV2Dto {
    const label = String(value.value ?? "UNKNOWN").trim();
    let key = slug(label);
    if (marketKey === CanonicalMarketKey.MATCH_WINNER || marketKey === CanonicalMarketKey.ASIAN_HANDICAP || marketKey === CanonicalMarketKey.HANDICAP_RESULT) {
      if (/^(home|1)(\b|$)/i.test(label)) key = "HOME";
      else if (/^(draw|x)(\b|$)/i.test(label)) key = "DRAW";
      else if (/^(away|2)(\b|$)/i.test(label)) key = "AWAY";
    } else if (marketKey === CanonicalMarketKey.OVER_UNDER) {
      if (/^over\b/i.test(label)) key = "OVER";
      else if (/^under\b/i.test(label)) key = "UNDER";
    } else if (marketKey === CanonicalMarketKey.BOTH_TEAMS_SCORE) {
      if (/^yes$/i.test(label)) key = "YES";
      else if (/^no$/i.test(label)) key = "NO";
    } else if (marketKey === CanonicalMarketKey.DOUBLE_CHANCE) {
      const compact = label.toLowerCase().replace(/\s+/g, "");
      if (/home\/draw|1x/.test(compact)) key = "HOME_OR_DRAW";
      else if (/home\/away|12/.test(compact)) key = "HOME_OR_AWAY";
      else if (/draw\/away|x2/.test(compact)) key = "DRAW_OR_AWAY";
    } else if (marketKey === CanonicalMarketKey.CORRECT_SCORE) {
      key = label.replace(/\s+/g, "").replace(":", "-");
    }
    const rawHandicap = value.handicap === undefined ? "" : String(value.handicap).trim();
    const handicap = !rawHandicap || /^(null|undefined|n\/a)$/i.test(rawHandicap) ? inferredHandicap : rawHandicap;
    return { selectionKey: key, selectionLabel: label, odds: nullableNumber(value.odd), handicap, main: typeof value.main === "boolean" ? value.main : null, suspended: typeof value.suspended === "boolean" ? value.suspended : null };
  }
}
