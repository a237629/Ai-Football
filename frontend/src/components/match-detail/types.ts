export type MatchDetailData = {
  id: string | number;
  aggregatedMatchId: number;
  detailMatchId: number;
  aggregateId: string | null;
  resolutionLevel: "OFFICIAL_ONLY" | "PARTIAL" | "FULL";
  displayCode: string;
  lotteryCodes: Array<{ type: "JC" | "BD"; code: string }>;
  oddsSource: "JC" | "BD" | null;
  oddsAvailable: boolean;
  sportteryOdds: Array<{ marketKey: string; label: string; lineValue: number | null; capturedAt: string; selections: Array<{ selectionKey: string; odds: number | null }> }>;
  league: string;
  leagueLogo: string | null;
  leagueId: number | null;
  venue: string;
  home: string;
  away: string;
  homeLogo: string | null;
  awayLogo: string | null;
  homeEn: string;
  awayEn: string;
  score: string;
  minute: string;
  live: boolean;
  statusLabel: string;
  kickoffTimeBeijing: string;
  jingcaiCode?: string | null;
  beidanCode?: string | null;
  officialMarkets: Array<"JINGCAI" | "BEIDAN">;
  dataFreshness: "LIVE" | "STALE" | "CACHE" | "UNKNOWN";
  aiScore: number;
  risk: "低" | "中" | "高";
  confidence: number;
  recommendation: string;
  reason: string;
  currentHandicap: string;
  homeRanking?: number | null;
  awayRanking?: number | null;
  news: Array<{ type: string; title: string; content: string; importance: number }>;
  teamIntelligence: {
    matchId: number;
    standings: {
      available: boolean; dataQuality: string; season: number | null; sourceUpdatedAt: string | null; freshness: "CURRENT" | "STALE" | "UNKNOWN";
      coverage?: { providerRows: number; mappedRows: number; unmappedRows: number; coverageRate: number | null; status: "FULL" | "PARTIAL" };
      home: StandingRow | LegacyStanding | null; away: StandingRow | LegacyStanding | null;
      context: StandingRow[]; fullStandingsPath?: string;
    };
    recentForm: { available: boolean; home: FormSide; away: FormSide };
    h2h: { available: boolean; summary: { homeWins: number; draws: number; awayWins: number }; matches: Array<{ matchId: number; kickoff: string; homeTeamId: number; awayTeamId: number; homeTeamName: string; awayTeamName: string; homeScore: number; awayScore: number }> };
    playerAvailability: { available: boolean; legacyFallback: boolean; home: AvailabilityItem[]; away: AvailabilityItem[]; unassignedLegacy: LegacyAvailabilityItem[] };
    lineupsAvailability: { available: boolean; status: string };
    newsAvailability: { available: boolean; status: string };
    externalApiRequests: number;
  };
};

export type StandingRow = { teamId: number; providerTeamId: string; teamName: string; teamLogo: string | null; rank: number; points: number; played: number; won: number; drawn: number; lost: number; goalsFor: number; goalsAgainst: number; goalDifference: number; form: string | null; group: string; sourceProvider: string; sourceUpdatedAt: string | null; capturedAt: string; legacyFallback: false };
export type LegacyStanding = { rank: number; legacyFallback: true };
export type FormMatch = { matchId: number; kickoff: string; result: "W" | "D" | "L"; goalsFor: number; goalsAgainst: number; venue: "HOME" | "AWAY"; opponentId: number; opponentName: string; score: string };
export type FormSide = { matches: FormMatch[]; summary: { played: number; won: number; drawn: number; lost: number; goalsFor: number; goalsAgainst: number; avgGoalsFor: number; avgGoalsAgainst: number } };
export type AvailabilityItem = { id: number; fixtureId: string; teamId: number; playerId: string; playerName: string; type: "INJURY" | "SUSPENSION" | "UNKNOWN"; reason: string | null; status: string | null; sourceProvider: string; sourceUpdatedAt: string | null; capturedAt: string };
export type LegacyAvailabilityItem = { id: string; playerName: string; type: "UNKNOWN"; reason: string; status: string; sourceUpdatedAt: null; capturedAt: null };

export type MarketRow = {
  market: string;
  opening: string;
  current: string;
  change: string;
  direction: "up" | "down" | "flat";
};

export type TrendChart = {
  id: "european" | "asian" | "total";
  label: string;
  code: string;
  labels: string[];
  series: Array<{ name: string; data: number[]; color: string }>;
};
