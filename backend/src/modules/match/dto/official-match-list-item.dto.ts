export type OfficialMarketListType = "JINGCAI" | "BEIDAN";

export type OfficialMatchListItemDto = {
  displayId: string;
  businessDate: string;
  officialEntryIds: number[];
  matchId: number | null;
  fixtureId: string | null;
  league: { id: number | null; nameZh: string };
  homeTeam: { id: number | null; nameZh: string; logo: string | null };
  awayTeam: { id: number | null; nameZh: string; logo: string | null };
  kickoffTimeBeijing: string;
  kickoffTimeUtc: string;
  status: "SCHEDULED" | "LIVE" | "FINISHED" | "POSTPONED" | "CANCELLED" | "MATCHING";
  statusDetail: string | null;
  statusDisplay: "SCHEDULED" | "LIVE" | "HALFTIME" | "FINISHED" | "POSTPONED" | "CANCELLED" | "MATCHING" | "DATA_DELAYED" | "STATUS_PENDING" | "CACHE";
  minute: number | null;
  score: { home: number; away: number } | null;
  markets: { jingcai: boolean; beidan: boolean };
  officialNumbers: { jingcai?: string; beidan?: string };
  matched: boolean;
  matchConfidence: number | null;
  lastLiveSyncAt: string | null;
  dataFreshness: "LIVE" | "STALE" | "CACHE" | "UNKNOWN";
  dataAvailability: { live: boolean; odds: boolean; ai: boolean };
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
