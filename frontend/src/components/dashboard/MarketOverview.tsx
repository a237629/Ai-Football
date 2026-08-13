"use client";
import { Activity, CalendarDays, CircleDot, Trophy } from "lucide-react";
import type { MatchListStats } from "@/services/matches";

export function MarketOverview({ stats, businessDate, loading }: { stats: MatchListStats; businessDate: string; loading: boolean }) {
  const cards = [
    { label: "今日竞彩", value: stats.jingcaiCount, icon: Trophy, tone: "text-red-300" },
    { label: "今日北单", value: stats.beidanCount, icon: CalendarDays, tone: "text-cyan-300" },
    { label: "当前 LIVE", value: stats.liveCount, icon: CircleDot, tone: "text-emerald-300" },
    { label: "未开始", value: stats.scheduledCount, icon: Activity, tone: "text-blue-300" },
  ];
  return <section className="rounded-2xl border border-white/[0.055] bg-[#091424]/55 p-4"><div className="mb-4 flex items-center justify-between"><div><h1 className="text-base font-semibold text-white">真实数据状态</h1><p className="mt-1 text-[10px] text-slate-500">中国彩票业务日 {businessDate || "读取中"}</p></div><span className="text-[9px] text-slate-500">本地数据库聚合</span></div><div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{cards.map(({ label, value, icon: Icon, tone }) => <article key={label} className="rounded-xl border border-white/[0.045] bg-white/[0.018] p-4"><div className={`flex items-center gap-2 text-[10px] ${tone}`}><Icon className="h-3.5 w-3.5"/>{label}</div><p className={`mt-3 font-mono text-3xl font-semibold text-white ${loading ? "animate-pulse opacity-30" : ""}`}>{loading ? "…" : value}</p></article>)}</div></section>;
}
