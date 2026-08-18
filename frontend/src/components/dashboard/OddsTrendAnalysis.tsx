import { TrendingUp } from "lucide-react";

export function OddsTrendAnalysis() {
  return <section className="rounded-2xl border border-white/[0.06] bg-[#091424]/50 p-5 backdrop-blur-xl"><div><h2 className="text-base font-semibold text-white">赔率趋势分析</h2><p className="mt-1 text-[10px] text-slate-500">仅在比赛详情中按完整 identity 查询真实历史</p></div><div className="mt-5 grid min-h-36 place-items-center rounded-xl border border-dashed border-white/[0.07] bg-white/[0.012] text-center"><div><TrendingUp className="mx-auto h-6 w-6 text-slate-600"/><p className="mt-3 text-sm text-slate-300">暂无可聚合的真实赔率趋势</p><p className="mt-1 text-[10px] text-slate-500">历史快照不足时不生成水平线或随机波动</p></div></div></section>;
}
