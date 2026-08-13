"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Activity, Bell, CalendarClock, ChevronDown, CircleDot, Database, LoaderCircle, Radio, Trophy } from "lucide-react";
import { TeamLogo } from "@/components/match/TeamLogo";
import type { MatchListItem } from "@/components/match/types";
import { getMatches, type BusinessDayDataState, type MatchListStats } from "@/services/matches";
import { getDashboardOdds, type DashboardOddsResponse } from "@/services/odds-monitor";
import { useEngagementStore } from "@/store/engagement-store";
import { Phase7aDashboard } from "@/components/dashboard/Phase7aDashboard";
import { AIPicks } from "@/components/dashboard/AIPicks";
import { UserGrowthHome } from "@/components/dashboard/UserGrowthHome";

const emptyStats: MatchListStats = { jingcaiCount: 0, beidanCount: 0, unionCount: 0, overlapCount: 0, matchedCount: 0, unmatchedCount: 0, liveCount: 0, scheduledCount: 0, activeCount: 0 };
const marketLabel = { MATCH_WINNER: "欧赔", ASIAN_HANDICAP: "亚盘", OVER_UNDER: "大小球" } as const;

function tags(match: MatchListItem) { return <span className="flex gap-1">{match.isJczq && <i className="rounded bg-red-400/10 px-1.5 py-0.5 not-italic text-[9px] text-red-300">竞彩</i>}{match.isBjd && <i className="rounded bg-cyan-400/10 px-1.5 py-0.5 not-italic text-[9px] text-cyan-300">北单</i>}</span>; }
function countdown(kickoff?: string) {
  if (!kickoff) return "时间待确认";
  const minutes = Math.floor((new Date(kickoff).getTime() - Date.now()) / 60_000);
  if (minutes <= 0) return "即将开赛";
  if (minutes < 60) return `${minutes} 分钟后`;
  const hours = Math.floor(minutes / 60); return hours < 24 ? `${hours} 小时 ${minutes % 60} 分后` : `${Math.floor(hours / 24)} 天后`;
}
function officialHad(match: MatchListItem) {
  const had = match.sportteryOdds?.find((item) => item.marketKey === "SPORTTERY_HAD");
  if (!had) return null;
  const value = (key: string) => had.selections.find((item) => item.selectionKey === key)?.odds?.toFixed(2) ?? "--";
  return `胜 ${value("HOME")}　平 ${value("DRAW")}　负 ${value("AWAY")}`;
}

export function Dashboard() {
  const [matches, setMatches] = useState<MatchListItem[]>([]);
  const [stats, setStats] = useState<MatchListStats>(emptyStats);
  const [businessDate, setBusinessDate] = useState("");
  const [dataState, setDataState] = useState<BusinessDayDataState>("DATA_INITIALIZING");
  const [matchCoverage, setMatchCoverage] = useState({ officialUniqueMatches: 0, matchedUniqueMatches: 0, unmatchedEntries: 0 });
  const [odds, setOdds] = useState<DashboardOddsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusOpen, setStatusOpen] = useState(false);
  const followIds = useEngagementStore((state) => state.followIds);
  const loadEngagement = useEngagementStore((state) => state.load);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const current = await getMatches();
        const market = current.dataState === "READY" ? await getDashboardOdds(current.jingCaiDate) : null;
        if (!active) return;
        setMatches(current.matches); setStats(current.stats); setBusinessDate(current.jingCaiDate); setDataState(current.dataState); setMatchCoverage(current.matchCoverage); setOdds(market);
      } catch (reason) { if (active) setError(reason instanceof Error ? reason.message : "首页数据读取失败"); }
      finally { if (active) setLoading(false); }
    })();
    void loadEngagement();
    return () => { active = false; };
  }, [loadEngagement]);

  const upcoming = useMemo(() => matches.filter((item) => item.status === "upcoming" || item.status === "matching").sort((a, b) => (a.kickoffTimeUtc ?? "").localeCompare(b.kickoffTimeUtc ?? "")).slice(0, 8), [matches]);
  const movementByMatch = useMemo(() => new Map((odds?.movements ?? []).map((item) => [item.match.matchId, item])), [odds]);
  const featured = useMemo(() => matches.filter((item) => item.matchId && item.dataAvailability?.bookmaker && movementByMatch.has(item.matchId)).sort((a, b) => (movementByMatch.get(b.matchId!)?.movementScore ?? 0) - (movementByMatch.get(a.matchId!)?.movementScore ?? 0)).slice(0, 4), [matches, movementByMatch]);
  const followed = matches.filter((item) => item.matchId && followIds.includes(item.matchId)).slice(0, 5);
  const latest = odds?.movements.map((item) => item.latestAt).filter((item): item is string => Boolean(item)).sort().at(-1);
  const overview = [
    { label: "今日赛事", value: stats.unionCount, icon: Trophy, tone: "text-violet-300" },
    { label: "今日竞彩", value: stats.jingcaiCount, icon: Radio, tone: "text-red-300" },
    { label: "今日北单", value: stats.beidanCount, icon: CalendarClock, tone: "text-cyan-300" },
    { label: "当前 LIVE", value: stats.liveCount, icon: CircleDot, tone: "text-emerald-300" },
    { label: "未开始", value: stats.scheduledCount, icon: Activity, tone: "text-blue-300" },
  ];
  const dataStateText = dataState === "DATA_INITIALIZING" ? "今日赛事数据正在同步"
    : dataState === "READY" ? "今日官方赛事数据已就绪"
    : dataState === "NO_OFFICIAL_MARKETS" ? "今日暂无官方赛事"
    : "官方赛事源暂时异常，正在等待安全重试";

  if (loading) return <div className="grid min-h-[55vh] place-items-center"><LoaderCircle className="h-7 w-7 animate-spin text-cyan-300"/></div>;
  return <motion.main initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="homepage-readable space-y-6 pb-8">
    <header className="flex flex-wrap items-start justify-between gap-4"><div><p className="type-secondary tracking-[.14em] text-cyan-300/60">AI 足球交易实验室</p><h1 className="type-page-title mt-2 font-semibold text-white">今日足球市场</h1><p className="type-secondary mt-1 text-slate-500">中国彩票业务日 {businessDate}</p></div><div className="relative"><button type="button" onClick={() => setStatusOpen((value) => !value)} className="type-secondary flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-slate-300"><Database className="h-3.5 w-3.5 text-emerald-300"/>数据状态<ChevronDown className="h-3.5 w-3.5"/></button>{statusOpen && <div className="type-secondary absolute right-0 top-11 z-20 w-64 rounded-xl border border-white/[0.08] bg-[#081321]/95 p-4 shadow-2xl backdrop-blur-xl"><p className="text-emerald-300">● 赛事数据已连接</p><p className={matches.some((item) => item.dataAvailability?.sporttery) ? "mt-2 text-emerald-300" : "mt-2 text-slate-500"}>● 体彩数据 {matches.some((item) => item.dataAvailability?.sporttery) ? "已采集" : "当前业务日暂无"}</p><p className={odds?.status === "READY" ? "mt-2 text-emerald-300" : "mt-2 text-slate-500"}>● 海外赔率 {odds?.status === "READY" ? "已连接" : "暂无"}</p><p className="mt-3 border-t border-white/[0.06] pt-3 text-slate-500">最近更新：{latest ? new Date(latest).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" }) : "--"}</p></div>}</div></header>

    {error && <div className="type-secondary rounded-xl border border-amber-300/10 bg-amber-400/[0.03] px-4 py-3 text-amber-100">赛事服务暂时不可用，AI 产品摘要仍可正常查看。</div>}
    <div className={`rounded-xl border px-4 py-3 text-xs ${dataState === "READY" ? "border-emerald-300/10 bg-emerald-400/[0.035] text-emerald-200" : dataState === "SOURCE_ERROR" ? "border-red-300/10 bg-red-400/[0.035] text-red-200" : "border-cyan-300/10 bg-cyan-400/[0.035] text-cyan-200"}`}>{dataStateText}</div>
    {dataState === "READY" && <Link href="/matches/today" className="flex items-center justify-between rounded-xl border border-amber-300/10 bg-amber-400/[0.025] px-4 py-3 text-xs text-amber-100/80"><span>赛事匹配 {matchCoverage.matchedUniqueMatches} / {matchCoverage.officialUniqueMatches}</span><span className="text-[10px] text-amber-200/60">{matchCoverage.unmatchedEntries ? `${matchCoverage.unmatchedEntries} 条官方记录正在匹配 · 查看` : "全部已匹配"}</span></Link>}
    <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">{overview.map(({ label, value, icon: Icon, tone }) => <article key={label} className="rounded-2xl border border-white/[0.055] bg-[#091424]/58 p-4"><div className={`flex items-center gap-2 text-[10px] ${tone}`}><Icon className="h-3.5 w-3.5"/>{label}</div><p className="mt-3 font-mono text-3xl font-semibold text-white">{dataState === "DATA_INITIALIZING" ? "--" : value}</p></article>)}</section>
    <AIPicks/>
    <UserGrowthHome/>

    <section><div className="mb-3 flex items-end justify-between"><div><h2 className="text-base font-semibold text-white">即将开赛</h2><p className="mt-1 text-[10px] text-slate-500">按官方开赛时间排序</p></div><Link href="/matches/today" className="text-[10px] text-cyan-300">查看全部 →</Link></div><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">{upcoming.map((match) => <Link key={match.displayId ?? match.id} href={match.matchId ? `/match/${match.matchId}` : "/matches/today"} className="rounded-2xl border border-white/[0.055] bg-[#091424]/55 p-4 transition hover:border-cyan-300/15"><div className="flex items-center justify-between"><span className="text-[10px] text-slate-500">{match.league}</span>{tags(match)}</div><div className="mt-4 flex items-center justify-between gap-2"><div className="flex min-w-0 items-center gap-2"><TeamLogo src={match.homeLogo} name={match.home}/><span className="truncate text-xs text-slate-200">{match.home}</span></div><span className="text-[9px] text-slate-700">VS</span><div className="flex min-w-0 flex-row-reverse items-center gap-2"><TeamLogo src={match.awayLogo} name={match.away}/><span className="truncate text-xs text-slate-200">{match.away}</span></div></div><div className="mt-4 flex items-center justify-between text-[9px]"><span className="text-blue-300">{countdown(match.kickoffTimeUtc)}</span><span className="text-slate-600">体彩 {match.dataAvailability?.sporttery ? "✓" : "--"} · 海外 {match.dataAvailability?.bookmaker ? "✓" : "--"}</span></div></Link>)}{!upcoming.length && <p className="col-span-full rounded-2xl border border-dashed border-white/[0.07] py-10 text-center text-xs text-slate-500">{dataStateText}</p>}</div></section>

    <section><div className="mb-3"><h2 className="text-base font-semibold text-white">今日重点赛事</h2><p className="mt-1 text-[10px] text-slate-500">官方赛事中已存在海外赔率变化的比赛，仅作市场数据展示</p></div><div className="grid gap-4 xl:grid-cols-2">{featured.map((match) => { const movement = movementByMatch.get(match.matchId!); return <Link key={match.matchId} href={`/match/${match.matchId}?odds=${movement?.marketKey === "MATCH_WINNER" ? "european" : movement?.marketKey === "ASIAN_HANDICAP" ? "asian" : "total"}#match-odds`} className="rounded-2xl border border-cyan-300/[0.08] bg-gradient-to-br from-cyan-400/[0.035] to-transparent p-4"><div className="flex items-center justify-between"><span className="text-xs text-slate-400">{match.league} · {match.time}</span>{tags(match)}</div><p className="mt-3 text-base font-semibold text-white">{match.home}<span className="mx-2 text-xs text-slate-600">VS</span>{match.away}</p>{officialHad(match) && <p className="mt-3 rounded-lg bg-red-400/[0.04] px-3 py-2 font-mono text-[10px] text-red-200">体彩 {officialHad(match)}</p>}<div className="mt-3 flex items-center justify-between"><span className="text-[10px] text-slate-500">海外 {movement ? marketLabel[movement.marketKey] : "赔率"}</span><span className="text-[10px] text-cyan-200">{movement?.summary}</span></div></Link>; })}{!featured.length && <p className="col-span-full rounded-2xl border border-dashed border-white/[0.07] py-10 text-center text-xs text-slate-500">暂无同时满足官方身份与真实赔率变化的重点赛事</p>}</div></section>

    <section><div className="mb-3"><h2 className="text-base font-semibold text-white">市场异动榜</h2><p className="mt-1 text-[10px] text-slate-500">全部基于 Odds V2 较首次采集变化，不代表投注建议</p></div><div className="grid gap-3 lg:grid-cols-2">{(odds?.movements ?? []).slice(0, 8).map((movement) => <Link key={`${movement.marketKey}-${movement.match.matchId}`} href={movement.match.matchId ? `/match/${movement.match.matchId}?odds=${movement.marketKey === "MATCH_WINNER" ? "european" : movement.marketKey === "ASIAN_HANDICAP" ? "asian" : "total"}#match-odds` : "#"} className="flex min-w-0 items-center justify-between gap-4 rounded-xl border border-white/[0.05] bg-white/[0.018] p-3"><div className="min-w-0"><p className="truncate text-xs text-slate-200">{movement.match.homeTeam.nameZh} vs {movement.match.awayTeam.nameZh}</p><p className="mt-1 text-[9px] text-slate-600">{movement.match.league.nameZh} · {marketLabel[movement.marketKey]}</p></div><div className="max-w-[58%] text-right"><p className="text-[10px] text-cyan-200">{movement.summary}</p><p className="mt-1 text-[9px] text-slate-600">异动幅度 {movement.movementScore.toFixed(3)}</p></div></Link>)}</div></section>

    <section><div className="mb-3 flex items-center gap-2"><Bell className="h-4 w-4 text-cyan-300"/><h2 className="text-base font-semibold text-white">我的关注</h2></div>{followed.length ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{followed.map((match) => <Link key={match.matchId} href={`/match/${match.matchId}`} className="rounded-xl border border-white/[0.05] bg-white/[0.018] p-4"><p className="text-xs text-slate-200">{match.home} vs {match.away}</p><p className="mt-2 text-[9px] text-slate-600">{match.league} · {match.time}</p></Link>)}</div> : <div className="rounded-xl border border-dashed border-white/[0.07] py-8 text-center text-xs text-slate-500">暂未关注比赛</div>}</section>
    <Phase7aDashboard/>
  </motion.main>;
}
