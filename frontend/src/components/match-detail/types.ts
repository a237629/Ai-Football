export type MatchDetailData = {
  id: string | number;
  league: string;
  venue: string;
  home: string;
  away: string;
  homeEn: string;
  awayEn: string;
  score: string;
  minute: string;
  live: boolean;
  statusLabel: string;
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
};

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
