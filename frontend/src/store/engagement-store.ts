import { create } from "zustand";
import { addFavorite, followMatch, getFavorites, getFollows, hasLoginToken, removeFavorite, unfollowMatch } from "@/services/engagement";

type EngagementState = {
  favoriteIds: number[];
  followIds: number[];
  initialized: boolean;
  loading: boolean;
  load: (force?: boolean) => Promise<void>;
  toggleFavorite: (matchId: number) => Promise<boolean>;
  toggleFollow: (matchId: number) => Promise<boolean>;
};

export const useEngagementStore = create<EngagementState>((set, get) => ({
  favoriteIds: [], followIds: [], initialized: false, loading: false,
  load: async (force = false) => {
    if ((!force && (get().initialized || get().loading)) || !hasLoginToken()) { set({ initialized: true }); return; }
    set({ loading: true });
    const [favorites, follows] = await Promise.allSettled([getFavorites(), getFollows()]);
    set((state) => ({
      favoriteIds: favorites.status === "fulfilled" ? favorites.value.map((match) => Number(match.id)) : state.favoriteIds,
      followIds: follows.status === "fulfilled" ? follows.value.map((match) => Number(match.id)) : state.followIds,
      initialized: true,
      loading: false,
    }));
  },
  toggleFavorite: async (matchId) => {
    if (!hasLoginToken()) throw new Error("AUTH_REQUIRED");
    const previous = get().favoriteIds;
    const active = previous.includes(matchId);
    set({ favoriteIds: active ? previous.filter((id) => id !== matchId) : [...previous, matchId] });
    try { if (active) await removeFavorite(matchId); else await addFavorite(matchId); return !active; }
    catch (error) { set({ favoriteIds: previous }); throw error; }
  },
  toggleFollow: async (matchId) => {
    if (!hasLoginToken()) throw new Error("AUTH_REQUIRED");
    const previous = get().followIds;
    const active = previous.includes(matchId);
    set({ followIds: active ? previous.filter((id) => id !== matchId) : [...previous, matchId] });
    try { if (active) await unfollowMatch(matchId); else await followMatch(matchId); return !active; }
    catch (error) { set({ followIds: previous }); throw error; }
  },
}));
