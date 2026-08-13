export type OfficialMarketListType = "JINGCAI" | "BEIDAN";

export type OfficialMatchListItemDto = {
  displayId: string;
  aggregateId: string;
  detailMatchId: number;
  aggregatedMatchId: number | null;
  businessDate: string;
  officialEntryIds: number[];
  matchId: number;
  fixtureId: string | null;
  providerFixtureId: string | null;
  lotteryCodes: Array<{ type: "JC" | "BD"; code: string }>;
  marketTypes: Array<"JC" | "BD">;
  displayCode: string;
  oddsSource: "JC" | null;
  oddsAvailable: boolean;
  logoStatus: "REAL" | "FALLBACK";
  league: { id: number | null; nameZh: string; logo: string | null };
  homeTeam: { id: number | null; nameZh: string; logo: string | null; logoStatus: "REAL" | "FALLBACK" };
  awayTeam: { id: number | null; nameZh: string; logo: string | null; logoStatus: "REAL" | "FALLBACK" };
  kickoffTimeBeijing: string;
  kickoffTimeUtc: string;
  status: "SCHEDULED" | "LIVE" | "FINISHED" | "POSTPONED" | "CANCELLED" | "MATCHING";
  statusDetail: string | null;
  statusDisplay: "SCHEDULED" | "LIVE" | "HALFTIME" | "FINISHED" | "POSTPONED" | "CANCELLED" | "MATCHING" | "DATA_DELAYED" | "STATUS_PENDING" | "STATUS_STALE_AFTER_KICKOFF" | "CACHE";
  minute: number | null;
  score: { home: number; away: number } | null;
  markets: { jingcai: boolean; beidan: boolean };
  officialNumbers: { jingcai?: string; beidan?: string };
  matched: boolean;
  resolutionLevel: "OFFICIAL_ONLY" | "PARTIAL" | "FULL";
  matchConfidence: number | null;
  lastLiveSyncAt: string | null;
  dataFreshness: "LIVE" | "STALE" | "CACHE" | "UNKNOWN";
  dataAvailability: { live: boolean; odds: boolean; sporttery: boolean; bookmaker: boolean; ai: boolean };
  sportteryOdds: Array<{
    marketKey: string;
    label: string;
    lineValue: number | null;
    capturedAt: string;
    selections: Array<{ selectionKey: string; odds: number | null }>;
  }>;
  ai: { score: number; recommendation: string; confidence: number; risk: string } | null;
  handicap: { market: string; line: number; homeOdds: number; awayOdds: number; changeType: string } | null;
  odds: { type: string; company: string; home: number; draw: number | null; away: number; createdAt: string } | null;
};

export type OfficialMarketStateStats = {
  snapshotTotal: number;
  scheduled: number;
  live: number;
  finished: number;
  active: number;
  currentOfficialFeedCount: number | null;
};

export type OfficialMatchListStats = {
  jingcaiCount: number;
  beidanCount: number;
  unionCount: number;
  overlapCount: number;
  matchedCount: number;
  unmatchedCount: number;
  officialSnapshotCount: number;
  scheduledCount: number;
  liveCount: number;
  finishedCount: number;
  activeCount: number;
  jingcai: OfficialMarketStateStats;
  beidan: OfficialMarketStateStats;
  unionSnapshotTotal: number;
  unionActiveTotal: number;
};
