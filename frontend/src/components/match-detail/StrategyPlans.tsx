import { Crosshair, Scale, ShieldCheck } from "lucide-react";
import { Panel } from "@/components/match-detail/Panel";
import type { MatchDetailData } from "@/components/match-detail/types";

export function StrategyPlans({ match }: { match: MatchDetailData }) {
  const plans = [
    { name: "稳健方案", icon: ShieldCheck, direction: match.recommendation, index: Math.max(0, match.confidence - 5), risk: "低风险", tone: "text-emerald-300" },
    { name: "平衡方案", icon: Scale, direction: match.recommendation, index: match.confidence, risk: `${match.risk}风险`, tone: "text-cyan-300" },
    { name: "激进方案", icon: Crosshair, direction: match.recommendation, index: Math.min(100, match.confidence + 5), risk: "高风险", tone: "text-amber-300" },
  ];
  return <Panel title="AI策略推荐" code="AI Strategy Matrix"><div className="grid gap-4 lg:grid-cols-3">{plans.map(({ name, icon: Icon, direction, index, risk, tone }) => <article key={name} className="rounded-2xl border border-white/[0.06] bg-white/[0.018] p-4"><div className={`flex items-center gap-2 text-sm font-semibold ${tone}`}><Icon className="h-4 w-4"/>{name}</div><p className="mt-4 text-[10px] text-slate-500">推荐方向</p><p className="mt-1 text-xl font-semibold text-white">{direction}</p><div className="mt-4 grid grid-cols-2"><div><p className="font-mono text-sm text-slate-200">{index}<span className="ml-0.5 text-[9px]">/100</span></p><p className="mt-1 text-[9px] text-slate-600">AI推荐指数</p></div><div><p className={`text-sm ${tone}`}>{risk}</p><p className="mt-1 text-[9px] text-slate-600">策略风险</p></div></div></article>)}</div></Panel>;
}
