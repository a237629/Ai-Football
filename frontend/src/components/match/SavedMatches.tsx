"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, Bookmark, LoaderCircle } from "lucide-react";
import { MatchCard } from "@/components/match/MatchCard";
import type { MatchListItem } from "@/components/match/types";
import { toMatchListItem, type MatchApi } from "@/services/matches";

export function SavedMatches({ title, description, loader, mode }: { title: string; description: string; loader: () => Promise<MatchApi[]>; mode: "favorite" | "follow" }) {
  const [matches, setMatches] = useState<MatchListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async (silent = false) => {
    try { if (!silent) setLoading(true); setError(""); setMatches((await loader()).map(toMatchListItem)); }
    catch { setError("数据加载失败，请确认登录状态后重试"); }
    finally { if (!silent) setLoading(false); }
  }, [loader]);
  useEffect(() => { void load(); }, [load]);
  const groups = useMemo(() => mode === "follow" ? [
    { key: "live", title: "进行中", data: matches.filter((match) => match.status === "live") },
    { key: "upcoming", title: "即将开始", data: matches.filter((match) => match.status === "upcoming" || match.status === "matching") },
    { key: "finished", title: "已结束", data: matches.filter((match) => match.status === "finished") },
  ] : [{ key: "all", title: "已收藏比赛", data: matches }], [matches, mode]);
  const EmptyIcon = mode === "favorite" ? Bookmark : Bell;

  return <div className="space-y-5">
    <header><p className="text-[10px] tracking-[0.2em] text-cyan-300/60">MY MATCHES</p><h2 className="mt-1 text-2xl font-semibold text-white">{title}</h2><p className="mt-1 text-sm text-slate-500">{description}</p></header>
    {loading && <div className="flex min-h-52 items-center justify-center gap-2 text-sm text-slate-400"><LoaderCircle className="h-4 w-4 animate-spin"/>正在加载比赛...</div>}
    {!loading && error && <div className="rounded-2xl border border-red-400/15 bg-red-400/[0.04] p-6 text-sm text-red-300">{error}</div>}
    {!loading && !error && matches.length === 0 && <div className="grid min-h-56 place-items-center rounded-[20px] border border-dashed border-white/[0.08] bg-white/[0.015] text-center"><div><EmptyIcon className="mx-auto h-7 w-7 text-slate-600"/><p className="mt-3 text-sm text-slate-300">暂无{mode === "favorite" ? "收藏" : "关注"}比赛</p><p className="mt-1 text-xs text-slate-600">可在今日、实时、历史赛事或比赛详情中添加</p></div></div>}
    {!loading && !error && matches.length > 0 && <div className="space-y-6">{groups.map((group) => <section key={group.key} className="space-y-3"><div className="flex items-center justify-between"><h3 className="text-sm font-medium text-slate-300">{group.title}</h3><span className="font-mono text-[10px] text-slate-600">{group.data.length}</span></div>{group.data.length ? <div className="grid gap-4 xl:grid-cols-2">{group.data.map((match) => <MatchCard key={match.id} match={match} onRelationshipChange={() => void load(true)}/>)}</div> : <div className="rounded-xl border border-dashed border-white/[0.06] py-8 text-center text-xs text-slate-600">当前分类暂无比赛</div>}</section>)}</div>}
  </div>;
}
