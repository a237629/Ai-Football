import type { OddsSnapshotV2Dto } from "../../contracts/odds-v2.contract";

export type SportmonksAuditStatus = "OK" | "TOKEN_REQUIRED" | "SOURCE_LIMITED" | "SOURCE_ERROR";
export type ProviderFixtureMappingStatus = "MATCHED" | "AMBIGUOUS" | "UNMATCHED" | "NOT_TESTED_TOKEN_REQUIRED";

export type SportmonksFixture = {
  id?: number;
  league_id?: number;
  name?: string;
  starting_at?: string;
  starting_at_timestamp?: number;
  has_odds?: boolean;
  has_premium_odds?: boolean;
  participants?: Array<{ id?: number; name?: string; meta?: { location?: string } }>;
  league?: { id?: number; name?: string };
};

export type SportmonksPremiumOdd = {
  id?: number;
  fixture_id?: number;
  market_id?: number;
  bookmaker_id?: number;
  label?: string;
  value?: string | number;
  name?: string;
  market_description?: string;
  stopped?: boolean | number;
  total?: string | number | null;
  handicap?: string | number | null;
  created_at?: string;
  updated_at?: string;
  latest_bookmaker_update?: string;
  bookmaker?: { id?: number; name?: string };
  market?: { id?: number; name?: string };
  history?: Array<{ id?: number; odd_id?: number; value?: string | number; bookmaker_update?: string }>;
};

export type ProviderFixtureMappingPreview = {
  provider: "SPORTMONKS";
  matchId: number;
  providerFixtureId: string | null;
  status: ProviderFixtureMappingStatus;
  confidence: number | null;
  evidence: string[];
  candidates: Array<{ fixtureId: string; kickoffUtc: string | null; home: string | null; away: string | null; league: string | null }>;
};

export type SportmonksFixtureAudit = {
  matchId: number;
  officialEntryIds: number[];
  officialNumbers: { jingcai: string | null; beidan: string | null };
  markets: { jingcai: boolean; beidan: boolean };
  league: string;
  home: string;
  away: string;
  kickoffUtc: string;
  mapping: ProviderFixtureMappingPreview;
  oddsStatus: "OK" | "NO_ODDS_DATA" | "NOT_TESTED_TOKEN_REQUIRED" | "SOURCE_LIMITED" | "SOURCE_ERROR";
  snapshots: OddsSnapshotV2Dto[];
};
