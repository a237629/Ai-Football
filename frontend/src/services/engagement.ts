import { http } from "@/services/http";
import type { MatchApi } from "@/services/matches";

export const addFavorite = (matchId: number) => http.post("/api/favorite/match", { aggregatedMatchId: matchId });
export const removeFavorite = (matchId: number) => http.delete(`/favorites/${matchId}`);
export const getFavorites = async () => (await http.get<MatchApi[]>("/api/favorite/matches")).data;
export const followMatch = (matchId: number) => http.post(`/follows/${matchId}`, { kickoffReminder:true, oddsChangeReminder:true, analysisUpdateReminder:true });
export const unfollowMatch = (matchId: number) => http.delete(`/follows/${matchId}`);
export const getFollows = async () => (await http.get<MatchApi[]>("/follows")).data;

export function hasLoginToken() {
  return typeof window !== "undefined" && Boolean(window.localStorage.getItem("football-lab-token"));
}
