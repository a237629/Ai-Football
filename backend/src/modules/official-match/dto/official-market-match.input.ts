export type OfficialMarketType = "JINGCAI" | "BEIDAN";

export type OfficialMarketMatchInput = {
  marketType: OfficialMarketType;
  businessDate: string;
  officialCode: string;
  leagueName: string;
  homeTeamName: string;
  awayTeamName: string;
  kickoffTime: string;
  saleStopTime?: string | null;
  playTypes?: string[];
  source: string;
  saleStatus?: string;
  periodNumber?: string | null;
  externalFixtureId?: string | null;
};
