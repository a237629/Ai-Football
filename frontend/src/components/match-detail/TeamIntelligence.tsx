import { Activity, Cross, Newspaper, RefreshCw } from "lucide-react";
import { Panel } from "@/components/match-detail/Panel";
import type { MatchDetailData } from "@/components/match-detail/types";

export function TeamIntelligence({ match }: { match: MatchDetailData }) {
  const injuries = match.news.filter((item) => item.type === "INJURY");
  const lineup = match.news.filter((item) => item.type === "LINEUP");
  const other = match.news.filter((item) => item.type !== "INJURY" && item.type !== "LINEUP");
  const list = (items: typeof match.news, empty: string) => items.length ? items.map((item) => <div key={`${item.type}-${item.title}`}><p className="text-xs font-medium text-slate-300">{item.title}</p><p className="mt-1 text-[10px] leading-4 text-slate-500">{item.content}</p></div>) : <p className="text-xs text-slate-500">{empty}</p>;
  return <Panel title="球队情报" code="Team Intelligence"><div className="grid gap-4 lg:grid-cols-3"><div className="rounded-xl border border-white/[0.045] bg-white/[0.018] p-4"><div className="flex items-center gap-2 text-sm font-semibold text-white"><Activity className="h-4 w-4 text-emerald-300"/>球队排名</div><div className="mt-4 space-y-3"><div className="flex items-center justify-between"><span className="text-xs text-slate-400">{match.home}</span><span className="font-mono text-xs text-emerald-300">第 {match.homeRanking ?? "—"} 名</span></div><div className="flex items-center justify-between"><span className="text-xs text-slate-400">{match.away}</span><span className="font-mono text-xs text-cyan-300">第 {match.awayRanking ?? "—"} 名</span></div></div></div><div className="rounded-xl border border-white/[0.045] bg-white/[0.018] p-4"><div className="flex items-center gap-2 text-sm font-semibold text-white"><Cross className="h-4 w-4 text-red-300"/>伤停信息</div><div className="mt-4 space-y-3">{list(injuries, "暂无伤停情报")}</div></div><div className="rounded-xl border border-white/[0.045] bg-white/[0.018] p-4"><div className="flex items-center gap-2 text-sm font-semibold text-white"><RefreshCw className="h-4 w-4 text-cyan-300"/>阵容与新闻</div><div className="mt-4 space-y-3">{list([...lineup, ...other], "暂无阵容变化")}</div></div></div></Panel>;
}
