"use client";

import { motion } from "framer-motion";
import { ChevronRight } from "lucide-react";

const reviews = [
  { match: "皇家马德里 2-1 巴塞罗那", prediction: "主胜", result: "命中", time: "昨天 23:18" },
  { match: "阿森纳 1-1 利物浦", prediction: "大于2.5球", result: "未命中", time: "昨天 20:42" },
  { match: "国际米兰 3-0 拉齐奥", prediction: "国际米兰 -0.75", result: "命中", time: "08-05 04:16" },
];

export function ReviewHistory() {
  return <section className="terminal-card p-4"><div><h2 className="text-base font-semibold text-white">最近复盘</h2><p className="mt-1 text-[10px] text-slate-600">RECENT REVIEWS</p></div><div className="mt-4 divide-y divide-white/[0.06]">{reviews.map((review, index) => <motion.div key={review.match} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: index * 0.08 }} className="grid grid-cols-[1fr_auto] gap-3 py-3"><div><p className="text-xs text-slate-300">{review.match}</p><p className="mt-1 text-[10px] text-slate-600">预测：{review.prediction} · {review.time}</p></div><div className="flex items-center gap-3"><span className={`text-[10px] ${review.result === "命中" ? "text-emerald-300" : "text-red-300"}`}>{review.result}</span><button type="button" aria-label="打开AI复盘" className="grid h-7 w-7 place-items-center rounded-lg border border-white/[0.06] text-slate-500 transition hover:scale-[1.02] hover:text-cyan-300"><ChevronRight className="h-3.5 w-3.5" /></button></div></motion.div>)}</div></section>;
}
