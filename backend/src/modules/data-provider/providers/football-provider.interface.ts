export const FOOTBALL_PROVIDER = "FOOTBALL_PROVIDER";

export interface FootballProvider {
  readonly providerName: string;
  getTodayMatches(date?: string): Promise<unknown[]>;
  getMatchDetail(id: string): Promise<unknown | null>;
  getMatchesByIds?(ids: string[]): Promise<unknown[]>;
  getLiveMatches?(): Promise<unknown[]>;
  getApiRemaining?(): number | null;
  getTeam(id: string): Promise<unknown | null>;
  getOdds(id: string): Promise<unknown[]>;
  getNews(id: string): Promise<unknown[]>;
}
