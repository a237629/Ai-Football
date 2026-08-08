"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as echarts from "echarts";
import { Activity, CircleDot, TrendingUp } from "lucide-react";
import { Panel } from "@/components/match-detail/Panel";
import type { OddsHistoryApi } from "@/services/matches";

const markets = [
  { id: "ASIAN_HANDICAP", label: "亚洲让球" },
  { id: "EUROPEAN_ODDS", label: "欧洲赔率" },
  { id: "OVER_UNDER", label: "大小球" },
] as const;

export function OddsTrendChart({ records }: { records: OddsHistoryApi[] }) {
  const [active, setActive] = useState<string>("ASIAN_HANDICAP");
  const ref = useRef<HTMLDivElement>(null);
  const data = useMemo(() => records.filter((item) => item.marketType === active), [records, active]);

  useEffect(() => {
    if (!ref.current || !data.length) return;
    const chart = echarts.init(ref.current, undefined, { renderer: "svg" });
    const series: echarts.SeriesOption[] = active === "EUROPEAN_ODDS" ? [
      { name: "主胜", type: "line", smooth: true, data: data.map((item) => item.homeOdds), lineStyle: { color: "#34d399", width: 2 }, itemStyle: { color: "#34d399" }, showSymbol: false },
      { name: "平局", type: "line", smooth: true, data: data.map((item) => item.drawOdds), lineStyle: { color: "#f59e0b", width: 1.5 }, itemStyle: { color: "#f59e0b" }, showSymbol: false },
      { name: "客胜", type: "line", smooth: true, data: data.map((item) => item.awayOdds), lineStyle: { color: "#38bdf8", width: 1.5 }, itemStyle: { color: "#38bdf8" }, showSymbol: false },
    ] : [
      { name: "盘口", type: "line", step: "end", yAxisIndex: 0, data: data.map((item) => item.lineValue), lineStyle: { color: "#34d399", width: 2.2 }, itemStyle: { color: "#34d399" }, symbolSize: 6 },
      { name: "主队赔率", type: "line", smooth: true, yAxisIndex: 1, data: data.map((item) => item.homeOdds), lineStyle: { color: "#22d3ee", width: 1.5 }, itemStyle: { color: "#22d3ee" }, showSymbol: false },
      { name: "客队赔率", type: "line", smooth: true, yAxisIndex: 1, data: data.map((item) => item.awayOdds), lineStyle: { color: "#818cf8", width: 1.5 }, itemStyle: { color: "#818cf8" }, showSymbol: false },
    ];
    chart.setOption({ animationDuration: 1200, backgroundColor: "transparent", tooltip: { trigger: "axis", backgroundColor: "rgba(4,12,23,.96)", borderColor: "rgba(52,211,153,.25)", textStyle: { color: "#cbd5e1", fontSize: 11 } }, legend: { right: 4, top: 0, textStyle: { color: "#64748b", fontSize: 9 } }, grid: { left: 48, right: active === "EUROPEAN_ODDS" ? 18 : 48, top: 38, bottom: 30 }, xAxis: { type: "category", boundaryGap: false, data: data.map((item) => item.time), axisLine: { lineStyle: { color: "rgba(148,163,184,.14)" } }, axisLabel: { color: "#475569", fontSize: 9 } }, yAxis: active === "EUROPEAN_ODDS" ? { type: "value", scale: true, splitLine: { lineStyle: { color: "rgba(148,163,184,.06)" } }, axisLabel: { color: "#475569", fontSize: 9 } } : [{ type: "value", scale: true, splitLine: { lineStyle: { color: "rgba(148,163,184,.06)" } }, axisLabel: { color: "#475569", fontSize: 9 } }, { type: "value", scale: true, splitLine: { show: false }, axisLabel: { color: "#475569", fontSize: 9 } }], series });
    const observer = new ResizeObserver(() => chart.resize()); observer.observe(ref.current);
    return () => { observer.disconnect(); chart.dispose(); };
  }, [active, data]);

  const nodes = data.filter((_, index) => index === 0 || index === data.length - 1 || data[index - 1]?.lineValue !== data[index].lineValue);
  return <Panel title="盘口走势" code="Odds History Terminal" className="border-emerald-300/12"><div className="flex flex-col gap-3 border-b border-white/[0.05] pb-3 sm:flex-row sm:items-center sm:justify-between"><div className="flex gap-1.5 overflow-x-auto">{markets.map((item) => <button key={item.id} type="button" onClick={() => setActive(item.id)} className={`whitespace-nowrap rounded-lg px-3 py-2 text-[11px] transition ${active === item.id ? "bg-emerald-400/10 text-emerald-200" : "text-slate-500 hover:bg-white/[0.03] hover:text-slate-300"}`}>{item.label}</button>)}</div><span className="flex items-center gap-1.5 text-[9px] text-slate-500"><Activity className="h-3 w-3 text-emerald-300"/>{data.length} 个市场节点 · {data[0]?.company ?? "暂无来源"}</span></div>{data.length ? <><div ref={ref} className="mt-3 h-[300px] w-full"/><div className="mt-3 grid gap-2 border-t border-white/[0.05] pt-4 sm:grid-cols-3">{nodes.slice(-3).map((item, index) => <div key={item.id} className="relative rounded-xl border border-white/[0.05] bg-[#071522]/80 p-3"><div className="flex items-center justify-between"><span className="font-mono text-[9px] text-slate-500">{item.time}</span><CircleDot className={`h-3.5 w-3.5 ${index === nodes.slice(-3).length - 1 ? "text-emerald-300" : "text-cyan-400/60"}`}/></div><p className="mt-2 text-sm font-semibold text-white">{item.line ?? item.market}</p><p className="mt-1 font-mono text-[10px] text-cyan-200">主 {item.homeOdds.toFixed(2)} · 客 {item.awayOdds.toFixed(2)}</p></div>)}</div></> : <div className="grid h-[240px] place-items-center text-xs text-slate-500"><TrendingUp className="mb-2 h-5 w-5 text-slate-600"/>暂无盘口历史数据</div>}</Panel>;
}
