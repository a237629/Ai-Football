"use client";

import { useCallback, useEffect, useState } from "react";
import { Bookmark, LoaderCircle } from "lucide-react";
import { MatchCard } from "@/components/match/MatchCard";
import type { MatchListItem } from "@/components/match/types";
import { toMatchListItem } from "@/services/matches";
import type { MatchApi } from "@/services/matches";

export function SavedMatches({ title, description, loader }: { title: string; description: string; loader: () => Promise<MatchApi[]> }) {
  const [matches, setMatches] = useState<MatchListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try { setLoading(true); setError(""); setMatches((await loader()).map(toMatchListItem)); }
    catch { setError("数据加载失败，请稍后重试"); }
    finally { setLoading(false); }
  }, [loader]);
  useEffect(() => { void load(); }, [load]);

  return <div className="space-y-5">
    <header><p className="text-[10px] tracking-[0.2em] text-cyan-300/60">MATCH WATCHLIST</p><h2 className="mt-1 text-2xl font-semibold text-white">{title}</h2><p className="mt-1 text-sm text-slate-500">{description}</p></header>
    {loading && <div className="flex min-h-52 items-center justify-center gap-2 text-sm text-slate-400"><LoaderCircle className="h-4 w-4 animate-spin"/>正在加载赛事...</div>}
    {!loading && error && <div className="rounded-2xl border border-red-400/15 bg-red-400/[0.04] p-6 text-sm text-red-300">{error}</div>}
    {!loading && !error && matches.length === 0 && <div className="grid min-h-56 place-items-center rounded-[20px] border border-dashed border-white/[0.08] bg-white/[0.015] text-center"><div><Bookmark className="mx-auto h-7 w-7 text-slate-600"/><p className="mt-3 text-sm text-slate-300">暂无{title.replace("我的", "")}</p><p className="mt-1 text-xs text-slate-600">可在今日赛事中添加比赛</p></div></div>}
    {!loading && matches.length > 0 && <div className="grid gap-4 xl:grid-cols-2">{matches.map((match) => <MatchCard key={match.id} match={match}/>)}</div>}
  </div>;
}
