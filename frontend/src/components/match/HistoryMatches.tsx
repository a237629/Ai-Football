"use client";

import { useEffect, useState } from "react";
import { MatchCard } from "@/components/match/MatchCard";
import type { MatchListItem } from "@/components/match/types";
import { getOfficialMatches } from "@/services/official-matches";

export function HistoryMatches() {
  const [matches, setMatches] = useState<MatchListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    getOfficialMatches("/matches/history").then((result) => { if (active) setMatches(result.matches); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "历史赛事加载失败"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  return <main className="space-y-4">
    <header><h2 className="text-xl font-semibold text-white">历史赛事</h2><p className="mt-2 text-[10px] text-slate-500">已结束的官方竞彩与北单赛事</p></header>
    {loading ? <div className="h-80 animate-pulse rounded-[20px] border border-white/[0.05] bg-white/[0.025]"/> : error ? <div className="rounded-[20px] border border-white/[0.06] py-16 text-center text-sm text-slate-400">{error}</div> : <section className="grid gap-4 xl:grid-cols-2">{matches.map((match) => <MatchCard key={match.displayId ?? match.id} match={match}/>)}{matches.length === 0 && <div className="col-span-full rounded-[20px] border border-dashed border-white/[0.07] py-16 text-center text-sm text-slate-600">暂无已结束的官方赛事</div>}</section>}
  </main>;
}
