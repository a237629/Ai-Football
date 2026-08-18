export type StandingDTO = {
  leagueId: number;
  season: number;
  providerTeamId: string;
  teamName: string;
  teamLogo: string | null;
  rank: number;
  points: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  form: string | null;
  group: string;
  sourceUpdatedAt: Date | null;
};

export type PlayerAvailabilityDTO = {
  fixtureId: string;
  providerTeamId: string;
  teamName: string;
  playerId: string;
  playerName: string;
  type: "INJURY" | "SUSPENSION" | "UNKNOWN";
  reason: string | null;
  status: string | null;
  sourceUpdatedAt: Date | null;
};
