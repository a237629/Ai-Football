"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowLeft, DatabaseZap, LoaderCircle, RefreshCw } from "lucide-react";
import { DetailTabs } from "@/components/match-detail/DetailTabs";
import { MatchHeader } from "@/components/match-detail/MatchHeader";
import { MatchAIAnalysis } from "@/components/match-detail/MatchAIAnalysis";
import { OddsCenter } from "@/components/match-detail/OddsCenter";
import { RiskWarnings } from "@/components/match-detail/RiskWarnings";
import { TeamIntelligence } from "@/components/match-detail/TeamIntelligence";
import { MatchEngagementActions } from "@/components/match/MatchEngagementActions";
import { AIDecisionAssistant } from "@/components/match-detail/AIDecisionAssistant";
import { getMatch } from "@/services/matches";
import { recordUserEvent } from "@/services/user-growth";

type LoadedMatch = Awaited<ReturnType<typeof getMatch>>;

export function MatchDetailPage({ id }: { id: string }) {
  const [data,setData]=useState<LoadedMatch|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState("");
  useEffect(()=>{let active=true;setLoading(true);setError("");getMatch(id).then(v=>{if(active)setData(v)}).catch(()=>{if(active)setError("比赛数据加载失败，请稍后重试")}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[id]);
  useEffect(()=>{void recordUserEvent("VIEW_MATCH",id);},[id]);
  if(loading)return <div className="grid min-h-[55vh] place-items-center text-center"><div><LoaderCircle className="mx-auto h-7 w-7 animate-spin text-cyan-300"/><p className="mt-3 text-sm text-slate-400">正在加载比赛数据...</p></div></div>;
  if(error||!data)return <div className="grid min-h-[55vh] place-items-center"><div className="rounded-2xl border border-red-300/10 bg-red-400/[0.035] p-8 text-center"><p className="text-sm text-red-200">{error||"比赛不存在"}</p><div className="mt-4 flex justify-center gap-2"><Link href="/matches/today" className="inline-flex items-center gap-2 rounded-lg bg-white/[0.05] px-4 py-2 text-xs text-slate-300"><ArrowLeft className="h-3.5 w-3.5"/>返回赛事列表</Link><button type="button" onClick={()=>location.reload()} className="inline-flex items-center gap-2 rounded-lg bg-cyan-400/10 px-4 py-2 text-xs text-cyan-200"><RefreshCw className="h-3.5 w-3.5"/>重新加载</button></div></div></div>;
  const officialOnly=data.match.resolutionLevel==="OFFICIAL_ONLY";
  return <motion.main initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} transition={{duration:.35}} className="space-y-4 pb-6">
    <Link href="/matches/today" className="inline-flex items-center gap-2 text-[11px] text-slate-500 transition hover:text-cyan-300"><ArrowLeft className="h-3.5 w-3.5"/>返回今日赛事</Link>
    <DetailTabs/>
    {!officialOnly&&<div className="flex justify-end"><MatchEngagementActions matchId={data.match.aggregatedMatchId}/></div>}
    <section id="match-overview" className="scroll-mt-32"><MatchHeader match={data.match}/></section>
    {data.match.oddsSource!==null&&<section id="match-odds" className="scroll-mt-32"><OddsCenter matchId={String(data.match.aggregatedMatchId)} oddsSource={data.match.oddsSource} sportteryOdds={data.match.sportteryOdds}/></section>}
    <section id="match-ai-analysis" className="scroll-mt-32 space-y-4">{officialOnly?<DataPending/>:<><AIDecisionAssistant matchId={String(data.match.aggregatedMatchId)}/><MatchAIAnalysis matchId={String(data.match.aggregatedMatchId)}/></>}</section>
    {!officialOnly&&<section id="match-intelligence" className="scroll-mt-32"><TeamIntelligence match={data.match}/></section>}
    <RiskWarnings warnings={data.riskWarnings}/>
  </motion.main>;
}

function DataPending(){return <div className="rounded-2xl border border-dashed border-cyan-300/10 bg-[#091524]/55 p-7 text-center"><DatabaseZap className="mx-auto h-6 w-6 text-cyan-300/60"/><p className="mt-3 text-sm font-medium text-slate-200">官方赛事已收录</p><p className="mt-2 text-xs leading-6 text-slate-500">球队情报与 AI 分析正在完成关联，比赛基本信息和已发布的竞彩赔率仍可正常查看。</p></div>}
