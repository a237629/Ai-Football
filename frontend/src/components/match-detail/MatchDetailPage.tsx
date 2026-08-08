"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowLeft, LoaderCircle, RefreshCw } from "lucide-react";
import { AIStrategyPanel } from "@/components/match-detail/AIStrategyPanel";
import { DetailTabs } from "@/components/match-detail/DetailTabs";
import { FinalDecision } from "@/components/match-detail/FinalDecision";
import { LiveMarketCenter } from "@/components/match-detail/LiveMarketCenter";
import { MatchHeader } from "@/components/match-detail/MatchHeader";
import { OddsCharts } from "@/components/match-detail/OddsCharts";
import { OddsTrendChart } from "@/components/match-detail/OddsTrendChart";
import { RiskWarnings } from "@/components/match-detail/RiskWarnings";
import { StrategyPlans } from "@/components/match-detail/StrategyPlans";
import { TeamIntelligence } from "@/components/match-detail/TeamIntelligence";
import { getMatch, getOddsHistory } from "@/services/matches";

type LoadedMatch = Awaited<ReturnType<typeof getMatch>> & { oddsTrend: Awaited<ReturnType<typeof getOddsHistory>> };

export function MatchDetailPage({ id }: { id: string }) {
  const [data, setData] = useState<LoadedMatch | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    Promise.all([getMatch(id), getOddsHistory(id)])
      .then(([result, oddsTrend]) => active && setData({ ...result, oddsTrend }))
      .catch(() => active && setError("比赛数据加载失败，请检查后端服务后重试"))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [id]);

  useEffect(() => {
    if (!data?.match.live) return;
    let active = true;
    const timer = window.setInterval(() => {
      Promise.all([getMatch(id), getOddsHistory(id)]).then(([result, oddsTrend]) => { if (active) setData({ ...result, oddsTrend }); }).catch(() => undefined);
    }, 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [id, data?.match.live]);

  if (loading) return <div className="grid min-h-[55vh] place-items-center"><div className="text-center"><LoaderCircle className="mx-auto h-7 w-7 animate-spin text-emerald-300"/><p className="mt-3 text-sm text-slate-400">正在同步比赛数据...</p></div></div>;
  if (error || !data) return <div className="grid min-h-[55vh] place-items-center"><div className="rounded-2xl border border-red-300/10 bg-red-400/[0.035] p-8 text-center"><p className="text-sm text-red-200">{error || "比赛不存在"}</p><button type="button" onClick={() => location.reload()} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-white/[0.05] px-4 py-2 text-xs text-slate-300"><RefreshCw className="h-3.5 w-3.5"/>重新加载</button></div></div>;

  const { match, marketRows, charts, riskWarnings, oddsTrend } = data;
  return <motion.main initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .35 }} className="space-y-4 pb-6">
    <div className="flex items-center justify-between"><Link href="/matches/today" className="flex items-center gap-2 text-[10px] text-slate-500 transition hover:text-cyan-300"><ArrowLeft className="h-3.5 w-3.5"/>返回今日赛事</Link><span className="font-mono text-[8px] text-slate-600">MATCH ID · {String(id).toUpperCase()}</span></div>
    <DetailTabs/>
    <section id="match-overview" className="scroll-mt-32"><MatchHeader match={match}/></section>
    <FinalDecision match={match}/>
    <section id="match-ai" className="scroll-mt-32 space-y-4"><AIStrategyPanel match={match}/><StrategyPlans match={match}/></section>
    <section id="match-odds-history" className="scroll-mt-32"><OddsTrendChart records={oddsTrend}/></section>
    <section id="match-market" className="scroll-mt-32"><LiveMarketCenter rows={marketRows}/></section>
    <section id="match-odds" className="scroll-mt-32"><OddsCharts data={charts}/></section>
    <section id="match-intelligence" className="scroll-mt-32"><TeamIntelligence match={match}/></section>
    <RiskWarnings warnings={riskWarnings}/>
  </motion.main>;
}
