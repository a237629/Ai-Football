"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Bell, Bookmark, Clock3 } from "lucide-react";
import { LeagueTag } from "@/components/match/LeagueTag";
import { TeamLogo } from "@/components/match/TeamLogo";
import type { MatchListItem } from "@/components/match/types";
import { useEngagementStore } from "@/store/engagement-store";

const statusConfig = {
  live: { label: "进行中", style: "text-emerald-300", dot: "status-pulse bg-emerald-400" },
  upcoming: { label: "未开始", style: "text-blue-300", dot: "bg-blue-400" },
  finished: { label: "已结束", style: "text-slate-500", dot: "bg-slate-600" },
  matching: { label: "数据匹配中", style: "text-amber-300", dot: "bg-amber-400" },
  halftime: { label: "半场", style: "text-emerald-300", dot: "bg-emerald-400" },
  delayed: { label: "数据延迟", style: "text-amber-300", dot: "bg-amber-400" },
  pending: { label: "状态待更新", style: "text-amber-300", dot: "bg-amber-400" },
  "stale-after-kickoff": { label: "状态更新中", style: "text-amber-300", dot: "bg-amber-400" },
  cache: { label: "缓存数据", style: "text-amber-300", dot: "bg-amber-400" },
};
const freshnessLabel = { LIVE: "数据最新", STALE: "数据延迟", CACHE: "缓存数据", UNKNOWN: "更新时间未知" } as const;
const oddsFormat = new Intl.NumberFormat("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function OfficialOdds({ match }: { match: MatchListItem }) {
  const markets = match.sportteryOdds ?? [];
  if (!match.isJczq) return <div className="rounded-xl border border-cyan-300/[0.07] bg-cyan-400/[0.025] px-3 py-2.5 text-[10px] text-slate-400"><span className="text-cyan-300">北单赛事</span><span className="ml-2 text-slate-600">官方赔率暂未接入</span></div>;
  if (!markets.length) return <div className="rounded-xl border border-white/[0.045] bg-white/[0.018] px-3 py-2.5 text-[10px] text-slate-500">赔率同步中</div>;
  return <div className="overflow-x-auto rounded-xl border border-red-300/[0.08] bg-red-400/[0.025] px-3 py-2"><div className="min-w-[330px] space-y-1.5">{markets.filter((market) => ["SPORTTERY_HAD", "SPORTTERY_HHAD"].includes(market.marketKey)).map((market) => {
    const value = (key: string) => { const odds = market.selections.find((item) => item.selectionKey === key)?.odds; return odds == null ? "--" : oddsFormat.format(odds); };
    const label = market.marketKey === "SPORTTERY_HHAD" ? `让球(${market.lineValue != null && market.lineValue > 0 ? "+" : ""}${market.lineValue ?? "--"})` : "胜平负";
    return <div key={market.marketKey} className="grid grid-cols-[86px_repeat(3,1fr)] items-center gap-2 text-[10px]"><span className="text-slate-500">{label}</span><span><i className="mr-1 not-italic text-slate-600">胜</i>{value("HOME")}</span><span><i className="mr-1 not-italic text-slate-600">平</i>{value("DRAW")}</span><span><i className="mr-1 not-italic text-slate-600">负</i>{value("AWAY")}</span></div>;
  })}</div></div>;
}

export function MatchCard({ match, onRelationshipChange }: { match: MatchListItem; onRelationshipChange?: () => void }) {
  const router = useRouter();
  const [pending, setPending] = useState<"favorite" | "follow" | null>(null);
  const favoriteIds = useEngagementStore((state) => state.favoriteIds);
  const followIds = useEngagementStore((state) => state.followIds);
  const loadEngagement = useEngagementStore((state) => state.load);
  const toggleFavorite = useEngagementStore((state) => state.toggleFavorite);
  const toggleFollow = useEngagementStore((state) => state.toggleFollow);
  useEffect(() => { void loadEngagement(); }, [loadEngagement]);
  const state = statusConfig[match.displayStatus ?? match.status];
  const relationshipId = match.aggregatedMatchId ?? null;
  const favorite = Boolean(relationshipId && favoriteIds.includes(relationshipId));
  const followed = Boolean(relationshipId && followIds.includes(relationshipId));

  const relationship = async (event: React.MouseEvent, type: "favorite" | "follow") => {
    event.stopPropagation();
    if (!relationshipId) return;
    setPending(type);
    try {
      if (type === "favorite") await toggleFavorite(relationshipId); else await toggleFollow(relationshipId);
      onRelationshipChange?.();
    } catch (error) {
      if (error instanceof Error && error.message === "AUTH_REQUIRED") router.push("/login");
    } finally { setPending(null); }
  };
  const open = () => { if (match.matchId) router.push(`/match/${match.matchId}`); };

  return <article role={match.matchId ? "link" : undefined} tabIndex={match.matchId ? 0 : -1} onClick={open} onKeyDown={(event) => { if (event.key === "Enter") open(); }} className={`group relative flex min-w-0 flex-col overflow-hidden rounded-[20px] border border-white/[0.06] bg-[#091322]/64 p-4 transition duration-300 ${match.matchId ? "cursor-pointer hover:-translate-y-1 hover:border-cyan-300/16" : "cursor-default"}`}>
    <header className="flex items-start justify-between gap-3"><div className="flex flex-wrap items-center gap-2"><LeagueTag name={match.league} category={match.leagueCategory}/>{match.isJczq && <span className="rounded bg-red-400/10 px-1.5 py-0.5 text-[9px] text-red-300">竞彩</span>}{match.isBjd && <span className="rounded bg-cyan-400/10 px-1.5 py-0.5 text-[9px] text-cyan-300">北单</span>}</div><div className="flex items-center gap-1.5">{match.matchId && <><button type="button" disabled={pending != null} onClick={(event) => void relationship(event, "favorite")} aria-label={favorite ? "取消收藏" : "收藏比赛"} className={`grid h-8 w-8 place-items-center rounded-lg border transition ${favorite ? "border-amber-300/25 bg-amber-400/10 text-amber-300" : "border-white/[0.06] text-slate-600 hover:text-amber-300"}`}><Bookmark className={`h-3.5 w-3.5 ${favorite ? "fill-current" : ""}`}/></button><button type="button" disabled={pending != null} onClick={(event) => void relationship(event, "follow")} aria-label={followed ? "取消关注" : "关注比赛"} className={`grid h-8 w-8 place-items-center rounded-lg border transition ${followed ? "border-cyan-300/25 bg-cyan-400/10 text-cyan-300" : "border-white/[0.06] text-slate-600 hover:text-cyan-300"}`}><Bell className={`h-3.5 w-3.5 ${followed ? "fill-current" : ""}`}/></button></>}<span className={`ml-1 flex items-center gap-1.5 whitespace-nowrap text-[10px] ${state.style}`}><i className={`h-1.5 w-1.5 rounded-full ${state.dot}`}/>{state.label}{match.minute ? ` · ${match.minute}` : ""}</span></div></header>
    <div className="mt-2 min-h-4 text-[9px] text-slate-500">{match.jingcaiCode && <span>竞彩{match.jingcaiCode}</span>}{match.jingcaiCode && match.beidanCode && <span className="mx-2 text-slate-700">|</span>}{match.beidanCode && <span>北单{match.beidanCode}</span>}</div>
    <div className="my-5 grid grid-cols-[1fr_auto_1fr] items-center gap-3"><div className="flex min-w-0 items-center justify-end gap-2.5"><div className="min-w-0 text-right"><p className="truncate text-base font-semibold text-white md:text-lg">{match.home}</p><p className="mt-1 text-[9px] text-slate-600">主队</p></div><TeamLogo src={match.homeLogo} name={match.home} status={match.homeLogoStatus}/></div><div className="text-center"><p className="font-mono text-xl font-semibold text-white">{match.score ?? "VS"}</p><p className="mt-1 flex items-center justify-center gap-1 font-mono text-[10px] text-slate-500"><Clock3 className="h-3 w-3"/>{match.time}</p></div><div className="flex min-w-0 items-center gap-2.5"><TeamLogo src={match.awayLogo} name={match.away} status={match.awayLogoStatus}/><div className="min-w-0"><p className="truncate text-base font-semibold text-white md:text-lg">{match.away}</p><p className="mt-1 text-[9px] text-slate-600">客队</p></div></div></div>
    <OfficialOdds match={match}/>
    {match.dataAvailability?.bookmaker && <p className="mt-2 text-[9px] text-cyan-300/70">已接入海外市场赔率 · 详情中查看变化</p>}
    <footer className="mt-3 flex items-center justify-between gap-3 border-t border-white/[0.045] pt-3"><span className="text-[9px] text-slate-600">{match.matched ? (match.dataFreshness ? freshnessLabel[match.dataFreshness] : "赛事状态自动更新") : "数据匹配中 · 系统正在补全球队、赔率和分析数据"}</span><span className="flex items-center gap-1 whitespace-nowrap text-[10px] font-medium text-cyan-300">查看比赛<ArrowRight className="h-3.5 w-3.5"/></span></footer>
  </article>;
}
