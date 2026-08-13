"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Database, LoaderCircle, Search } from "lucide-react";
import { getOddsMonitor, type MonitorKind, type OddsMonitorLine, type OddsMonitorMatch, type OddsMonitorResponse } from "@/services/odds-monitor";
import { AppDatePicker } from "@/components/ui/AppDatePicker";
import { AppSelect } from "@/components/ui/AppSelect";

const config = {
  european: { title: "欧赔监控", description: "海外胜平负 · MATCH_WINNER", empty: "暂无海外欧赔数据", tab: "european" },
  asian: { title: "亚盘监控", description: "亚洲让球 · ASIAN_HANDICAP", empty: "暂无海外亚盘数据", tab: "asian" },
  totals: { title: "大小球监控", description: "大小球 · OVER_UNDER", empty: "暂无海外大小球数据", tab: "total" },
} as const;
const freshnessLabel = { CURRENT: "数据最新", STALE: "数据延迟", UNKNOWN: "更新时间未知" } as const;
const number = new Intl.NumberFormat("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
const keys = { european: ["HOME", "DRAW", "AWAY"], asian: ["HOME", "AWAY"], totals: ["OVER", "UNDER"] } as const;

function value(line: OddsMonitorLine, key: string) { return line.selections.find((item) => item.selectionKey === key)?.odds ?? null; }
function price(input: number | null) { return input == null ? "--" : number.format(input); }
function lineValue(line: OddsMonitorLine) { return line.lineValue == null ? line.lineRaw ?? (line.lineKey === "NO_LINE" ? "—" : line.lineKey) : `${line.lineValue > 0 ? "+" : ""}${Number(line.lineValue.toFixed(4))}`; }
function time(input: string | null) { return input ? input.replace("T", " ").slice(0, 16) : "--"; }
function Delta({ value }: { value: number | null | undefined }) { if (value == null) return <span className="text-slate-600">首次采集</span>; const arrow = value > 0 ? "↑" : value < 0 ? "↓" : "→"; return <span className={value > 0 ? "text-red-300" : value < 0 ? "text-emerald-300" : "text-slate-400"}>{arrow} {Math.abs(value).toFixed(3)}</span>; }

function MarketTable({ group, kind }: { group: OddsMonitorMatch; kind: MonitorKind }) {
  const columns = kind === "european" ? ["公司", "主胜", "平", "客胜", "较首次采集", "更新"] : kind === "asian" ? ["公司", "盘口", "主", "客", "赔率变化", "更新"] : ["公司", "盘口", "大", "小", "赔率变化", "更新"];
  return <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left"><thead><tr className="border-b border-white/[0.06] text-[9px] text-slate-600">{columns.map((column) => <th key={column} className="px-3 py-2 font-medium">{column}</th>)}</tr></thead><tbody>{group.bookmakers.flatMap(({ bookmaker, freshness, lines }) => {
    const visible = kind === "totals" ? lines : [lines[0]];
    return visible.map((line, index) => <tr key={line.identityHash} className="border-b border-white/[0.035] text-[10px] last:border-0"><td className="px-3 py-3"><p className="font-medium text-slate-200">{index === 0 ? bookmaker.displayName : "↳"}</p>{index === 0 && bookmaker.displayName !== bookmaker.englishName && <p className="text-[8px] text-slate-600">{bookmaker.englishName}</p>}</td>{kind !== "european" && <td className="px-3 py-3 font-mono text-cyan-200">{lineValue(line)}{line.lineIdentity === "PRIMARY_LINE_CANDIDATE" && <span className="ml-2 rounded bg-amber-400/10 px-1.5 py-0.5 text-[8px] text-amber-200">参考主盘</span>}</td>}{keys[kind].map((key) => <td key={key} className="px-3 py-3"><span className="font-mono text-slate-100">{price(value(line, key))}</span><span className="ml-2 text-[9px]"><Delta value={line.change[key]}/></span></td>)}<td className="px-3 py-3"><span className={freshness === "CURRENT" ? "text-emerald-300" : freshness === "STALE" ? "text-amber-300" : "text-slate-500"}>{freshnessLabel[freshness]}</span><p className="mt-1 text-[8px] text-slate-700">源 {time(line.sourceUpdatedAt)}</p></td></tr>);
  })}</tbody></table></div>;
}

function MatchModule({ group, kind }: { group: OddsMonitorMatch; kind: MonitorKind }) {
  const meta = config[kind];
  return <article className="overflow-hidden rounded-2xl border border-white/[0.06] bg-[#091422]/72"><header className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.05] p-4"><div><div className="flex flex-wrap items-center gap-2"><span className="text-sm font-semibold text-white">{group.match.homeTeam.nameZh} <span className="mx-1 text-slate-600">VS</span> {group.match.awayTeam.nameZh}</span>{group.officialMarkets.includes("JINGCAI") && <span className="rounded bg-red-400/10 px-1.5 py-0.5 text-[9px] text-red-300">竞彩</span>}{group.officialMarkets.includes("BEIDAN") && <span className="rounded bg-cyan-400/10 px-1.5 py-0.5 text-[9px] text-cyan-300">北单</span>}</div><p className="mt-1 text-[10px] text-slate-500">{group.match.league.nameZh} · {time(group.match.kickoffTimeBeijing)}</p><p className="mt-2 text-[10px] text-cyan-200">{group.summary}</p></div>{group.match.matchId && <Link href={`/match/${group.match.matchId}?odds=${meta.tab}#match-odds`} className="rounded-lg bg-cyan-400/10 px-3 py-2 text-[10px] text-cyan-200">查看详情 →</Link>}</header><MarketTable group={group} kind={kind}/></article>;
}

export function OddsMonitorPage({ kind }: { kind: MonitorKind }) {
  const meta = config[kind];
  const [response, setResponse] = useState<OddsMonitorResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState({ businessDate: "", league: "", bookmaker: "", freshness: "", marketIdentity: "", sort: "kickoff", search: "" });
  useEffect(() => { let active = true; setLoading(true); setError(""); const timer = window.setTimeout(() => { getOddsMonitor(kind, { ...filters, businessDate: filters.businessDate || undefined, pageSize: 50 }).then((result) => { if (active) { setResponse(result); setFilters((current) => current.businessDate ? current : { ...current, businessDate: result.businessDate }); } }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "赔率数据读取失败"); }).finally(() => { if (active) setLoading(false); }); }, 150); return () => { active = false; window.clearTimeout(timer); }; }, [kind, filters.businessDate, filters.league, filters.bookmaker, filters.freshness, filters.marketIdentity, filters.sort, filters.search]);
  const bookmakers = useMemo(() => response?.filters.bookmakers ?? [], [response]);
  const set = (key: keyof typeof filters, value: string) => setFilters((current) => ({ ...current, [key]: value }));
  return <main className="space-y-5"><header><p className="text-[10px] tracking-[.18em] text-cyan-300/60">赔率监控</p><h2 className="mt-2 text-2xl font-semibold text-white">{meta.title}</h2><p className="mt-1 text-xs text-slate-500">{meta.description} · 按比赛聚合展示</p></header>
    <section className="grid gap-2 rounded-2xl border border-white/[0.06] bg-white/[0.015] p-3 sm:grid-cols-2 xl:grid-cols-7"><AppDatePicker value={filters.businessDate} onChange={(value) => set("businessDate", value)}/><AppSelect ariaLabel="联赛" value={filters.league} onValueChange={(value) => set("league", value)} options={[{value:"",label:"全部联赛"},...(response?.filters.leagues ?? []).map((item)=>({value:item,label:item}))]}/><AppSelect ariaLabel="博彩公司" value={filters.bookmaker} onValueChange={(value) => set("bookmaker", value)} options={[{value:"",label:"全部公司"},...bookmakers.map((item)=>({value:item,label:item}))]}/><AppSelect ariaLabel="数据状态" value={filters.freshness} onValueChange={(value) => set("freshness", value)} options={[{value:"",label:"全部状态"},{value:"CURRENT",label:"数据最新"},{value:"STALE",label:"数据延迟"},{value:"UNKNOWN",label:"更新时间未知"}]}/><AppSelect ariaLabel="市场身份" value={filters.marketIdentity} onValueChange={(value) => set("marketIdentity", value)} options={[{value:"",label:"竞彩+北单"},{value:"JINGCAI",label:"竞彩"},{value:"BEIDAN",label:"北单"}]}/><AppSelect ariaLabel="排序" value={filters.sort} onValueChange={(value) => set("sort", value)} options={[{value:"kickoff",label:"开赛时间"},{value:"movement",label:"异动程度"},{value:"updated",label:"最近更新"}]}/><label className="flex h-10 items-center gap-2 rounded-xl border border-white/[0.08] bg-[#081523] px-3"><Search className="h-3.5 w-3.5 text-slate-500"/><input value={filters.search} onChange={(event) => set("search", event.target.value)} placeholder="搜索" className="min-w-0 flex-1 bg-transparent text-[10px] text-slate-300 outline-none"/></label></section>
    {loading && <div className="grid min-h-64 place-items-center"><LoaderCircle className="h-6 w-6 animate-spin text-cyan-300"/></div>}{!loading && error && <div className="rounded-2xl border border-red-400/15 bg-red-400/[0.04] p-6 text-sm text-red-200">{error}</div>}{!loading && !error && response?.status === "NO_ODDS_DATA" && <section className="grid min-h-64 place-items-center rounded-2xl border border-dashed border-white/[0.08] text-center"><div><Database className="mx-auto h-7 w-7 text-slate-600"/><p className="mt-3 text-sm text-slate-300">{meta.empty}</p><p className="mt-1 text-[10px] text-slate-600">当前筛选范围内没有可展示记录</p></div></section>}{!loading && !error && response?.status === "READY" && <><div className="flex flex-wrap items-center justify-between gap-3 text-[10px] text-slate-600"><span>共 {response.total} 场比赛</span><span>当前 {response.stats.current} · 延迟 {response.stats.stale} · 未知 {response.stats.unknown}</span></div><section className="grid gap-4 xl:grid-cols-2">{response.data.map((group) => <MatchModule key={group.match.matchId ?? group.match.homeTeam.nameZh} group={group} kind={kind}/>)}</section></>}
  </main>;
}
