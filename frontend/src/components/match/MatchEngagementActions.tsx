"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, Bookmark } from "lucide-react";
import { useEngagementStore } from "@/store/engagement-store";

export function MatchEngagementActions({ matchId }: { matchId: number }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const favoriteIds = useEngagementStore((state) => state.favoriteIds);
  const followIds = useEngagementStore((state) => state.followIds);
  const load = useEngagementStore((state) => state.load);
  const toggleFavorite = useEngagementStore((state) => state.toggleFavorite);
  const toggleFollow = useEngagementStore((state) => state.toggleFollow);
  useEffect(() => { void load(); }, [load]);
  const execute = async (action: () => Promise<boolean>) => { setPending(true); try { await action(); } catch (error) { if (error instanceof Error && error.message === "AUTH_REQUIRED") router.push("/login"); } finally { setPending(false); } };
  const favorite = favoriteIds.includes(matchId); const followed = followIds.includes(matchId);
  return <div className="flex flex-wrap justify-end gap-2"><button type="button" disabled={pending} onClick={() => void execute(() => toggleFavorite(matchId))} className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs transition ${favorite ? "border-amber-300/20 bg-amber-400/10 text-amber-300" : "border-white/[0.07] text-slate-400"}`}><Bookmark className={`h-3.5 w-3.5 ${favorite ? "fill-current" : ""}`}/>{favorite ? "已收藏" : "收藏"}</button><button type="button" disabled={pending} onClick={() => void execute(() => toggleFollow(matchId))} className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs transition ${followed ? "border-cyan-300/20 bg-cyan-400/10 text-cyan-300" : "border-white/[0.07] text-slate-400"}`}><Bell className={`h-3.5 w-3.5 ${followed ? "fill-current" : ""}`}/>{followed ? "已关注" : "关注"}</button></div>;
}
