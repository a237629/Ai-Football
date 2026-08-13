"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Radio, Search } from "lucide-react";
import { MatchCard } from "@/components/match/MatchCard";
import type { MatchListItem } from "@/components/match/types";
import { getOfficialMatches, type BusinessDayDataState, type OfficialMatchEndpoint, type OfficialMatchStats } from "@/services/official-matches";

type Mode = "all" | "jczq" | "bjd";
type Status = "all" | "live" | "upcoming";

const endpointByMode: Record<Mode, OfficialMatchEndpoint> = {
  all: "/matches/today",
  jczq: "/matches/jingcai",
  bjd: "/matches/beidan",
};
const emptyStats: OfficialMatchStats = {
  jingcaiCount: 0, beidanCount: 0, unionCount: 0, overlapCount: 0, matchedCount: 0, unmatchedCount: 0,
  officialSnapshotCount: 0, scheduledCount: 0, liveCount: 0, finishedCount: 0, activeCount: 0,
  jingcai: { snapshotTotal: 0, scheduled: 0, live: 0, finished: 0, active: 0, currentOfficialFeedCount: null },
  beidan: { snapshotTotal: 0, scheduled: 0, live: 0, finished: 0, active: 0, currentOfficialFeedCount: null },
  unionSnapshotTotal: 0, unionActiveTotal: 0,
};

function MatchSkeleton() {
  return <div className="grid gap-4 xl:grid-cols-2">{Array.from({ length: 4 }, (_, index) => <div key={index} className="h-[330px] animate-pulse rounded-[20px] border border-white/[0.05] bg-white/[0.025]"/>)}</div>;
}

export function TodayMatches() {
  const [matches, setMatches] = useState<MatchListItem[]>([]);
  const [stats, setStats] = useState<OfficialMatchStats>(emptyStats);
  const [businessDate, setBusinessDate] = useState("");
  const [dataState, setDataState] = useState<BusinessDayDataState>("DATA_INITIALIZING");
  const [matchCoverage, setMatchCoverage] = useState({ officialUniqueMatches: 0, matchedUniqueMatches: 0, unmatchedEntries: 0 });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [mode, setMode] = useState<Mode>("all");
  const [status, setStatus] = useState<Status>("all");
  const [league, setLeague] = useState<string>("all");
  const [query, setQuery] = useState("");

  const load = async (nextMode: Mode, date?: string, silent = false) => {
    if (!silent) setLoading(true);
    setLoadError("");
    try {
      const result = await getOfficialMatches(endpointByMode[nextMode], date);
      setMatches(result.matches);
      setStats(result.stats);
      setBusinessDate(result.businessDate);
      setDataState(result.dataState);
      setMatchCoverage(result.matchCoverage);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "赛事数据加载失败，请稍后重试");
    } finally { if (!silent) setLoading(false); }
  };

  useEffect(() => { const requestedDate = new URLSearchParams(window.location.search).get("date") ?? undefined; void load("all", requestedDate); }, []);

  useEffect(() => {
    if (!businessDate) return;
    const timer = window.setInterval(() => { void load(mode, businessDate, true); }, 60_000);
    return () => window.clearInterval(timer);
  }, [businessDate, mode]);

  const changeMode = (nextMode: Mode) => {
    if (nextMode === mode || loading) return;
    setMode(nextMode);
    setLeague("all");
    void load(nextMode, businessDate);
  };

  const modeOptions: Array<[Mode, string, number]> = [
    ["all", "全部赛事", stats.unionCount],
    ["jczq", "竞彩", stats.jingcaiCount],
    ["bjd", "北单", stats.beidanCount],
  ];
  const statusOptions: Array<[Status, string]> = [["all", "全部"], ["live", "进行中"], ["upcoming", "未开始"]];
  const leagues = useMemo(() => Array.from(new Set(matches.map((item) => item.league))).sort((a, b) => a.localeCompare(b, "zh-CN")), [matches]);
  const list = useMemo(() => {
    const term = query.trim().toLowerCase();
    const filtered = matches.filter((item) => {
      const statusMatched = status === "all" || item.status === status || (status === "upcoming" && item.status === "matching");
      return statusMatched && (league === "all" || item.league === league) && (!term || item.home.toLowerCase().includes(term) || item.away.toLowerCase().includes(term) || item.league.toLowerCase().includes(term));
    });
    if (mode === "jczq") return filtered.sort((a, b) => Number(a.jingcaiCode ?? Number.MAX_SAFE_INTEGER) - Number(b.jingcaiCode ?? Number.MAX_SAFE_INTEGER));
    if (mode === "bjd") return filtered.sort((a, b) => Number(a.beidanCode ?? Number.MAX_SAFE_INTEGER) - Number(b.beidanCode ?? Number.MAX_SAFE_INTEGER));
    return filtered.sort((a, b) => String(a.kickoffTimeUtc ?? "").localeCompare(String(b.kickoffTimeUtc ?? "")));
  }, [matches, status, league, query, mode]);
  const emptyMessage = dataState === "DATA_INITIALIZING" ? "今日赛事数据正在同步"
    : dataState === "NO_OFFICIAL_MARKETS" ? "今日暂无官方赛事"
    : dataState === "SOURCE_ERROR" ? "官方赛事源暂时异常，正在等待安全重试"
    : "当前筛选条件下暂无赛事";

  if (loading && matches.length === 0) return <main className="space-y-4"><div className="h-28 animate-pulse rounded-[20px] border border-white/[0.05] bg-white/[0.025]"/><MatchSkeleton/></main>;

  return <main className="space-y-4">
    <header className="flex min-h-[62px] flex-wrap items-end justify-between gap-4">
      <div><div className="flex items-center gap-2"><h2 className="text-xl font-semibold text-white">今日赛事</h2><span className="flex items-center gap-1.5 rounded-full bg-emerald-400/[0.07] px-2.5 py-1 text-[9px] text-emerald-300"><Radio className="h-3 w-3"/>官方赛事</span></div><p className="mt-2 text-[10px] text-slate-500">比赛状态、比分与市场数据将自动更新</p></div>
      <div className="text-right"><p className="flex items-center justify-end gap-1.5 text-xs text-slate-300"><CalendarDays className="h-3.5 w-3.5 text-cyan-300"/>{businessDate || "--"}</p><p className="mt-1 font-mono text-[9px] text-slate-600">当前 {stats.activeCount} 场 · {stats.liveCount} 场进行中</p><p className="mt-1 font-mono text-[9px] text-amber-300/70">赛事匹配 {matchCoverage.matchedUniqueMatches} / {matchCoverage.officialUniqueMatches} · 待匹配 Entry {matchCoverage.unmatchedEntries}</p></div>
    </header>

    <section className="overflow-hidden rounded-[20px] border border-white/[0.055] bg-[#091424]/58">
      <div className="flex min-h-[62px] flex-wrap items-center justify-between gap-3 border-b border-white/[0.05] px-4 py-3">
        <div className="flex items-center gap-1.5">{modeOptions.map(([value, label, count]) => <button key={value} type="button" disabled={loading} onClick={() => changeMode(value)} className={`min-w-[86px] rounded-lg px-3 py-2 text-[10px] font-medium transition ${mode === value ? "bg-emerald-400/10 text-emerald-300" : "text-slate-500 hover:bg-white/[0.03]"}`}>{label} <span className="font-mono">{count}</span></button>)}<span className="mx-2 h-4 w-px bg-white/[0.06]"/>{statusOptions.map(([value, label]) => <button key={value} type="button" onClick={() => setStatus(value)} className={`rounded-lg px-3 py-2 text-[10px] ${status === value ? "bg-cyan-400/10 text-cyan-200" : "text-slate-500"}`}>{label}</button>)}</div>
        <label className="flex h-9 w-56 items-center gap-2 rounded-xl border border-white/[0.06] px-3 text-slate-500"><Search className="h-3.5 w-3.5"/><input aria-label="搜索球队、联赛、比赛" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索球队、联赛、比赛" className="min-w-0 flex-1 bg-transparent text-[10px] text-slate-300 outline-none"/></label>
      </div>
      <div className="terminal-scroll flex overflow-x-auto px-4 py-3"><div className="flex min-w-max items-center gap-2"><span className="mr-1 text-[9px] text-slate-600">赛事分类</span><button type="button" onClick={() => setLeague("all")} className={`rounded-lg px-3 py-2 text-[10px] ${league === "all" ? "bg-blue-400/10 text-blue-200" : "text-slate-500"}`}>全部赛事 {matches.length}</button>{leagues.map((name) => <button key={name} type="button" onClick={() => setLeague(name)} className={`rounded-lg px-3 py-2 text-[10px] ${league === name ? "bg-blue-400/10 text-blue-200" : "text-slate-500"}`}>{name} {matches.filter((item) => item.league === name).length}</button>)}</div></div>
    </section>

    {loadError && <div className="rounded-xl border border-red-400/10 bg-red-400/[0.04] px-4 py-3 text-xs text-red-300">{loadError}</div>}
    <div className="relative min-h-[330px]">
      <section className={`grid gap-4 transition-opacity duration-200 xl:grid-cols-2 ${loading ? "pointer-events-none opacity-35" : "opacity-100"}`}>{list.map((match) => <MatchCard key={match.displayId ?? match.id} match={match}/>)}{list.length === 0 && !loading && <div className="col-span-full rounded-[20px] border border-dashed border-white/[0.07] py-16 text-center text-sm text-slate-500">{emptyMessage}</div>}</section>
      {loading && <div className="absolute inset-x-0 top-0 z-10"><MatchSkeleton/></div>}
    </div>
  </main>;
}
