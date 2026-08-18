"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import * as echarts from "echarts";
import { AlertTriangle, BarChart3, Bot, Check, ChevronRight, LoaderCircle, LockKeyhole, ShieldCheck, Sparkles, Target } from "lucide-react";
import {
  createPersonalChallenge,
  createSubscriptionOrder,
  getExperiments,
  getMembership,
  getMembershipOverview,
  getPublicChallenge,
  getTodayAnalysis,
  getTodayCombos,
  getTradingSummary,
  sandboxPaySubscription,
  type AnalysisSnapshot,
  type Challenge,
  type ComboPlan,
  type MembershipCatalog,
  type MembershipOverview,
} from "@/services/phase7a";
import { AppSelect } from "@/components/ui/AppSelect";
import { RiskFlagLabel } from "@/components/ui/RiskFlagLabel";
import { SubscriptionLifecyclePanel } from "./SubscriptionLifecyclePanel";
import {getManualPaymentConfig,trackCommercialEvent,type ManualPaymentConfig} from "@/services/manual-payment";

const card = "rounded-2xl border border-white/[0.07] bg-[#091524]/70 p-4 sm:p-5";
const tierLabel: Record<string, string> = { FORMAL: "正式级", OBSERVATION: "观察级", DAILY_CANDIDATE: "日常候选级", RESEARCH: "研究级", NONE: "无有效级别" };
const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
const money = (value?: number | null) => `¥${Number(value ?? 0).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const modeLabel: Record<string, string> = { CONSERVATIVE: "稳健", BALANCED: "平衡", AGGRESSIVE: "激进" };
const comboTypeLabel: Record<string, string> = { TWO_LEG_STANDARD: "二串一", TWO_LEG_MIXED: "二串混合", THREE_LEG_STANDARD: "三串一" };
const marketLabel: Record<string, string> = { SPORTTERY_HAD: "胜平负", SPORTTERY_HHAD: "让球胜平负", SPORTTERY_CRS: "比分", SPORTTERY_TTG: "总进球", SPORTTERY_HAFU: "半全场" };
const selectionLabel: Record<string, string> = { HOME: "主胜", DRAW: "平", AWAY: "客胜", LOCKED_FOR_PRO: "会员可见" };

function Shell({ eyebrow, title, description, children }: { eyebrow?: string; title: string; description: string; children: React.ReactNode }) {
  return <main className="phase-ui3-readable min-w-0 space-y-6 overflow-x-clip pb-10">
    <header>{eyebrow && <p className="type-secondary tracking-[.14em] text-cyan-300/70">{eyebrow}</p>}<h1 className="type-page-title mt-2 font-semibold text-white">{title}</h1><p className="type-body mt-2 max-w-3xl text-slate-400">{description}</p></header>
    {children}
    <p className="type-secondary border-t border-white/[0.06] pt-4 text-slate-500">AI 分析与模拟实验仅用于数据研究和娱乐参考，不代表真实收益，不提供投注、代购或资金托管服务。</p>
  </main>;
}

function Loading() { return <div className="grid min-h-[42vh] place-items-center"><LoaderCircle className="h-7 w-7 animate-spin text-cyan-300" /></div>; }
function Empty({ title, text }: { title: string; text: string }) { return <div className={`${card} py-12 text-center`}><AlertTriangle className="mx-auto h-6 w-6 text-amber-300/70"/><p className="type-card-title mt-3 text-slate-200">{title}</p><p className="type-secondary mt-2 text-slate-500">{text}</p></div>; }

function AnalysisCard({ item }: { item: AnalysisSnapshot }) {
  const rows = [["主胜", item.probabilities.home], ["平局", item.probabilities.draw], ["客胜", item.probabilities.away]] as const;
  return <Link href={`/match/${item.matchId}#match-ai-analysis`} className={`${card} block transition hover:border-cyan-300/20`}>
    <p className="type-secondary text-slate-500">{item.match.league}</p><h2 className="type-card-title mt-2 font-semibold text-white">{item.match.home.name}<span className="mx-2 text-slate-600">VS</span>{item.match.away.name}</h2>
    <div className="mt-4 grid grid-cols-3 gap-2">{rows.map(([label, value]) => <div key={label} className="rounded-xl bg-white/[0.025] p-3 text-center"><p className="type-secondary text-slate-500">{label}</p><p className="mt-1 font-mono text-lg text-white">{percent(value)}</p></div>)}</div>
    <div className="type-secondary mt-4 flex flex-wrap items-center gap-2"><span className="rounded bg-cyan-300/[0.05] px-2 py-1 text-cyan-200">置信度 {item.confidence}</span><span className="rounded bg-emerald-300/[0.06] px-2 py-1 text-emerald-200">数据完整度 {item.dataCompleteness}</span>{item.riskFlags.slice(0, 3).map((flag) => <RiskFlagLabel key={flag} flag={flag}/>)}</div>
  </Link>;
}

export function AnalysisPage({ featured = false }: { featured?: boolean }) {
  const [data, setData] = useState<AnalysisSnapshot[] | null>(null);
  const [sort, setSort] = useState<"confidence" | "kickoff" | "completeness">("confidence");
  useEffect(() => { getTodayAnalysis(featured).then((row) => setData(row.data)).catch(() => setData([])); }, [featured]);
  const sorted = useMemo(() => [...(data ?? [])].sort((a, b) => sort === "kickoff" ? a.kickoff.localeCompare(b.kickoff) : sort === "completeness" ? b.dataCompleteness - a.dataCompleteness : b.confidence - a.confidence), [data, sort]);
  return <Shell eyebrow="AI 分析" title={featured ? "AI 精选" : "今日 AI 分析"} description="固定规则与结构化模型输出；所有特征在生成时冻结，并严格使用开赛前已获得的数据。">
    <div className="w-full sm:w-52"><AppSelect ariaLabel="分析排序" value={sort} onValueChange={(value) => setSort(value as typeof sort)} options={[{ value: "confidence", label: "按置信度" }, { value: "kickoff", label: "按开赛时间" }, { value: "completeness", label: "按数据完整度" }]}/></div>
    {!data ? <Loading/> : sorted.length ? <section className="grid gap-4 lg:grid-cols-2">{sorted.map((item) => <AnalysisCard key={item.id} item={item}/>)}</section> : <Empty title="今日暂无分析" text="当前没有满足展示条件的模型结论。"/>}
  </Shell>;
}

function ComboCard({ combo, observation = false }: { combo: ComboPlan; observation?: boolean }) {
  const locked = combo.legs.some((leg) => leg.selection === "LOCKED_FOR_PRO");
  const nonFormal = combo.qualification !== "FORMAL" || observation;
  return <article className={`${card} ${nonFormal ? "border-amber-300/15 bg-amber-300/[0.025]" : "border-cyan-300/10"}`}>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><span className={`type-secondary rounded-lg px-2.5 py-1 ${nonFormal ? "bg-amber-300/10 text-amber-200" : "bg-cyan-300/[0.08] text-cyan-200"}`}>{tierLabel[combo.qualification] ?? combo.qualification}</span><h2 className="type-card-title mt-3 font-semibold text-white">{modeLabel[combo.riskMode] ?? combo.riskMode} · {comboTypeLabel[combo.comboType] ?? combo.comboType}</h2></div><div className="text-right"><p className="type-secondary text-slate-500">组合赔率</p><p className="type-metric mt-1 font-mono text-white">{combo.totalOdds.toFixed(2)}</p></div></div>
    <div className="mt-4 space-y-3">{combo.legs.map((leg) => <div key={leg.id} className="rounded-xl bg-white/[0.025] p-3"><p className="type-body truncate font-medium text-slate-100">{leg.officialCode ? `${leg.officialCode} · ` : ""}{leg.match?.home} vs {leg.match?.away}</p><div className="type-secondary mt-2 flex flex-wrap gap-x-4 gap-y-1 text-slate-400"><span>玩法：{marketLabel[leg.marketType] ?? "体彩玩法"}</span><span>方向：{selectionLabel[leg.selection] ?? leg.selection}</span>{leg.lineValue != null && <span>让球：{leg.lineValue > 0 ? "+" : ""}{leg.lineValue}</span>}<span>锁定赔率：{leg.officialOdds.toFixed(2)}</span></div></div>)}</div>
    <div className="type-secondary mt-4 grid gap-2 sm:grid-cols-2"><p className="rounded-lg bg-cyan-300/[0.04] p-3 text-cyan-100">模型组合概率 {percent(combo.modelHitProbability)}<br/>数据完整度 {combo.dataCompleteness} · 置信度 {combo.confidence}</p><p className="rounded-lg bg-emerald-300/[0.04] p-3 text-emerald-100">虚拟投入 {money(combo.virtualExample.amount)}<br/>理论返还 {money(combo.virtualExample.theoreticalReturn)}</p></div>
    {nonFormal && <p className="type-secondary mt-4 rounded-xl border border-amber-300/10 bg-amber-300/[0.04] p-3 text-amber-100">{tierLabel[combo.qualification] ?? combo.qualification} · {combo.notice ?? "仅供研究观察，不作为正式级信号。"}</p>}
    {locked && <Link href="/membership" className="type-body mt-4 flex items-center justify-center gap-2 rounded-xl bg-violet-300 px-4 py-3 font-medium text-slate-950"><LockKeyhole className="h-4 w-4"/>解锁完整方案</Link>}
  </article>;
}

export function ComboPage() {
  const [amount, setAmount] = useState(100);
  const [mode, setMode] = useState<"CONSERVATIVE" | "BALANCED" | "AGGRESSIVE">("CONSERVATIVE");
  const [data, setData] = useState<Awaited<ReturnType<typeof getTodayCombos>> | null>(null);
  useEffect(() => { getTodayCombos(amount).then(setData).catch(() => setData({ status: "NO_PLAN", count: 0, totalAvailable: 0, access: "FREE", marketAvailability: {}, officialPlans: [], observationPlans: [], researchPlans: [], data: [], disclaimer: "" })); }, [amount]);
  const official = data?.officialPlans.filter((plan) => plan.riskMode === mode) ?? [];
  const observation = (data?.observationPlans ?? []).filter((plan) => plan.riskMode === mode);
  const research = (data?.researchPlans ?? []).filter((plan) => plan.riskMode === mode);
  return <Shell title="今日组合" description="综合今日赛事基本面、体彩赔率与市场变化，筛选不同风险等级的组合方案。">
    <div className="flex flex-wrap justify-between gap-3"><div className="flex flex-wrap gap-2">{(["CONSERVATIVE", "BALANCED", "AGGRESSIVE"] as const).map((key) => <button key={key} type="button" onClick={() => setMode(key)} className={`type-body rounded-xl px-4 py-2 ${mode === key ? "bg-violet-300 font-medium text-slate-950" : "bg-white/[0.04] text-slate-300"}`}>{modeLabel[key]}</button>)}</div><div className="flex flex-wrap gap-2">{[20, 50, 100, 200].map((value) => <button key={value} type="button" onClick={() => setAmount(value)} className={`type-secondary rounded-xl px-3 py-2 ${amount === value ? "bg-cyan-300 text-slate-950" : "bg-white/[0.04] text-slate-300"}`}>虚拟 {money(value)}</button>)}</div></div>
    {!data ? <Loading/> : <>{official.length > 0 && <section><h2 className="type-section-title mb-3 font-semibold text-white">正式级组合</h2><div className="grid gap-4 xl:grid-cols-2">{official.map((plan) => <ComboCard key={plan.id} combo={plan}/>)}</div></section>}{observation.length > 0 && <section><h2 className="type-section-title mb-2 font-semibold text-white">观察级组合</h2><p className="type-secondary mb-3 text-slate-400">组合腿中存在观察级信号，不计入正式级信号。</p><div className="grid gap-4 xl:grid-cols-2">{observation.map((plan) => <ComboCard key={plan.id} combo={plan}/>)}</div></section>}{research.length > 0 && <section><h2 className="type-section-title mb-2 font-semibold text-white">研究级组合</h2><p className="type-secondary mb-3 text-slate-400">组合腿中存在日常候选级信号，仅供研究记录。</p><div className="grid gap-4 xl:grid-cols-2">{research.map((plan) => <ComboCard key={plan.id} combo={plan}/>)}</div></section>}{!official.length && !observation.length && !research.length && <Empty title="今日暂无正式级信号" text="当前没有满足正式、观察或研究条件的真实组合；今日不行动。"/>}</>}
    {!!Object.keys(data?.marketAvailability ?? {}).length && <section className={card}><h2 className="type-card-title text-slate-200">体彩玩法覆盖</h2><div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">{Object.entries(data?.marketAvailability ?? {}).map(([key, value]) => <div key={key} className="rounded-xl bg-white/[0.025] p-3"><p className="type-secondary text-slate-500">{marketLabel[key] ?? "体彩玩法"}</p><p className="mt-1 font-mono text-xl text-white">{value}</p></div>)}</div></section>}
  </Shell>;
}

const challengeStatus: Record<string, string> = { WIN: "盈利", LOSS: "亏损", NO_ACTION: "未出手", NO_ACTION_LOCKED: "未出手", VOID: "作废", PENDING: "待结算", LOCKED: "待结算", UPCOMING: "未开始", DRAFT: "未开始" };

function ChallengeChart({ data }: { data: Challenge }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const duration = data.durationDays ?? 30;
    const balances = data.balanceCurve ?? [];
    const balanceByDay = new Map(balances.map((point, index) => [index + 1, point.balance]));
    const target = new Map((data.targetCurve ?? []).map((row) => [row.day, row.balance]));
    const chart = echarts.init(ref.current, undefined, { renderer: "svg" });
    const finiteMoney=(value:unknown)=>{const number=Number(value);return Number.isFinite(number)?money(number):"--"};
    chart.setOption({ grid: { left: 72, right: 18, top: 58, bottom: 58 }, tooltip: { trigger: "axis", backgroundColor: "#081523", borderColor: "rgba(103,232,249,.18)", textStyle: { color: "#cbd5e1", fontSize: 14 }, valueFormatter: finiteMoney }, legend: { top: 10, left: 0, textStyle: { color: "#94a3b8", fontSize: 13 }, data: ["资产曲线", "目标曲线"] }, xAxis: { type: "category", boundaryGap: false, data: Array.from({ length: duration }, (_, index) => `第${index + 1}天`), axisLabel: { color: "#64748b", fontSize: 13, interval: duration > 20 ? 4 : 1 }, axisLine: { lineStyle: { color: "rgba(148,163,184,.12)" } } }, yAxis: { type: "value", axisLabel: { color: "#64748b", fontSize: 13, formatter: finiteMoney }, splitLine: { lineStyle: { color: "rgba(148,163,184,.07)" } } }, series: [{ name: "资产曲线", type: "line", connectNulls: false, symbolSize: 7, data: Array.from({length:duration},(_,index)=>{const value=balanceByDay.get(index+1);return Number.isFinite(Number(value))?Number(value):null}), lineStyle: { width: 3, color: "#67e8f9" }, itemStyle: { color: "#67e8f9" } }, { name: "目标曲线", type: "line", showSymbol: false, data: Array.from({ length: duration }, (_, index) => {const value=target.get(index + 1);return Number.isFinite(Number(value))?Number(value):null}), lineStyle: { width: 2, type: "dashed", color: "#a78bfa" } }] });
    const observer = new ResizeObserver(() => chart.resize()); observer.observe(ref.current); return () => { observer.disconnect(); chart.dispose(); };
  }, [data]);
  return <div ref={ref} className="h-[350px] w-full sm:h-[420px]" role="img" aria-label="资产曲线与目标曲线"/>;
}

function ChallengeProgressBase({ data }: { data: Challenge }) {
  const calendar = Array.from({ length: data.durationDays ?? 30 }, (_, index) => data.calendar?.[index] ?? { date: `第${index + 1}天`, status: "UPCOMING" });
  return <section className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]"><article className={`${card} min-w-0 overflow-hidden`}><div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="type-card-title text-white">挑战资产走势</h2><p className="type-secondary mt-1 text-slate-500">图中仅保留资产与目标两条线</p></div><div className="type-secondary flex gap-5"><span className="text-slate-400">当前虚拟资产 <b className="ml-1 text-cyan-200">{money(data.currentBalance)}</b></span><span className="text-slate-400">目标虚拟资产 <b className="ml-1 text-violet-200">{money(data.targetBalance)}</b></span></div></div><ChallengeChart data={data}/></article><article className={`${card} self-start`}><h2 className="type-card-title text-white">挑战日历</h2><div className="mt-4 grid grid-cols-6 gap-2">{calendar.map((day, index) => { const label = challengeStatus[day.status] ?? "未开始"; return <div key={`${day.date}-${index}`} title={`第${index + 1}天 · ${label}`} aria-label={`第${index + 1}天，${label}`} className={`grid aspect-square place-items-center rounded-lg text-sm ${day.status === "WIN" ? "bg-emerald-300/15 text-emerald-200" : day.status === "LOSS" ? "bg-red-300/15 text-red-200" : day.status.startsWith("NO_ACTION") ? "bg-amber-300/10 text-amber-200" : ["PENDING", "LOCKED"].includes(day.status) ? "bg-cyan-300/10 text-cyan-200" : "bg-white/[0.025] text-slate-500"}`}>{index + 1}</div>; })}</div><div className="type-secondary mt-4 flex flex-wrap gap-x-3 gap-y-1"><span className="text-emerald-300">绿：盈利</span><span className="text-red-300">红：亏损</span><span className="text-amber-300">黄：未出手</span><span className="text-cyan-300">青：待结算</span><span className="text-slate-500">灰：未开始 / 作废</span></div></article></section>;
}

function ChallengeProgress({ data }: { data: Challenge }) {
  const duration=data.durationDays??30;
  const calendar=Array.from({length:duration},(_,index)=>data.calendar?.[index]??{date:`第 ${index+1} 天`,status:"UPCOMING"});
  const [selected,setSelected]=useState(0);
  const day=calendar[Math.min(selected,calendar.length-1)];
  const balance=day?.balanceAfter;
  return <div className="space-y-4"><ChallengeProgressBase data={data}/><section className={card}><h2 className="type-card-title text-white">查看当天记录</h2><div className="mt-4 flex flex-wrap gap-2">{calendar.map((row,index)=><button type="button" key={`${row.date}-${index}`} onClick={()=>setSelected(index)} className={`rounded-lg px-3 py-2 text-xs transition ${selected===index?"bg-cyan-300 text-slate-950":"bg-white/[0.04] text-slate-300"}`}>Day{index+1}</button>)}</div><div className="mt-4 rounded-xl bg-white/[0.025] p-4"><p className="text-sm text-white">Day{selected+1} · {day?.date}</p><p className="mt-2 text-xs leading-6 text-slate-400">状态：{challengeStatus[day?.status]??"未开始"} · 计划层级：{tierLabel[day?.planLevel??"NONE"]??day?.planLevel??"无有效级别"}<br/>虚拟投入：{money(day?.virtualStake)} · 锁定组合赔率：{day?.lockedTotalOdds==null?"--":Number(day.lockedTotalOdds).toFixed(2)} · 理论返还：{money(day?.theoreticalReturn)}<br/>结果：{day?.result?challengeStatus[day.result]??day.result:"待结算"} · 盈亏：{day?.profitLoss==null?"--":money(day.profitLoss)}{balance==null?"":` · 当日资产 ${money(balance)}`}</p><div className="mt-3 space-y-2">{day?.detail?.combo?.legs?.map(leg=><div key={leg.id} className="rounded-lg border border-white/[0.05] p-3 text-xs text-slate-300"><p className="text-white">{leg.lotteryCode||leg.officialCode||"--"} · {leg.displayMatchName||`${leg.match?.home} vs ${leg.match?.away}`}</p><p className="mt-1 text-slate-500">{leg.leagueNameZh||leg.match?.league} · {leg.kickoffTime?new Date(leg.kickoffTime).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",hour12:false}):"--"} · {leg.marketLabel||marketLabel[leg.marketType]||leg.marketType} · {leg.selectionLabel||selectionLabel[leg.selection]||leg.selection} · {Number(leg.officialOdds).toFixed(2)}</p></div>)}</div></div></section></div>;
}

function PersonalChallengeBuilder() {
  const [initialBalance, setInitialBalance] = useState(1000); const [targetAmount,setTargetAmount]=useState(3000); const [durationDays, setDurationDays] = useState(30); const [riskMode, setRiskMode] = useState("BALANCED"); const [message, setMessage] = useState("");
  const targetMultiple=initialBalance>0?targetAmount/initialBalance:0;
  const submit = async () => { if(initialBalance<100||targetAmount<=initialBalance){setMessage("请输入有效本金，目标金额必须高于本金。");return}setMessage("正在校验会员与真实市场…"); try { const result = await createPersonalChallenge({ initialBalance, durationDays, targetMultiple, riskMode, allowedMarkets: ["SPORTTERY_HAD", "SPORTTERY_HHAD"] }); setMessage(`创建成功 · 挑战编号 ${result.challengeId}`); } catch { setMessage("创建未完成：个人挑战需要 Pro+，并且只能选择当前已有真实数据的体彩市场。"); } };
  const inputClass="mt-2 w-full rounded-xl border border-white/[0.08] bg-black/20 px-3 py-2.5 text-sm text-white";
  return <section className={card}><div className="flex items-center gap-2"><LockKeyhole className="h-5 w-5 text-violet-300"/><h2 className="type-card-title text-white">创建我的 AI 挑战 · Pro+</h2></div><div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><label className="text-sm text-slate-300">初始本金<input type="number" min={100} max={100000} value={initialBalance} onChange={e=>setInitialBalance(Number(e.target.value))} className={inputClass}/></label><label className="text-sm text-slate-300">目标金额<input type="number" min={101} value={targetAmount} onChange={e=>setTargetAmount(Number(e.target.value))} className={inputClass}/></label><label className="text-sm text-slate-300">挑战周期<AppSelect ariaLabel="挑战周期" value={String(durationDays)} onValueChange={v=>setDurationDays(Number(v))} options={[7,14,30,60].map(v=>({value:String(v),label:`${v} 天`}))} className="mt-2 w-full"/></label><label className="text-sm text-slate-300">风险等级<AppSelect ariaLabel="风险等级" value={riskMode} onValueChange={setRiskMode} options={[{ value: "CONSERVATIVE", label: "稳健" }, { value: "BALANCED", label: "平衡" }, { value: "AGGRESSIVE", label: "激进" }]} className="mt-2 w-full"/></label></div><div className="type-secondary mt-4 grid gap-2 rounded-xl bg-white/[0.025] p-4 sm:grid-cols-3"><p className="text-slate-400">目标虚拟资产<br/><b className="text-lg text-white">{money(targetAmount)}</b></p><p className="text-slate-400">单次最大虚拟投入<br/><b className="text-lg text-white">{money(initialBalance * 0.05)}</b></p><p className="text-slate-400">每日最大虚拟投入<br/><b className="text-lg text-white">{money(initialBalance * 0.08)}</b></p></div><button type="button" onClick={() => void submit()} className="type-body mt-4 rounded-xl bg-violet-300 px-5 py-3 font-medium text-slate-950">创建虚拟挑战</button>{message && <p className="type-secondary mt-3 text-slate-400">{message}</p>}</section>;
}

function ChallengePageBase() {
  const [data, setData] = useState<Challenge | null>(null); const [observations, setObservations] = useState<ComboPlan[]>([]);
  useEffect(() => { void Promise.all([getPublicChallenge().then(setData), getTodayCombos().then((row) => setObservations(row.observationPlans))]).catch(() => setData({ status: "ERROR" })); }, []);
  if (!data) return <Loading/>;
  return <Shell title="AI 公开挑战" description="30 日高风险虚拟模拟。每日选择可用层级最高且只包含真实体彩赔率的组合，所有投入和收益均为虚拟值。">{!data.id ? <Empty title="公开挑战尚未创建" text="当前还没有可展示的公开挑战。"/> : <><section className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[["当前进度", `第 ${data.day}/${data.durationDays} 天`], ["初始虚拟资产", money(data.initialBalance)], ["当前虚拟资产", money(data.currentBalance)], ["累计 P/L", money(data.cumulativeProfitLoss)]].map(([label, value]) => <div key={label} className={card}><p className="type-secondary text-slate-500">{label}</p><p className="mt-2 break-words font-mono text-xl text-white sm:text-2xl">{value}</p></div>)}</section><section className={card}><h2 className="type-card-title flex items-center gap-2 text-white"><Target className="h-5 w-5 text-cyan-300"/>今日虚拟计划</h2>{data.today && !data.today.status?.startsWith("NO_ACTION") ? <div className="mt-4 space-y-3"><p className="type-body text-slate-200">计划等级 {data.today.planLevel==="FORMAL"?"正式计划":data.today.planLevel==="OBSERVATION"?"观察计划":data.today.planLevel==="RESEARCH"?"研究计划":"无有效计划"} · 虚拟投入 {money(data.today.virtualStake)}{data.today.lockedTotalOdds == null ? "" : ` · 锁定组合赔率 ${Number(data.today.lockedTotalOdds).toFixed(2)}`} · 理论返还 {money(data.today.theoreticalReturn)}</p>{data.today.combo?.legs.map(leg=><div key={leg.id} className="rounded-xl bg-white/[0.025] p-3 text-xs text-slate-300">{leg.officialCode?`${leg.officialCode} · `:""}{leg.match?.home} vs {leg.match?.away} · {marketLabel[leg.marketType]??leg.marketType} · {selectionLabel[leg.selection]??leg.selection} · {Number(leg.officialOdds).toFixed(2)}</div>)}</div> : <p className="type-body mt-4 rounded-xl border border-amber-300/10 bg-amber-300/[0.03] p-4 text-amber-100">今日无可用真实市场计划<br/><span className="text-amber-200/70">原因：{data.noFormalPlanReason ?? "没有组合达到可用条件"}</span></p>}</section>{(!data.today || data.today.status?.startsWith("NO_ACTION")) && observations.length > 0 && <section><h2 className="type-section-title mb-2 font-semibold text-white">今日观察机会</h2><div className="grid gap-4 xl:grid-cols-2">{observations.slice(0, 2).map((plan) => <ComboCard key={plan.id} combo={plan} observation/>)}</div></section>}<ChallengeProgress data={data}/><PersonalChallengeBuilder/></>}</Shell>;
}

export function ChallengePage(){const[data,setData]=useState<Challenge|null>(null);useEffect(()=>{getPublicChallenge().then(setData).catch(()=>setData({status:"ERROR"}));},[]);if(!data)return <Loading/>;if(!data.id)return <Shell title="AI 公开挑战" description="创建虚拟挑战并持续观察资产曲线、目标曲线与每日记录。"><Empty title="暂无进行中的 AI 挑战" text="创建挑战后，本金、目标资产、每日变化和 Day1-Day30 日历会完整保留在这里。"/><PersonalChallengeBuilder/></Shell>;return <ChallengePageBase/>;}

export function ExperimentsPage({ reviews = false }: { reviews?: boolean }) {
  const [rows, setRows] = useState<Array<Record<string, unknown>> | null>(null); const [summary, setSummary] = useState<Record<string, unknown> | null>(null); const [locked, setLocked] = useState(false);
  useEffect(() => { if (reviews) getTradingSummary().then(setSummary).catch(() => setSummary({})); else getExperiments().then((result) => setRows(result.data)).catch(() => setLocked(true)); }, [reviews]);
  return <Shell title={reviews ? "策略复盘" : "实验记录"} description="仅记录虚拟仓位与冻结赔率；真实支付、投注和自动下单均未启用。">{reviews ? !summary ? <Loading/> : <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Object.entries(summary).filter(([, value]) => typeof value === "number").slice(0, 8).map(([key, value]) => <div key={key} className={card}><p className="type-secondary text-slate-500">{key}</p><p className="type-metric mt-2 font-mono text-white">{Number(value).toFixed(2)}</p></div>)}</section> : locked ? <Empty title="Pro+ 功能" text="登录并升级至 Pro+ 后可查看个人实验。"/> : !rows ? <Loading/> : rows.length ? <div className="space-y-3">{rows.map((row, index) => <div key={String(row.id ?? index)} className={card}><p className="type-body text-white">{marketLabel[String(row.marketType)] ?? "体彩玩法"} · {selectionLabel[String(row.selection)] ?? String(row.selection)}</p><p className="type-secondary mt-2 text-slate-500">赔率 {String(row.recordedOdds)} · 虚拟投入 {String(row.virtualStake)} · {String(row.status)}</p></div>)}</div> : <Empty title="暂无实验记录" text="系统不会自动创建模拟交易。"/>}</Shell>;
}

export function ModelPage() { return <Shell title="模型说明" description="可复现的结构化分析模型，所有结论均来自已保存的赛前数据。"><section className="grid gap-4 lg:grid-cols-2">{[[Bot, "模型集成", "市场模型、泊松模型（Poisson）、近期状态与球队实力按固定权重集成；缺失项只在可用模型之间重新分配权重。"], [ShieldCheck, "防止未来数据干扰", "每项输入都必须在分析生成前已经获得，同时分析生成时间必须早于比赛开球时间。"], [BarChart3, "概率输出", "模型计算比分矩阵，并生成胜平负、总进球、双方进球以及最可能比分。"], [AlertTriangle, "风险提示", "数据完整度、模型分歧、市场覆盖、赔率时效和市场波动都会作为中文风险提示展示。"]].map(([Icon, title, text]) => { const C = Icon as typeof Bot; return <article key={String(title)} className={card}><C className="h-5 w-5 text-cyan-300"/><h2 className="type-card-title mt-3 text-white">{String(title)}</h2><p className="type-body mt-2 text-slate-400">{String(text)}</p></article>; })}</section></Shell>; }

const entitlementLabel: Record<string, string> = { TODAY_MATCHES: "今日赛事", BASIC_ODDS: "基础赔率", ONE_DAILY_FULL_ANALYSIS: "每日一场完整分析", ONE_CONSERVATIVE_COMBO: "稳健组合摘要", PUBLIC_CHALLENGE_HISTORY: "公开挑战历史", ALL_ANALYSIS: "AI 完整分析", ALL_COMBOS: "今日完整组合", PUBLIC_CHALLENGE_CURRENT: "公开挑战完整方案", ODDS_HISTORY: "赔率历史", MARKET_MOVEMENT: "市场变化", PERSONAL_CHALLENGE: "个人挑战", TRADING_LAB: "交易实验室", EXPERIMENTS: "实验记录", ADVANCED_METRICS: "高级指标", Brier: "布里尔评分", LogLoss: "对数损失", CLV: "收盘线价值" };

// Kept for compatibility with the legacy route composition during the UI migration.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function LegacyMembershipPage() {
  const [catalog, setCatalog] = useState<MembershipCatalog | null>(null); const [overview, setOverview] = useState<MembershipOverview | null>(null);
  useEffect(() => {
    void Promise.allSettled([getMembership().then(setCatalog), getMembershipOverview().then(setOverview)]);
  }, []);
  if (!catalog || !overview) return <Loading/>;
  const statusRows = [["会员等级", overview.tier.replace("PRO_PLUS", "PRO+")], ["开通时间", overview.startedAt ? new Date(overview.startedAt).toLocaleDateString("zh-CN") : "暂无真实记录"], ["到期时间", overview.expiresAt ? new Date(overview.expiresAt).toLocaleDateString("zh-CN") : "暂无真实到期时间"], ["剩余天数", overview.daysRemaining == null ? "--" : `${overview.daysRemaining} 天`]];
  return <Shell title="会员中心" description="查看真实会员状态、我的 AI 挑战和当前可用权益。未记录的会员日期不会被系统补造。"><section className={card}><h2 className="type-section-title font-semibold text-white">会员状态</h2><div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">{statusRows.map(([label, value]) => <div key={label} className="rounded-xl bg-white/[0.025] p-4"><p className="type-secondary text-slate-500">{label}</p><p className="type-card-title mt-2 text-white">{value}</p></div>)}</div></section>{overview.personalChallenge && <section className={`${card} border-violet-300/15`}><div className="flex flex-wrap items-start justify-between gap-4"><div><p className="type-secondary text-violet-200">我的 AI 挑战</p><h2 className="type-section-title mt-1 font-semibold text-white">{overview.personalChallenge.name}</h2></div><Link href="/trading-lab/challenges" className="type-body flex items-center gap-1 text-cyan-200">进入挑战<ChevronRight className="h-4 w-4"/></Link></div><div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5">{[["初始虚拟资金", money(overview.personalChallenge.initialBalance)], ["当前虚拟资金", money(overview.personalChallenge.currentBalance)], ["累计 P/L", money(overview.personalChallenge.cumulativeProfitLoss)], ["ROI", percent(overview.personalChallenge.roi)], ["进度", `第 ${overview.personalChallenge.day}/${overview.personalChallenge.durationDays} 天`]].map(([label, value]) => <div key={label} className="rounded-xl bg-white/[0.025] p-3"><p className="type-secondary text-slate-500">{label}</p><p className="type-card-title mt-1 text-white">{value}</p></div>)}</div></section>}<section className="grid gap-4 lg:grid-cols-2"><article className={card}><h2 className="type-card-title flex items-center gap-2 text-white"><Check className="h-5 w-5 text-emerald-300"/>今日权益</h2><div className="mt-4 space-y-2">{Object.keys(overview.entitlements).map((feature) => <p key={feature} className="type-body flex items-center gap-2 text-slate-300"><Check className="h-4 w-4 text-emerald-300"/>{entitlementLabel[feature] ?? feature}</p>)}</div></article><article className={`${card} border-violet-300/15`}><h2 className="type-card-title flex items-center gap-2 text-white"><Sparkles className="h-5 w-5 text-violet-300"/>升级权益</h2><p className="type-body mt-3 text-slate-400">解锁今日完整组合、AI 完整分析、赔率历史、个人挑战和高级指标。</p><div className="mt-4 grid gap-2 sm:grid-cols-2">{["今日完整组合", "AI 完整分析", "赔率历史", "公开挑战方案", "个人挑战", "高级指标"].map((feature) => <p key={feature} className="type-secondary rounded-lg bg-violet-300/[0.05] p-2 text-violet-100">{feature}</p>)}</div></article></section><section className="grid gap-4 lg:grid-cols-3">{Object.entries(catalog.tiers).map(([tier, plan]) => <article key={tier} className={`${card} ${tier === overview.tier ? "border-cyan-300/25" : tier === "PRO_PLUS" ? "border-violet-300/20" : ""}`}><div className="flex items-center justify-between"><h2 className="type-section-title font-semibold text-white">{tier.replace("PRO_PLUS", "PRO+")}</h2>{tier === overview.tier && <span className="type-secondary rounded-full bg-cyan-300/10 px-2 py-1 text-cyan-200">当前方案</span>}</div><p className="type-metric mt-4 font-mono text-white">¥{plan.monthly}<span className="type-secondary text-slate-500"> / 月</span></p><p className="type-secondary mt-1 text-slate-500">年付 ¥{plan.yearly}</p><div className="mt-5 space-y-2">{plan.features.map((feature) => <p key={feature} className="type-secondary flex items-center gap-2 text-slate-300"><Check className="h-4 w-4 text-emerald-300"/>{entitlementLabel[feature] ?? feature}</p>)}</div><button disabled className="type-body mt-6 w-full rounded-xl bg-white/[0.04] py-3 text-slate-500">支付尚未开放</button></article>)}</section></Shell>;
}

const commercialEntitlementLabel:Record<string,string>={BASIC_MATCH_VIEW:"赛事基础数据",BASIC_ODDS_VIEW:"官方竞彩赔率",AI_BASIC_ANALYSIS:"基础 AI 分析",LIMITED_AI_ANALYSIS:"每日有限深度分析",LIMITED_AI_REVIEW:"每日有限 AI 复盘",AI_DEEP_ANALYSIS:"无限 AI 深度分析",UNLIMITED_AI_ANALYSIS:"深度分析不限查看次数",AI_PICKS_FULL:"AI 精选完整内容",AI_REVIEW_FULL:"完整 AI 历史复盘",ADVANCED_ODDS_TREND:"完整赔率趋势",ADVANCED_HISTORY:"高级历史分析",FULL_TEAM_COMPARISON:"完整球队状态对比",FULL_OBSERVATION_VIEW:"完整正式/观察分析",AI_CHALLENGE:"AI 挑战完整功能",PERSONAL_CHALLENGE:"个人虚拟挑战",ADVANCED_COMBO:"今日组合深度信息",STRATEGY_REVIEW:"策略复盘",EXPERIMENT_HISTORY:"实验记录",ADVANCED_RISK_METRICS:"高级风险指标",ADVANCED_HISTORICAL_METRICS:"高级历史状态指标",FULL_OBSERVATION_POOL:"完整观察候选池",CHALLENGE_ASSET_CURVE:"挑战资产曲线"};

export function MembershipPage(){
 const router=useRouter();
 const[catalog,setCatalog]=useState<MembershipCatalog|null>(null),[overview,setOverview]=useState<MembershipOverview|null>(null),[paymentConfig,setPaymentConfig]=useState<ManualPaymentConfig|null>(null),[period,setPeriod]=useState<"MONTH"|"YEAR">("MONTH"),[pending,setPending]=useState<string|null>(null),[message,setMessage]=useState("");
 const load=()=>Promise.allSettled([getMembership().then(setCatalog),getMembershipOverview().then(setOverview),getManualPaymentConfig().then(setPaymentConfig)]);
 useEffect(()=>{void load();void trackCommercialEvent("MEMBERSHIP_PAGE_VIEW")},[]);
 if(!catalog||!overview)return <Loading/>;
 const betaMessage=!paymentConfig?.paidBetaEnabled?"小规模 Beta 尚未开放。":paymentConfig.cohort==="NORMAL"?(paymentConfig.capacity?.isFull?"首批 Beta 名额已满。":"当前为邀请制 Beta，请等待管理员加入名单。"):"当前账号已获得 Beta 资格。";
 const buy=async(productCode:string)=>{setPending(productCode);setMessage("正在创建订单…");void trackCommercialEvent("UPGRADE_CLICK",productCode);try{const order=await createSubscriptionOrder(productCode);if(catalog.paymentMode==="ALIPAY_MANUAL"){router.push(`/payment/alipay/${encodeURIComponent(order.orderNo)}`);return}const paid=await sandboxPaySubscription(order.orderNo);setMessage(`Sandbox 升级完成：${paid.upgrade.previousPlan.replace("PRO_PLUS","PRO+")} → ${paid.upgrade.newPlan.replace("PRO_PLUS","PRO+")}（未产生真实扣款）`);await load();}catch{setMessage(catalog.paymentMode==="ALIPAY_MANUAL"?"当前为小规模付费 Beta，仅对白名单用户开放；已有待确认订单时请等待管理员核对。":"Sandbox 升级未完成，请确认当前方案与目标方案。")}finally{setPending(null)}};
 return <Shell title="会员中心" description="专业分析与决策实验室分层。会员等级不改变正式/观察结论的模型标准。">
  <section className={`${card} flex flex-wrap items-center justify-between gap-4`}><div><p className="type-secondary text-slate-500">当前方案</p><p className="type-section-title mt-1 font-semibold text-white">{overview.tier==="FREE"?"免费版":overview.tier.replace("PRO_PLUS","PRO+")}</p>{catalog.paymentMode==="ALIPAY_MANUAL"&&!paymentConfig?.purchaseAllowed&&<p className="mt-2 text-xs text-amber-200">{betaMessage}</p>}</div>{catalog.paymentMode!=="ALIPAY_MANUAL"&&<div className="grid grid-cols-2 rounded-xl border border-white/[0.08] bg-black/15 p-1">{(["MONTH","YEAR"]as const).map(value=><button key={value} onClick={()=>setPeriod(value)} className={`rounded-lg px-5 py-2 text-xs transition ${period===value?"bg-cyan-300 text-slate-950":"text-slate-400"}`}>{value==="MONTH"?"月付":"年付"}</button>)}</div>}</section>
  <section className="grid gap-4 lg:grid-cols-3">{(["FREE","PRO","PRO_PLUS"]as const).map(tier=>{const plan=catalog.tiers[tier],annual=catalog.paymentMode!=="ALIPAY_MANUAL"&&period==="YEAR",price=annual?plan.yearly:plan.monthly,code=annual?plan.yearlyProductCode:plan.monthlyProductCode,current=tier===overview.tier,canBuy=tier!=="FREE"&&(!current||catalog.paymentMode==="ALIPAY_MANUAL")&&(catalog.paymentMode!=="ALIPAY_MANUAL"||paymentConfig?.purchaseAllowed===true);return <article key={tier} className={`${card} relative ${tier==="PRO"?"border-cyan-300/25":tier==="PRO_PLUS"?"border-violet-300/25":""}`}>
   <div className="flex items-start justify-between gap-3"><div><h2 className="type-section-title font-semibold text-white">{plan.displayName}</h2><p className="type-secondary mt-2 min-h-10 leading-5 text-slate-400">{plan.positioning}</p></div>{tier!=="FREE"&&<span className={`rounded-full px-2.5 py-1 text-[10px] ${tier==="PRO"?"bg-cyan-300/10 text-cyan-200":"bg-violet-300/10 text-violet-200"}`}>{tier==="PRO"?"最受欢迎":"高级版"}</span>}</div>
   <p className="mt-5 font-mono text-4xl font-semibold text-white">¥{price}<span className="ml-1 text-xs font-normal text-slate-500">/{annual?"年":"月"}</span></p>{annual&&plan.yearlySavings>0&&<p className="mt-2 text-xs text-emerald-300">相比月付节省 ¥{plan.yearlySavings}</p>}
   <div className="mt-5 space-y-2">{plan.features.map(feature=><p key={feature} className="type-secondary flex items-start gap-2 text-slate-300"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300"/>{commercialEntitlementLabel[feature]??feature}</p>)}</div>
   <button data-testid={`buy-${code}`} disabled={!canBuy||pending!==null} onClick={()=>void buy(code)} className={`type-body mt-6 w-full rounded-xl py-3 font-medium ${canBuy?"bg-cyan-300 text-slate-950 disabled:opacity-50":"bg-white/[0.04] text-slate-500"}`}>{tier==="FREE"?"免费使用":catalog.paymentMode==="ALIPAY_MANUAL"&&!paymentConfig?.purchaseAllowed?(paymentConfig?.capacity?.isFull&&paymentConfig?.paidBetaEnabled?"首批名额已满":paymentConfig?.paidBetaEnabled?"邀请制 Beta":"Beta 尚未开放"):pending===code?"处理中…":catalog.paymentMode==="ALIPAY_MANUAL"?(current?`续费 ${plan.displayName}`:`立即开通 ${plan.displayName}`):(current?"当前方案":`Sandbox 升级 ${plan.displayName}`)}</button>
  </article>})}</section>
  <SubscriptionLifecyclePanel/>
  {message&&<p className="rounded-xl border border-cyan-300/10 bg-cyan-400/[0.025] p-4 text-xs text-cyan-100">{message}</p>}
  <p className="text-center text-[10px] text-slate-600">{catalog.disclaimer} 客户端提交金额不会作为订单定价依据。</p>
 </Shell>;
}
