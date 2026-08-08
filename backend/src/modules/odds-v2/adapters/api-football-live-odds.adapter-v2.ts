import { Injectable } from "@nestjs/common";
import { ApiFootballPreMatchOddsAdapterV2 } from "./api-football-prematch-odds.adapter-v2";
import { OddsPhase, OddsSourceType, type OddsSnapshotV2Dto } from "../contracts/odds-v2.contract";

export type ApiFootballLiveOddsRaw = {
  fixture?: { id?: string | number };
  update?: string;
  odds?: Array<{ id?: string | number; name?: string; values?: Array<{ value?: string; odd?: string | number; handicap?: string | number; main?: boolean; suspended?: boolean }> }>;
};

@Injectable()
export class ApiFootballLiveOddsAdapterV2 {
  constructor(private readonly prematchAdapter: ApiFootballPreMatchOddsAdapterV2) {}

  adapt(raw: ApiFootballLiveOddsRaw, matchId: number | null, capturedAt: string): OddsSnapshotV2Dto[] {
    const synthetic = {
      fixture: raw.fixture,
      update: raw.update,
      bookmakers: [{ id: "AGGREGATED", name: "AGGREGATED", update: raw.update, bets: raw.odds ?? [] }],
    };
    return this.prematchAdapter.adapt(synthetic, matchId, capturedAt).map((snapshot) => ({
      ...snapshot,
      identityKey: snapshot.identityKey
        .replace(OddsSourceType.BOOKMAKER, OddsSourceType.LIVE_AGGREGATED)
        .replace(OddsPhase.PRE_MATCH, OddsPhase.LIVE)
        .replace("|AGGREGATED|", "|NULL|"),
      sourceType: OddsSourceType.LIVE_AGGREGATED,
      phase: OddsPhase.LIVE,
      bookmaker: null,
      freshnessThresholdSeconds: 120,
      isFresh: snapshot.sourceUpdatedAt ? Date.now() - new Date(snapshot.sourceUpdatedAt).getTime() <= 120_000 : true,
      freshnessStatus: snapshot.sourceUpdatedAt && Date.now() - new Date(snapshot.sourceUpdatedAt).getTime() > 120_000 ? "STALE" : "CURRENT",
    }));
  }
}

