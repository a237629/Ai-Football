"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Clock3, Flame, Star } from "lucide-react";
import { LeagueTag } from "@/components/match/LeagueTag";
import { RiskTag } from "@/components/match/RiskTag";
import { TeamLogo } from "@/components/match/TeamLogo";
import { TrendIndicator } from "@/components/match/TrendIndicator";
import type { MatchListItem } from "@/components/match/types";
import { addFavorite, removeFavorite } from "@/services/engagement";

const statusConfig = {
  live: { label: "进行中", style: "text-emerald-300", dot: "status-pulse bg-emerald-400" },
  upcoming: { label: "未开始", style: "text-blue-300", dot: "bg-blue-400" },
  finished: { label: "已结束", style: "text-slate-500", dot: "bg-slate-600" },
  matching: { label: "数据匹配中", style: "text-amber-300", dot: "bg-amber-400" },
  halftime: { label: "半场", style: "text-emerald-300", dot: "bg-emerald-400" },
  delayed: { label: "⚠ 数据延迟", style: "text-amber-300", dot: "bg-amber-400" },
  pending: { label: "状态待更新", style: "text-red-300", dot: "bg-red-400" },
  cache: { label: "缓存数据", style: "text-amber-300", dot: "bg-amber-400" },
};

function AIFigure({ score }: { score: number | null }) {
  return <div className="shrink-0 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2 text-center">
    <p className="text-[9px] text-slate-500">AI评分</p>
    <p className={`mt-1 font-mono text-2xl font-semibold leading-none ${score == null ? "text-slate-500" : "text-emerald-300"}`}>{score ?? "--"}</p>
    <p className="mt-1.5 text-[9px] font-medium text-slate-500">{score == null ? "等待分析" : "模型已评估"}</p>
  </div>;
}

export function MatchCard({ match }: { match: MatchListItem }) {
  const router = useRouter();
  const [followed, setFollowed] = useState(false);
  const elite = match.matched && (match.aiScore ?? 0) >= 90;
  const state = statusConfig[match.displayStatus ?? match.status];

  const toggleFollow = async (event: React.MouseEvent) => {
    event.stopPropagation();
    if (!match.matchId) return;
    const next = !followed;
    setFollowed(next);
    try { if (next) await addFavorite(match.matchId); else await removeFavorite(match.matchId); }
    catch { setFollowed(!next); }
  };
  const open = () => { if (match.matchId) router.push(`/match/${match.matchId}`); };

  return <article
    role={match.matchId ? "link" : undefined}
    tabIndex={match.matchId ? 0 : -1}
    onClick={open}
    onKeyDown={(event) => { if (event.key === "Enter") open(); }}
    className={`group relative flex min-w-0 flex-col overflow-hidden rounded-[20px] border p-4 transition duration-300 ${match.matchId ? "cursor-pointer hover:-translate-y-1" : "cursor-default"} ${elite ? "border-emerald-300/20 bg-[#0a1828]/88 shadow-[0_22px_65px_-42px_rgba(52,211,153,.82)]" : "border-white/[0.06] bg-[#091322]/64 hover:border-cyan-300/16"}`}
  >
    <header className="flex items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <LeagueTag name={match.league} category={match.leagueCategory}/>
        {match.isJczq && <span className="rounded bg-red-400/10 px-1.5 py-0.5 text-[9px] text-red-300">竞彩</span>}
        {match.isBjd && <span className="rounded bg-cyan-400/10 px-1.5 py-0.5 text-[9px] text-cyan-300">北单</span>}
        {match.aiScore != null && match.aiScore >= 80 && <span className="rounded bg-emerald-400/10 px-1.5 py-0.5 text-[9px] text-emerald-300">AI推荐</span>}
        {match.hot && <span className="flex items-center gap-1 text-[9px] text-amber-300"><Flame className="h-3 w-3"/>热门</span>}
      </div>
      <div className="flex items-center gap-2">
        {match.matchId && <button type="button" onClick={toggleFollow} aria-label={followed ? "取消关注" : "关注比赛"} className={`grid h-7 w-7 place-items-center rounded-lg border ${followed ? "border-amber-300/20 bg-amber-400/10 text-amber-300" : "border-white/[0.06] text-slate-600"}`}><Star className={`h-3.5 w-3.5 ${followed ? "fill-current" : ""}`}/></button>}
        <span className={`flex items-center gap-1.5 text-[10px] ${state.style}`}><i className={`h-1.5 w-1.5 rounded-full ${state.dot}`}/>{state.label}{match.minute ? ` · ${match.minute}` : ""}</span>
      </div>
    </header>

    <div className="mt-2 min-h-4 text-[9px] text-slate-500">
      {match.jingcaiCode && <span>{match.jingcaiCode}</span>}
      {match.jingcaiCode && match.beidanCode && <span className="mx-2 text-slate-700">·</span>}
      {match.beidanCode && <span className={match.jingcaiCode ? "text-slate-600" : ""}>北单 {match.beidanCode}</span>}
    </div>

    <div className="my-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3 md:gap-4">
      <div className="flex min-w-0 items-center justify-end gap-2.5"><div className="min-w-0 text-right"><p className="truncate text-base font-semibold text-white md:text-lg">{match.home}</p><p className="mt-1 text-[9px] text-slate-600">主队</p></div><TeamLogo src={match.homeLogo} name={match.home}/></div>
      <div className="text-center"><p className="font-mono text-xl font-semibold text-white">{match.score ?? "VS"}</p><p className="mt-1 flex items-center justify-center gap-1 font-mono text-[10px] text-slate-500"><Clock3 className="h-3 w-3"/>{match.time}</p></div>
      <div className="flex min-w-0 items-center gap-2.5"><TeamLogo src={match.awayLogo} name={match.away}/><div className="min-w-0"><p className="truncate text-base font-semibold text-white md:text-lg">{match.away}</p><p className="mt-1 text-[9px] text-slate-600">客队</p></div></div>
    </div>

    <div className="grid grid-cols-[92px_minmax(0,1fr)] gap-4 rounded-2xl border border-white/[0.045] bg-white/[0.018] p-3">
      <AIFigure score={match.aiScore}/>
      <div className="grid min-w-0 grid-cols-3 gap-3">
        {[["推荐方向", match.aiScore == null ? "暂不可用" : match.recommendation], ["当前盘口", match.handicap ?? "--"], ["即时欧赔", match.euroOdds ?? "--"]].map(([label, value]) => <div key={label} className="min-w-0"><p className="text-[9px] text-slate-600">{label}</p><p className="mt-1 truncate text-[11px] font-medium text-slate-200">{value}</p></div>)}
        <div><p className="text-[9px] text-slate-600">盘口趋势</p>{match.matched ? <TrendIndicator direction={match.trend}/> : <p className="mt-1 text-[10px] text-slate-500">--</p>}</div>
        <div><p className="text-[9px] text-slate-600">风险等级</p>{match.aiScore == null ? <p className="mt-1 text-[10px] text-slate-500">--</p> : <RiskTag level={match.risk}/>}</div>
        <div><p className="text-[9px] text-slate-600">策略状态</p><p className="mt-1 text-[10px] text-slate-400">{match.aiScore == null ? "等待分析" : "模型已评估"}</p></div>
      </div>
    </div>

    <footer className="mt-3 flex items-center justify-between border-t border-white/[0.045] pt-3">
      <span className="text-[9px] text-slate-600">{match.matched ? "官方赛事 · 数据已关联" : "赛事已进入官方北单，数据源正在匹配。"}</span>
      <span className={`flex items-center gap-1 text-[10px] font-medium ${match.matchId ? "text-cyan-300" : "text-slate-600"}`}>{match.matchId ? "进入比赛分析" : "分析暂不可用"}<ArrowRight className="h-3.5 w-3.5"/></span>
    </footer>
  </article>;
}
