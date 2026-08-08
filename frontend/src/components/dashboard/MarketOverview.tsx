"use client";

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowDownRight, ArrowUpRight, Radio } from "lucide-react";

const ticker = [
  { label: "今日赛事", value: 128, suffix: "场", status: "较昨日 +12", direction: "up" },
  { label: "实时比赛", value: 24, suffix: "场", status: "LIVE", direction: "live" },
  { label: "AI计算", value: 2486, suffix: "次", status: "计算负载 +18.6%", direction: "up" },
  { label: "赔率变化", value: 8752, suffix: "次", status: "近5分钟 +326", direction: "down" },
] as const;

function Count({ value }: { value: number }) {
  const reduce = useReducedMotion();
  const [display, setDisplay] = useState(reduce ? value : 0);
  useEffect(() => {
    if (reduce) { setDisplay(value); return; }
    const start = performance.now(); let frame = 0;
    const tick = (now: number) => { const progress = Math.min((now - start) / 950, 1); setDisplay(Math.round(value * (1 - Math.pow(1 - progress, 3)))); if (progress < 1) frame = requestAnimationFrame(tick); };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [reduce, value]);
  return <motion.span initial={reduce ? false : { opacity: .35, y: 5 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .55 }}>{display.toLocaleString("zh-CN")}</motion.span>;
}

function Trend({ direction, children }: { direction: "up" | "down" | "live"; children: React.ReactNode }) {
  if (direction === "live") return <span className="flex items-center gap-1.5 font-mono text-[9px] text-emerald-300"><i className="status-pulse h-1.5 w-1.5 rounded-full bg-emerald-400" />{children}</span>;
  const Icon = direction === "up" ? ArrowUpRight : ArrowDownRight;
  return <span className={`flex items-center gap-0.5 font-mono text-[9px] ${direction === "up" ? "text-emerald-300/80" : "text-cyan-300/80"}`}><Icon className="h-3 w-3" />{children}</span>;
}

export function MarketOverview() {
  return <section className="terminal-scroll overflow-x-auto bg-gradient-to-r from-white/[0.018] via-cyan-400/[0.016] to-transparent backdrop-blur-md">
    <div className="flex h-[70px] min-w-[1040px] items-stretch">
      <div className="flex w-36 shrink-0 items-center gap-2.5 px-3"><span className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-400/[0.06]"><Radio className="h-3.5 w-3.5 text-emerald-300" /></span><div><p className="text-[10px] font-medium text-emerald-300">数据流在线</p><p className="mt-1 font-mono text-[8px] text-slate-700">28ms · STABLE</p></div></div>
      {ticker.map((item, index) => <div key={item.label} className="relative flex min-w-48 flex-1 items-center border-l border-white/[0.035] px-4"><div className="w-full"><div className="flex items-center justify-between"><p className="text-[9px] tracking-[0.08em] text-slate-600">{item.label}</p><Trend direction={item.direction}>{item.status}</Trend></div><div className="mt-0.5 flex items-end"><p className="font-mono text-[34px] font-semibold leading-none tracking-[-0.045em] text-slate-100"><Count value={item.value} /></p><span className="mb-0.5 ml-1.5 text-[8px] text-slate-600">{item.suffix}</span></div></div>{index === 1 && <span className="absolute inset-x-4 bottom-0 h-px bg-gradient-to-r from-transparent via-emerald-300/35 to-transparent" />}</div>)}
      <div className="flex w-36 shrink-0 items-center border-l border-white/[0.035] px-4"><div><p className="text-[8px] tracking-wider text-slate-700">更新时间</p><p className="mt-1.5 font-mono text-[10px] text-blue-200">10:24:08</p><p className="mt-1 text-[8px] text-emerald-300/60">刚刚同步</p></div></div>
    </div>
  </section>;
}
