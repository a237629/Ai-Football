export enum OddsSourceType {
  SPORTTERY = "SPORTTERY",
  BOOKMAKER = "BOOKMAKER",
  LIVE_AGGREGATED = "LIVE_AGGREGATED",
}

export enum OddsPhase {
  PRE_MATCH = "PRE_MATCH",
  LIVE = "LIVE",
}

export enum CanonicalMarketKey {
  MATCH_WINNER = "MATCH_WINNER",
  ASIAN_HANDICAP = "ASIAN_HANDICAP",
  OVER_UNDER = "OVER_UNDER",
  BOTH_TEAMS_SCORE = "BOTH_TEAMS_SCORE",
  DOUBLE_CHANCE = "DOUBLE_CHANCE",
  CORRECT_SCORE = "CORRECT_SCORE",
  HALF_TIME_FULL_TIME = "HALF_TIME_FULL_TIME",
  HANDICAP_RESULT = "HANDICAP_RESULT",
  SPORTTERY_HAD = "SPORTTERY_HAD",
  SPORTTERY_HHAD = "SPORTTERY_HHAD",
  SPORTTERY_CRS = "SPORTTERY_CRS",
  SPORTTERY_TTG = "SPORTTERY_TTG",
  SPORTTERY_HAFU = "SPORTTERY_HAFU",
}

export type OddsPreviewStatus = "OK" | "NO_ODDS_DATA" | "SOURCE_ERROR" | "SOURCE_LIMITED";
export type OddsFreshnessStatus = "CURRENT" | "STALE" | "UNKNOWN";

export type OddsBookmakerDto = {
  provider: string;
  externalBookmakerId: string;
  name: string;
  normalizedName: string;
};

export type OddsSelectionV2Dto = {
  selectionKey: string;
  selectionLabel: string;
  odds: number | null;
  handicap: string | null;
  main: boolean | null;
  suspended: boolean | null;
};

export type OddsSnapshotV2Dto = {
  identityKey: string;
  matchId: number | null;
  officialMarketEntryId: number | null;
  fixtureId: string | null;
  sourceType: OddsSourceType;
  provider: string;
  phase: OddsPhase;
  bookmaker: OddsBookmakerDto | null;
  marketKey: string;
  providerMarketId: string | null;
  providerMarketName: string;
  lineValue: number | null;
  lineRaw: string | null;
  lineKey: string;
  capturedAt: string;
  sourceUpdatedAt: string | null;
  freshnessStatus: OddsFreshnessStatus;
  freshnessThresholdSeconds: number;
  isFresh: boolean;
  payloadHash: string;
  selections: OddsSelectionV2Dto[];
};

export type CurrentOddsDto = {
  matchId: number;
  generatedAt: string;
  snapshots: OddsSnapshotV2Dto[];
};

export type OddsHistorySeriesDto = {
  identity: Omit<OddsSnapshotV2Dto, "capturedAt" | "sourceUpdatedAt" | "freshnessStatus" | "freshnessThresholdSeconds" | "isFresh" | "payloadHash" | "selections">;
  selectionKey: string;
  page: number;
  pageSize: number;
  total: number;
  points: Array<{
    snapshotId: string;
    odds: number | null;
    capturedAt: string;
    sourceUpdatedAt: string | null;
    freshnessStatus: OddsFreshnessStatus;
  }>;
};

export type SportteryOddsDto = {
  officialMarketEntryId: number;
  matchId: number | null;
  officialCode: string;
  snapshots: OddsSnapshotV2Dto[];
};

