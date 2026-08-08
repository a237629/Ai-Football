"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Activity, ArrowLeft, BrainCircuit, Cross, ShieldAlert, TrendingDown, Users } from "lucide-react";
import { MarketChart } from "@/components/matches/MarketChart";

const times = ["赛前", "10'", "20'", "30'", "40'", "50'", "60'", "67'"];
const odds = [
  { label: "主胜", open: "1.68", live: "1.42", change: "-15.48%", tone: "text-emerald-300" },
  { label: "平局", open: "4.10", live: "4.80", change: "+17.07%", tone: "text-red-300" },
  { label: "客胜", open: "5.90", live: "8.20", change: "+38.98%", tone: "text-red-300" },
  { label: "亚洲盘", open: "-0.50", live: "-0.75", change: "升盘", tone: "text-cyan-300" },
  { label: "大小球", open: "2.75", live: "3.00", change: "升盘", tone: "text-amber-300" },
];

const matchRecords: Record<string, { league: string; venue: string; home: string; away: string; homeEn: string; awayEn: string; score: string; minute: string; probability: string; xg: string; rating: string; strategy: string }> = {
  "mci-che-20260807": { league: "英格兰超级联赛", venue: "伊蒂哈德球场", home: "曼彻斯特城", away: "切尔西", homeEn: "MANCHESTER CITY", awayEn: "CHELSEA", score: "2 : 1", minute: "67'", probability: "72.8%", xg: "1.84", rating: "A+", strategy: "曼城 -0.75" },
  "rso-vil-20260807": { league: "西班牙甲级联赛", venue: "阿诺埃塔球场", home: "皇家社会", away: "比利亚雷亚尔", homeEn: "REAL SOCIEDAD", awayEn: "VILLARREAL", score: "0 : 0", minute: "42'", probability: "51.4%", xg: "0.68", rating: "B+", strategy: "全场小于 2.25" },
  "b04-bvb-20260807": { league: "德国甲级联赛", venue: "拜耳竞技场", home: "勒沃库森", away: "多特蒙德", homeEn: "BAYER LEVERKUSEN", awayEn: "DORTMUND", score: "1 : 0", minute: "19'", probability: "63.7%", xg: "0.91", rating: "A", strategy: "勒沃库森 -0.50" },
};

function Panel({ title, code, children, className = "" }: { title: string; code: string; children: React.ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-white/[0.06] bg-[#091424]/62 p-4 backdrop-blur-xl ${className}`}><header className="mb-3 flex items-center justify-between"><div><h2 className="text-sm font-semibold text-slate-100">{title}</h2><p className="mt-0.5 font-mono text-[8px] tracking-[0.14em] text-slate-600">{code}</p></div><span className="flex items-center gap-1.5 text-[9px] text-emerald-300"><i className="status-pulse h-1.5 w-1.5 rounded-full bg-emerald-400" />实时</span></header>{children}</section>;
}

export function MatchDetail({ matchId }: { matchId: string }) {
  const match = matchRecords[matchId] ?? matchRecords["mci-che-20260807"];
  return <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .35 }} className="space-y-4 pb-6">
    <div className="flex items-center justify-between"><Link href="/dashboard" className="flex items-center gap-2 text-[10px] text-slate-500 transition hover:text-cyan-300"><ArrowLeft className="h-3.5 w-3.5" />返回赛事终端</Link><span className="font-mono text-[9px] text-slate-600">MATCH ID · {matchId.toUpperCase()}</span></div>
    <section className="relative overflow-hidden rounded-2xl border border-cyan-300/10 bg-gradient-to-r from-[#0a1729]/90 via-[#0b1726]/80 to-[#071521]/90 px-5 py-4 shadow-[0_22px_80px_-55px_rgba(34,211,238,.7)]"><div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/45 to-transparent" /><div className="flex flex-wrap items-center justify-between gap-4"><div><div className="flex items-center gap-2"><span className="rounded bg-blue-400/10 px-2 py-1 text-[9px] text-blue-200">{match.league}</span><span className="text-[9px] text-slate-600">{match.venue} · 2026-08-07</span></div><p className="mt-3 text-[10px] text-slate-500">实时比赛 · 数据同步中</p></div><div className="grid min-w-[360px] grid-cols-[1fr_auto_1fr] items-center gap-5 max-sm:min-w-0 max-sm:w-full"><div className="text-right"><p className="text-lg font-semibold text-white">{match.home}</p><p className="mt-1 text-[9px] text-slate-600">{match.homeEn}</p></div><div className="text-center"><p className="font-mono text-4xl font-semibold tracking-wider text-white">{match.score}</p><p className="mt-1 font-mono text-[10px] text-emerald-300">● {match.minute} LIVE</p></div><div><p className="text-lg font-semibold text-white">{match.away}</p><p className="mt-1 text-[9px] text-slate-600">{match.awayEn}</p></div></div><div className="grid grid-cols-3 gap-5 text-center"><div><p className="font-mono text-lg text-cyan-300">{match.probability}</p><p className="text-[8px] text-slate-600">AI主胜率</p></div><div><p className="font-mono text-lg text-slate-200">{match.xg}</p><p className="text-[8px] text-slate-600">实时xG</p></div><div><p className="font-mono text-lg text-emerald-300">{match.rating}</p><p className="text-[8px] text-slate-600">AI评级</p></div></div></div></section>
    <Panel title="实时盘口" code="LIVE MARKET BOARD"><div className="terminal-scroll overflow-x-auto"><div className="grid min-w-[680px] grid-cols-5 gap-px overflow-hidden rounded-xl border border-white/[0.05] bg-white/[0.05]">{odds.map((item) => <div key={item.label} className="bg-[#091321] px-3 py-3"><p className="text-[9px] text-slate-500">{item.label}</p><div className="mt-2 flex items-end justify-between"><div><p className="font-mono text-lg font-semibold text-white">{item.live}</p><p className="font-mono text-[8px] text-slate-600">初盘 {item.open}</p></div><span className={`font-mono text-[9px] ${item.tone}`}>{item.change}</span></div></div>)}</div></div></Panel>
    <div className="grid gap-4 xl:grid-cols-2">
      <Panel title="欧赔变化曲线" code="EUROPEAN ODDS MOVEMENT"><MarketChart labels={times} series={[{ name: "主胜", data: [1.68,1.62,1.58,1.55,1.56,1.49,1.46,1.42], color: "#22d3ee" },{ name: "平局", data: [4.1,4.18,4.24,4.32,4.4,4.52,4.66,4.8], color: "#f59e0b" },{ name: "客胜", data: [5.9,6.1,6.25,6.55,6.9,7.25,7.7,8.2], color: "#818cf8" }]} /></Panel>
      <Panel title="亚盘变化" code="ASIAN HANDICAP FLOW"><MarketChart labels={times} series={[{ name: "主队水位", data: [.96,.94,.92,.98,.91,.88,.86,.84], color: "#34d399" },{ name: "客队水位", data: [.90,.92,.94,.88,.95,.98,1,1.02], color: "#fb7185" }]} /><div className="mt-1 flex justify-between border-t border-white/[0.05] pt-2 text-[9px]"><span className="text-slate-500">盘口路径：主让0.50 → 主让0.75</span><span className="text-cyan-300">机构倾向 · 主队</span></div></Panel>
      <Panel title="大小球走势" code="TOTAL GOALS MARKET"><MarketChart labels={times} series={[{ name: "大球水位", data: [.92,.9,.88,.94,.89,.86,.84,.82], color: "#22d3ee" },{ name: "小球水位", data: [.94,.96,.98,.92,.97,1,1.02,1.04], color: "#a78bfa" }]} /><div className="mt-1 flex justify-between border-t border-white/[0.05] pt-2 text-[9px]"><span className="text-slate-500">2.75 → 3.00 · 成交热度 76%</span><span className="text-amber-300">进球预期上升</span></div></Panel>
      <Panel title="球队基本面" code="OPTA TEAM FUNDAMENTALS"><div className="grid grid-cols-[1fr_auto_1fr] items-center gap-x-4 gap-y-3 text-xs">{[["61%","控球率","39%"],["14","射门","7"],["6","射正","3"],["1.84","预期进球","0.72"],["8","危险进攻","4"]].map(([home,label,away]) => <div key={label} className="contents"><span className="text-right font-mono text-cyan-200">{home}</span><div className="w-28"><p className="text-center text-[9px] text-slate-600">{label}</p><div className="mt-1 h-0.5 bg-gradient-to-r from-cyan-400 via-slate-700 to-violet-400" /></div><span className="font-mono text-violet-200">{away}</span></div>)}</div></Panel>
    </div>
    <div className="grid gap-4 xl:grid-cols-[.85fr_1.15fr]">
      <Panel title="伤停信息" code="SQUAD AVAILABILITY"><div className="space-y-2">{[{team:"曼城",name:"凯文·德布劳内",detail:"腿筋伤势 · 缺阵",color:"text-red-300"},{team:"切尔西",name:"里斯·詹姆斯",detail:"状态评估 · 出战存疑",color:"text-amber-300"},{team:"切尔西",name:"韦斯利·福法纳",detail:"膝部伤势 · 缺阵",color:"text-red-300"}].map(item=><div key={item.name} className="flex items-center justify-between rounded-lg bg-white/[0.02] px-3 py-2.5"><div className="flex items-center gap-2"><Cross className={`h-3.5 w-3.5 ${item.color}`} /><div><p className="text-xs text-slate-300">{item.name}</p><p className="mt-0.5 text-[8px] text-slate-600">{item.team}</p></div></div><span className={`text-[9px] ${item.color}`}>{item.detail}</span></div>)}</div></Panel>
      <Panel title="AI策略分析" code="AI STRATEGY ENGINE" className="border-emerald-300/12">
        <div className="grid gap-4 md:grid-cols-[1fr_1.2fr]">
          <div className="rounded-xl bg-gradient-to-br from-emerald-400/[0.08] to-cyan-400/[0.03] p-4">
            <div className="flex items-center gap-2 text-emerald-300"><BrainCircuit className="h-4 w-4"/><span className="text-[10px]">当前策略信号</span></div>
            <p className="mt-4 text-xl font-semibold text-white">{match.strategy}</p>
            <div className="mt-4 grid grid-cols-3 gap-2"><div><p className="font-mono text-lg text-emerald-300">91</p><p className="text-[8px] text-slate-600">AI评分</p></div><div><p className="font-mono text-lg text-cyan-300">87%</p><p className="text-[8px] text-slate-600">置信度</p></div><div><p className="font-mono text-lg text-amber-300">中低</p><p className="text-[8px] text-slate-600">风险等级</p></div></div>
          </div>
          <div>
            <div className="flex flex-wrap gap-2"><span className="flex items-center gap-1.5 rounded-md bg-white/[0.02] px-2 py-1.5 text-[9px] text-slate-400"><Activity className="h-3 w-3 text-cyan-400"/>进攻强度持续提升</span><span className="flex items-center gap-1.5 rounded-md bg-white/[0.02] px-2 py-1.5 text-[9px] text-slate-400"><TrendingDown className="h-3 w-3 text-cyan-400"/>主胜赔率连续下压</span><span className="flex items-center gap-1.5 rounded-md bg-white/[0.02] px-2 py-1.5 text-[9px] text-slate-400"><Users className="h-3 w-3 text-cyan-400"/>阵容完整度占优</span><span className="flex items-center gap-1.5 rounded-md bg-white/[0.02] px-2 py-1.5 text-[9px] text-slate-400"><ShieldAlert className="h-3 w-3 text-cyan-400"/>注意节奏回落</span></div>
            <p className="mt-4 text-[11px] leading-5 text-slate-400">曼城在控球、禁区触球及射门质量上形成持续优势。欧赔主胜下调与亚洲盘升盘方向一致，市场没有出现明显背离。模型建议关注主队方向，同时控制领先阶段节奏回落带来的风险。</p>
            <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-slate-800"><div className="h-full w-[87%] bg-gradient-to-r from-blue-500 via-cyan-400 to-emerald-400" /></div>
          </div>
        </div>
      </Panel>
    </div>
  </motion.div>;
}
