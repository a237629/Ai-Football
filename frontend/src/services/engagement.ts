import { http } from "@/services/http";
import type { MatchApi } from "@/services/matches";

export const addFavorite = (matchId: number) => http.post(`/favorites/${matchId}`);
export const removeFavorite = (matchId: number) => http.delete(`/favorites/${matchId}`);
export const getFavorites = async () => (await http.get<MatchApi[]>("/favorites")).data;

export const followMatch = (matchId: number) => http.post(`/follows/${matchId}`);
export const unfollowMatch = (matchId: number) => http.delete(`/follows/${matchId}`);
export const getFollows = async () => (await http.get<MatchApi[]>("/follows")).data;

const LOCAL_FOLLOWS_KEY = "football-lab-anonymous-follows";

function hasLoginToken() {
  return typeof window !== "undefined" && Boolean(window.localStorage.getItem("football-lab-token"));
}

function readLocalFollows() {
  if (typeof window === "undefined") return [] as number[];
  try {
    const value = JSON.parse(window.localStorage.getItem(LOCAL_FOLLOWS_KEY) ?? "[]") as unknown;
    return Array.isArray(value) ? value.map(Number).filter(Number.isFinite) : [];
  } catch { return []; }
}

export async function getFollowedMatchIds() {
  if (hasLoginToken()) {
    try {
      const ids = (await getFollows()).map((match) => Number(match.id));
      window.localStorage.setItem(LOCAL_FOLLOWS_KEY, JSON.stringify(ids));
      return ids;
    } catch { return readLocalFollows(); }
  }
  return readLocalFollows();
}

export async function persistFollowState(matchId: number, followed: boolean) {
  const ids = new Set(readLocalFollows());
  if (followed) ids.add(matchId); else ids.delete(matchId);
  window.localStorage.setItem(LOCAL_FOLLOWS_KEY, JSON.stringify([...ids]));
  if (hasLoginToken()) {
    if (followed) await followMatch(matchId); else await unfollowMatch(matchId);
  }
}
