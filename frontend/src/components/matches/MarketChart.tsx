"use client";

import { useEffect, useRef } from "react";
import * as echarts from "echarts";

type Series = { name: string; data: number[]; color: string; dashed?: boolean };

export function MarketChart({ series, labels, height = 210 }: { series: Series[]; labels: string[]; height?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current, undefined, { renderer: "svg" });
    chart.setOption({ animationDuration: 1400, tooltip: { trigger: "axis", backgroundColor: "rgba(5,13,25,.96)", borderColor: "rgba(34,211,238,.18)", textStyle: { color: "#cbd5e1", fontSize: 10 } }, legend: { top: 0, right: 0, icon: "roundRect", itemWidth: 12, itemHeight: 2, textStyle: { color: "#64748b", fontSize: 9 } }, grid: { left: 38, right: 12, top: 34, bottom: 24 }, xAxis: { type: "category", boundaryGap: false, data: labels, axisLine: { lineStyle: { color: "rgba(148,163,184,.12)" } }, axisLabel: { color: "#475569", fontSize: 8 } }, yAxis: { type: "value", scale: true, axisLabel: { color: "#475569", fontSize: 8 }, splitLine: { lineStyle: { color: "rgba(148,163,184,.055)" } } }, series: series.map((item) => ({ name: item.name, type: "line", data: item.data, smooth: true, showSymbol: false, lineStyle: { width: 1.8, color: item.color, type: item.dashed ? "dashed" : "solid" }, areaStyle: series.length === 1 ? { color: `${item.color}12` } : undefined })) });
    const observer = new ResizeObserver(() => chart.resize()); observer.observe(ref.current);
    return () => { observer.disconnect(); chart.dispose(); };
  }, [labels, series]);
  return <div ref={ref} className="w-full" style={{ height }} />;
}
