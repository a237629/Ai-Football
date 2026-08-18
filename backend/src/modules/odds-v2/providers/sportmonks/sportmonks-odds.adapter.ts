import { Injectable } from "@nestjs/common";
import { CanonicalMarketKey, OddsPhase, OddsSourceType, type OddsSelectionV2Dto, type OddsSnapshotV2Dto } from "../../contracts/odds-v2.contract";
import { identityKey, isoOrNull, normalizeLine, nullableNumber, payloadHash, slug, snapshotWithFreshness } from "../../adapters/odds-v2-adapter.utils";
import type { SportmonksPremiumOdd } from "./sportmonks-audit.types";

@Injectable()
export class SportmonksOddsAdapter {
  adapt(rows: SportmonksPremiumOdd[], matchId: number, fixtureId: string, phase: OddsPhase, capturedAt = new Date().toISOString()): OddsSnapshotV2Dto[] {
    const groups = new Map<string, { row: SportmonksPremiumOdd; line: ReturnType<typeof normalizeLine>; rows: SportmonksPremiumOdd[] }>();
    for (const row of rows) {
      if (row.bookmaker_id === undefined || row.market_id === undefined) continue;
      const marketKey = this.marketKey(row);
      const line = normalizeLine(row.handicap ?? row.total);
      const key = identityKey([row.bookmaker_id, marketKey, line.lineKey]);
      const group = groups.get(key) ?? { row, line, rows: [] };
      group.rows.push(row);
      groups.set(key, group);
    }

    return [...groups.values()].flatMap(({ row, line, rows: selectionsRaw }) => {
      const bookmakerId = String(row.bookmaker_id);
      const bookmakerName = row.bookmaker?.name ?? `SPORTMONKS_BOOKMAKER_${bookmakerId}`;
      const marketKey = this.marketKey(row);
      const selections = selectionsRaw.map((selection) => this.selection(selection, marketKey));
      if (!selections.some((selection) => selection.odds !== null)) return [];
      const sourceUpdatedAt = this.sourceTime(row.latest_bookmaker_update) ?? isoOrNull(row.updated_at);
      return [snapshotWithFreshness({
        identityKey: identityKey([OddsSourceType.BOOKMAKER, "SPORTMONKS", phase, matchId, bookmakerId, marketKey, line.lineKey]),
        matchId,
        officialMarketEntryId: null,
        fixtureId,
        sourceType: OddsSourceType.BOOKMAKER,
        provider: "SPORTMONKS",
        phase,
        bookmaker: { provider: "SPORTMONKS", externalBookmakerId: bookmakerId, name: bookmakerName, normalizedName: slug(bookmakerName) },
        marketKey,
        providerMarketId: String(row.market_id),
        providerMarketName: row.market?.name ?? row.market_description ?? row.name ?? "UNKNOWN",
        ...line,
        capturedAt,
        sourceUpdatedAt,
        payloadHash: payloadHash(selectionsRaw),
        selections,
      })];
    });
  }

  private marketKey(row: SportmonksPremiumOdd): string {
    const name = row.market?.name ?? row.market_description ?? row.name ?? "";
    if (/^(Fulltime Result|Match Winner|3Way Result|1X2)$/i.test(name)) return CanonicalMarketKey.MATCH_WINNER;
    if (/^Asian Handicap$/i.test(name)) return CanonicalMarketKey.ASIAN_HANDICAP;
    if (/^(Goals Over\/Under|Over\/Under|Total Goals)$/i.test(name)) return CanonicalMarketKey.OVER_UNDER;
    return `SPORTMONKS_MARKET_${row.market_id ?? slug(name)}`;
  }

  private selection(row: SportmonksPremiumOdd, marketKey: string): OddsSelectionV2Dto {
    const label = String(row.label ?? row.name ?? "UNKNOWN").trim();
    let selectionKey = slug(label);
    if ([CanonicalMarketKey.MATCH_WINNER, CanonicalMarketKey.ASIAN_HANDICAP].includes(marketKey as CanonicalMarketKey)) {
      if (/^(home|1)$/i.test(label)) selectionKey = "HOME";
      else if (/^(draw|x)$/i.test(label)) selectionKey = "DRAW";
      else if (/^(away|2)$/i.test(label)) selectionKey = "AWAY";
    } else if (marketKey === CanonicalMarketKey.OVER_UNDER) {
      if (/^over\b/i.test(label)) selectionKey = "OVER";
      else if (/^under\b/i.test(label)) selectionKey = "UNDER";
    }
    return {
      selectionKey,
      selectionLabel: label,
      odds: nullableNumber(row.value),
      handicap: row.handicap === null || row.handicap === undefined ? null : String(row.handicap),
      main: null,
      suspended: row.stopped === undefined ? null : Boolean(row.stopped),
    };
  }

  private sourceTime(value: string | undefined) {
    if (!value) return null;
    // Sportmonks documents latest_bookmaker_update as UTC, while examples omit the zone suffix.
    const explicitUtc = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(value) ? `${value.replace(" ", "T")}Z` : value;
    return isoOrNull(explicitUtc);
  }
}
