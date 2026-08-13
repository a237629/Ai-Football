export type OfficialMarketIdentity = "JINGCAI" | "BEIDAN";

export type MatchDisplayDto = {
  matchId: number;
  fixtureId: string | null;
  kickoff: string;
  kickoffTimeBeijing: string;
  status: string;
  statusDisplay: string;
  leagueId: number | null;
  leagueName: string;
  leagueNameZh: string;
  leagueLogo: string | null;
  homeTeamId: number;
  homeTeamName: string;
  homeTeamNameZh: string;
  homeTeamLogo: string | null;
  awayTeamId: number;
  awayTeamName: string;
  awayTeamNameZh: string;
  awayTeamLogo: string | null;
  officialMarkets: OfficialMarketIdentity[];
  officialCodes: { JINGCAI?: string; BEIDAN?: string };
  officialDisplay: {
    JINGCAI?: { code: string; leagueName: string; homeTeamName: string; awayTeamName: string };
    BEIDAN?: { code: string; leagueName: string; homeTeamName: string; awayTeamName: string };
  };
};
