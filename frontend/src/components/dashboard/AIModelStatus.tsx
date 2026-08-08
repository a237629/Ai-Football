"use client";

import { motion } from "framer-motion";

const models = [
  { name: "MatchVision V4", data: "2.48亿条", analyses: "1,286,420", status: "运行中" },
  { name: "OddsFlow Engine", data: "8,752万条", analyses: "768,305", status: "运行中" },
  { name: "RiskGuard AI", data: "3,680万条", analyses: "425,817", status: "校准中" },
];

export function AIModelStatus() {
  return <section className="terminal-card p-4"><div className="flex items-center justify-between"><div><h2 className="text-base font-semibold text-white">AI模型状态</h2><p className="mt-1 text-[10px] text-slate-600">MODEL OPERATIONS</p></div><span className="rounded-full border border-emerald-300/10 bg-emerald-400/[0.06] px-2 py-1 text-[9px] text-emerald-300">3个模型在线</span></div><div className="mt-4 space-y-2">{models.map((model, index) => <motion.div key={model.name} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: index * 0.08 }} className="grid grid-cols-[1.3fr_.8fr_.9fr_auto] items-center gap-3 rounded-xl border border-white/[0.05] bg-white/[0.018] px-3 py-3 text-xs"><div><p className="font-medium text-slate-300">{model.name}</p><p className="mt-1 text-[9px] text-slate-600">模型名称</p></div><div><p className="font-mono text-slate-400">{model.data}</p><p className="mt-1 text-[9px] text-slate-600">训练数据</p></div><div><p className="font-mono text-slate-400">{model.analyses}</p><p className="mt-1 text-[9px] text-slate-600">历史分析</p></div><span className={model.status === "运行中" ? "text-emerald-300" : "text-amber-300"}>● {model.status}</span></motion.div>)}</div></section>;
}
