export type MarketDTO = "EUROPEAN_ODDS" | "ASIAN_HANDICAP" | "OVER_UNDER" | "RESULT";

export type OddsDTO = {
  matchId: string;
  market: MarketDTO;
  company: string;
  line?: number;
  homeOdds: number;
  drawOdds?: number;
  awayOdds: number;
};
