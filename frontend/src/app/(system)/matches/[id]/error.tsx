"use client";
import Link from "next/link";
import { ArrowLeft, RefreshCw } from "lucide-react";

export default function MatchDetailError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <div className="grid min-h-[55vh] place-items-center"><div className="max-w-md rounded-2xl border border-red-300/10 bg-red-400/[0.035] p-8 text-center"><p className="text-base font-semibold text-white">比赛详情暂时无法显示</p><p className="mt-2 text-xs leading-6 text-slate-400">数据可能仍在同步，请重新加载或返回赛事列表后再试。</p><div className="mt-5 flex justify-center gap-2"><Link href="/matches/today" className="inline-flex items-center gap-2 rounded-lg bg-white/[0.05] px-4 py-2 text-xs text-slate-300"><ArrowLeft className="h-3.5 w-3.5"/>返回赛事列表</Link><button type="button" onClick={reset} className="inline-flex items-center gap-2 rounded-lg bg-cyan-400/10 px-4 py-2 text-xs text-cyan-200"><RefreshCw className="h-3.5 w-3.5"/>重新加载</button></div></div></div>;
}
