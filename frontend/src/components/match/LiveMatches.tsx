"use client";

import { useCallback, useEffect, useState } from "react";
import { Clock3, LoaderCircle, Radio } from "lucide-react";
import { MatchCard } from "@/components/match/MatchCard";
import type { MatchListItem } from "@/components/match/types";
import { getOfficialMatches } from "@/services/official-matches";

const freshnessText = { LIVE: "数据最新", STALE: "数据延迟", CACHE: "缓存数据", UNKNOWN: "更新时间未知" } as const;

export function LiveMatches() {
  const [matches, setMatches] = useState<MatchListItem[]>([]);
  const [businessDate, setBusinessDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      setError("");
      const result = await getOfficialMatches("/matches/live", businessDate || undefined);
      setMatches(result.matches);
      setBusinessDate(result.businessDate);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "实时比赛读取失败");
    } finally { if (!silent) setLoading(false); }
  }, [businessDate]);

  useEffect(() => { void load(); }, []);
  useEffect(() => {
    const timer = window.setInterval(() => void load(true), 60_000);
    return () => window.clearInterval(timer);
  }, [load]);

  return <main className="space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="flex items-center gap-2 text-xs text-emerald-300"><Radio className="h-4 w-4"/>实时状态</p><h2 className="mt-2 text-2xl font-semibold text-white">实时比赛</h2><p className="mt-1 text-xs text-slate-500">实时比分与比赛状态将自动刷新</p></div>
      <p className="font-mono text-xs text-slate-500">业务日 {businessDate || "--"}</p>
    </header>
    {loading && <div className="grid min-h-64 place-items-center rounded-2xl border border-white/[0.06] bg-white/[0.015]"><LoaderCircle className="h-6 w-6 animate-spin text-cyan-300"/></div>}
    {!loading && error && <div className="rounded-2xl border border-red-400/15 bg-red-400/[0.04] p-6 text-sm text-red-200">{error}</div>}
    {!loading && !error && matches.length === 0 && <section className="grid min-h-52 place-items-center rounded-2xl border border-dashed border-white/[0.08] bg-white/[0.012] text-center"><div><Clock3 className="mx-auto h-8 w-8 text-slate-600"/><p className="mt-4 text-base text-slate-300">当前暂无进行中的比赛</p><p className="mt-2 text-xs text-slate-600">开赛后，实时比分和比赛状态将在这里显示。</p></div></section>}
    {!loading && !error && matches.length > 0 && <><div className="flex flex-wrap gap-2">{Object.entries(freshnessText).map(([key, label]) => <span key={key} className="rounded-full border border-white/[0.06] px-2.5 py-1 text-[10px] text-slate-400">{label}</span>)}</div><section className="grid gap-4 xl:grid-cols-2">{matches.map((match) => <MatchCard key={match.displayId ?? match.id} match={match}/>)}</section></>}
  </main>;
}
