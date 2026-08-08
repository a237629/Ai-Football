"use client";

import { motion } from "framer-motion";
import { Activity, BrainCircuit, ChartNoAxesCombined, History, Radio, TrendingUp } from "lucide-react";
import { AnimatedMetric } from "@/components/auth/AnimatedMetric";
import { AuthCard } from "@/components/auth/AuthCard";
import { FootballAITacticalBackground } from "@/components/backgrounds/FootballAITacticalBackground";

const capabilities = [
  { label: "实时赛事覆盖", value: 500, suffix: "+", description: "DAILY MATCHES", icon: Radio },
  { label: "AI策略分析", value: 100, suffix: "K+", description: "MATCH DATA", icon: BrainCircuit },
  { label: "赔率趋势追踪", value: 24, suffix: "/7", description: "ODDS MONITOR", icon: TrendingUp },
  { label: "智能复盘系统", value: "AI" as const, suffix: "", description: "REVIEW", icon: History },
];

export default function LoginPage() {
  return (
    <motion.main initial={{ opacity: 0.82 }} animate={{ opacity: 1 }} className="relative min-h-screen overflow-x-hidden bg-[#050b14] text-white">
      <FootballAITacticalBackground />
      <div className="relative mx-auto flex min-h-screen w-full max-w-[1440px] flex-col px-5 sm:px-8 lg:px-12">
        <header className="flex h-20 shrink-0 items-center sm:h-24"><div className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl border border-blue-300/20 bg-blue-400/10"><ChartNoAxesCombined className="h-5 w-5 text-blue-300" /></div><div><p className="font-semibold text-slate-100">AI Football Lab</p><p className="text-[10px] tracking-[0.18em] text-blue-300/70">智能足球策略分析平台</p></div></div></header>
        <div className="grid min-w-0 flex-1 grid-cols-1 items-center pb-10 lg:grid-cols-2 lg:gap-14">
          <section className="hidden max-w-[520px] lg:block"><div className="rounded-3xl bg-[#050b14]/10 p-4 backdrop-blur-[2px]"><div className="mb-6 inline-flex items-center gap-2 rounded-full border border-blue-300/15 bg-blue-400/[0.06] px-3 py-1.5 text-xs text-blue-200"><Activity className="h-3.5 w-3.5" />AI 策略研究工作区</div><h2 className="text-[46px] font-semibold leading-[1.14] tracking-[-0.04em] xl:text-[54px]">AI足球策略<br /><span className="bg-gradient-to-r from-blue-300 via-sky-300 to-blue-500 bg-clip-text text-transparent">交易实验室</span></h2><p className="mt-5 text-lg text-slate-300">AI驱动的足球策略决策系统</p><div className="mt-5 flex gap-2">{["实时赔率", "比赛模型", "资金挑战", "AI复盘"].map((item) => <span key={item} className="rounded-full border border-blue-300/10 bg-blue-400/[0.05] px-3 py-1.5 text-[11px] text-slate-400">{item}</span>)}</div></div>
            <div className="mt-8 grid grid-cols-2 gap-3">{capabilities.map(({ label, value, suffix, description, icon: Icon }) => <div key={label} className="rounded-xl border border-blue-100/[0.08] bg-blue-950/[0.16] p-4 transition hover:-translate-y-1 hover:border-blue-300/25"><div className="flex justify-between"><Icon className="h-4 w-4 text-blue-300" /><p className="font-mono text-xl text-blue-200"><AnimatedMetric value={value} suffix={suffix} /></p></div><p className="mt-4 text-sm text-slate-200">{label}</p><p className="mt-1 text-[11px] text-slate-500">{description}</p></div>)}</div>
          </section>
          <section className="flex min-w-0 w-full justify-center"><AuthCard /></section>
        </div>
        <footer className="flex h-14 items-center justify-center border-t border-white/[0.06] text-[11px] text-slate-600 sm:justify-between"><span>© 2026 AI Football Lab</span><span className="hidden sm:inline">Data-driven · Risk-aware · Research-first</span></footer>
      </div>
    </motion.main>
  );
}
