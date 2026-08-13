"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BrainCircuit, LoaderCircle } from "lucide-react";
import { getAIPicks, type AIPick, type AIPicks as AIPicksData } from "@/services/phase7a";
import { completeDailyTask, recordAIHistory } from "@/services/retention";

const tone = { A: "bg-emerald-400/10 text-emerald-200", B: "bg-cyan-400/10 text-cyan-200", C: "bg-amber-400/10 text-amber-200" } as const;
export function AIPicks() {
  const [data,setData]=useState<AIPicksData|null>(null),[loading,setLoading]=useState(true);
  useEffect(()=>{let active=true;getAIPicks().then((value)=>{if(active)setData(value)}).catch(()=>{if(active)setData(null)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[]);
  const track=(matchId:number)=>{void recordAIHistory(matchId,"VIEW_PICK").then(()=>completeDailyTask("VIEW_PICK")).catch(()=>undefined)};
  const rows=data?.formalPicks?.length ? data.formalPicks : data?.observationPicks ?? data?.data ?? [];
  const observation=!data?.formalPicks?.length && rows.length>0;
  return <section><div className="mb-3 flex items-center gap-2"><BrainCircuit className="h-4 w-4 text-cyan-300"/><div><h2 className="text-base font-semibold text-white">今日 AI 精选</h2><p className="mt-1 text-[10px] text-slate-500">正式标准保持不变；不足时明确展示观察级候选</p></div></div>
    {data&&<div className="mb-3 flex flex-wrap gap-3 text-[10px] text-slate-500"><span>正式精选 {data.summary?.formalCount??0} 场</span><span>观察机会 {data.summary?.observationCount??0} 场</span><span>扫描赛事 {data.summary?.officialMatches??0} 场</span><span>下次刷新 {data.nextRefreshAt?new Date(data.nextRefreshAt).toLocaleTimeString("zh-CN",{hour:"2-digit",minute:"2-digit"}):"--"}</span></div>}
    {observation&&<p className="mb-3 rounded-xl border border-amber-300/10 bg-amber-300/[0.035] p-3 text-xs text-amber-100">观察级 · 尚未达到正式精选标准</p>}
    {loading?<div className="grid min-h-28 place-items-center rounded-2xl border border-white/[0.05]"><LoaderCircle className="h-5 w-5 animate-spin text-cyan-300"/></div>:rows.length?<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">{rows.map((pick)=><PickCard key={pick.matchId} pick={pick} observation={observation} onOpen={track}/>)}</div>:<div className="rounded-2xl border border-dashed border-white/[0.07] p-8 text-center"><p className="text-sm text-slate-300">今日暂无可分析赛事</p><p className="mt-2 text-xs text-slate-500">赛事、球队、赔率与历史数据正在持续补全</p></div>}
  </section>;
}
function PickCard({pick,observation,onOpen}:{pick:AIPick;observation:boolean;onOpen:(id:number)=>void}){return <Link onClick={()=>onOpen(pick.matchId)} href={`/match/${pick.matchId}#match-ai-analysis`} className={`rounded-2xl border p-4 transition ${observation?"border-amber-300/[0.1] bg-amber-300/[0.025] hover:border-amber-300/20":"border-cyan-300/[0.08] bg-gradient-to-br from-cyan-400/[0.035] to-transparent hover:border-cyan-300/20"}`}><div className="flex items-center justify-between gap-2"><span className="truncate text-[10px] text-slate-500">{pick.league}</span><span className={`rounded px-2 py-1 text-[10px] font-semibold ${tone[pick.grade]}`}>{observation?"观察级":`${pick.grade} 级`}</span></div><p className="mt-3 text-sm font-semibold text-white">{pick.home}<span className="mx-1.5 text-[9px] text-slate-600">VS</span>{pick.away}</p><div className="mt-4 flex items-end justify-between"><div><p className="text-[9px] text-slate-500">AI 综合指数</p><p className="font-mono text-2xl font-semibold text-cyan-100">{pick.score}</p></div><p className="text-[9px] text-slate-500">可信度 {pick.confidence}</p></div><p className="mt-3 line-clamp-2 text-[10px] leading-5 text-slate-300">{pick.direction} · {pick.summary}</p>{observation&&<p className="mt-2 line-clamp-2 text-[9px] leading-4 text-amber-200/70">未达正式标准：{pick.whyNotFormal}</p>}</Link>}
