import { AlertTriangle, ShieldCheck } from "lucide-react";
import { Panel } from "@/components/match-detail/Panel";

type Warning = { type: string; title: string; content: string; importance: number };
export function RiskWarnings({ warnings }: { warnings: Warning[] }) {
  return <Panel title="风险提示" code="Risk Monitor" className="border-amber-300/10">{warnings.length ? <div className="grid gap-3 lg:grid-cols-3">{warnings.map((item) => <article key={`${item.type}-${item.title}`} className="flex min-w-0 items-start gap-3 rounded-xl border border-white/[0.045] bg-white/[0.018] p-4"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-amber-400/[0.06]"><AlertTriangle className="h-4 w-4 text-amber-300"/></span><div className="min-w-0"><div className="flex items-center gap-2"><p className="text-sm font-semibold text-white">{item.title}</p><span className="text-[9px] text-amber-300">重要度 {item.importance}</span></div><p className="mt-1 text-xs leading-5 text-slate-400">{item.content}</p></div></article>)}</div> : <div className="flex items-center gap-2 rounded-xl bg-emerald-400/[0.035] p-4 text-xs text-emerald-200"><ShieldCheck className="h-4 w-4"/>当前没有高等级风险提示</div>}</Panel>;
}
