"use client";
import { useState } from "react";
import { Panel } from "@/components/match-detail/Panel";
import { MarketChart } from "@/components/matches/MarketChart";
import type { TrendChart } from "@/components/match-detail/types";

export function OddsCharts({ data }: { data: TrendChart[] }) {
  const [active, setActive] = useState(0);
  const tab = data[active] ?? data[0];
  return <Panel title="数据趋势" code="Market Trend Analysis"><div className="mb-4 flex gap-2 overflow-x-auto border-b border-white/[0.05] pb-3">{data.map((item, index) => <button key={item.id} type="button" onClick={() => setActive(index)} className={`whitespace-nowrap rounded-lg px-4 py-2 text-[11px] font-medium transition ${active === index ? "bg-cyan-400/10 text-cyan-200" : "text-slate-500 hover:bg-white/[0.025] hover:text-slate-300"}`}>{item.label}<span className="ml-2 text-[8px] opacity-40">{item.code}</span></button>)}</div>{tab ? <MarketChart height={260} labels={tab.labels} series={tab.series}/> : <p className="py-16 text-center text-xs text-slate-500">暂无趋势数据</p>}</Panel>;
}
