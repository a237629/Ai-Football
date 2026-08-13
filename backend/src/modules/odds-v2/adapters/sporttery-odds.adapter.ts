import { Injectable } from "@nestjs/common";
import { CanonicalMarketKey, OddsPhase, OddsSourceType, type OddsSelectionV2Dto, type OddsSnapshotV2Dto } from "../contracts/odds-v2.contract";
import { identityKey, normalizeLine, nullableNumber, payloadHash, snapshotWithFreshness } from "./odds-v2-adapter.utils";

export type SportteryOddsItem = {
  poolCode?: string;
  h?: string;
  d?: string;
  a?: string;
  odds?: string;
  goalLine?: string;
  updateDate?: string;
  updateTime?: string;
};

export type SportteryOddsMatch = {
  businessDate?: string;
  matchNumStr?: string;
  leagueAllName?: string;
  homeTeamAllName?: string;
  awayTeamAllName?: string;
  sellStatus?: string;
  poolList?: Array<{ poolCode?: string; poolStatus?: string }>;
  oddsList?: SportteryOddsItem[];
};

export type SportteryEntryBinding = {
  id: number;
  matchId: number | null;
  officialCode: string;
  matchedFixtureId: string | null;
};

@Injectable()
export class SportteryOddsAdapter {
  adapt(match: SportteryOddsMatch, binding: SportteryEntryBinding, capturedAt: string): OddsSnapshotV2Dto[] {
    const snapshots: OddsSnapshotV2Dto[] = [];
    for (const item of match.oddsList ?? []) {
      if (item.poolCode !== "HAD" && item.poolCode !== "HHAD") continue;
      const selling = match.sellStatus === "1" && (match.poolList ?? []).some((pool) => pool.poolCode === item.poolCode && pool.poolStatus !== "NotSelling");
      const selections = this.selections(item, !selling);
      if (selections.length !== 3 || selections.some((selection) => selection.odds === null || selection.odds <= 0)) continue;
      const marketKey = item.poolCode === "HAD" ? CanonicalMarketKey.SPORTTERY_HAD : CanonicalMarketKey.SPORTTERY_HHAD;
      const line = item.poolCode === "HHAD" ? normalizeLine(item.goalLine) : normalizeLine(null);
      const sourceUpdatedAt = this.sourceUpdatedAt(item);
      snapshots.push(snapshotWithFreshness({
        identityKey: identityKey([OddsSourceType.SPORTTERY, "SPORTTERY", OddsPhase.PRE_MATCH, `OFFICIAL_ENTRY:${binding.id}`, marketKey, line.lineKey]),
        matchId: binding.matchId,
        officialMarketEntryId: binding.id,
        fixtureId: binding.matchedFixtureId,
        sourceType: OddsSourceType.SPORTTERY,
        provider: "SPORTTERY",
        phase: OddsPhase.PRE_MATCH,
        bookmaker: null,
        marketKey,
        providerMarketId: item.poolCode,
        providerMarketName: item.poolCode,
        ...line,
        capturedAt,
        sourceUpdatedAt,
        payloadHash: payloadHash([...selections].sort((a, b) => a.selectionKey.localeCompare(b.selectionKey)).map((selection) => ({
          selectionKey: selection.selectionKey,
          odds: selection.odds,
          handicap: selection.handicap,
          suspended: selection.suspended,
          main: selection.main,
        }))),
        selections,
      }));
    }
    return snapshots;
  }

  hasAvailable(item: SportteryOddsItem) {
    if (item.poolCode === "HAD" || item.poolCode === "HHAD") {
      return [item.h, item.d, item.a].every((value) => {
        const parsed = nullableNumber(value);
        return parsed !== null && parsed > 0;
      });
    }
    return nullableNumber(item.odds) !== null && Number(item.odds) > 0;
  }

  private selections(item: SportteryOddsItem, suspended: boolean): OddsSelectionV2Dto[] {
    return [
      { selectionKey: "HOME", selectionLabel: "主胜", odds: nullableNumber(item.h), handicap: item.goalLine?.trim() || null, main: null, suspended },
      { selectionKey: "DRAW", selectionLabel: "平", odds: nullableNumber(item.d), handicap: item.goalLine?.trim() || null, main: null, suspended },
      { selectionKey: "AWAY", selectionLabel: "客胜", odds: nullableNumber(item.a), handicap: item.goalLine?.trim() || null, main: null, suspended },
    ].filter((selection) => selection.odds !== null);
  }

  private sourceUpdatedAt(item: SportteryOddsItem) {
    if (!item.updateDate || !item.updateTime) return null;
    const parsed = new Date(`${item.updateDate}T${item.updateTime}+08:00`);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
}
