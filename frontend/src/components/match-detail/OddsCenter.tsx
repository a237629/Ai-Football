"use client";

import { useEffect, useMemo, useState } from "react";
import { Database } from "lucide-react";
import { Panel } from "@/components/match-detail/Panel";
import { getMatchAnalysisDetail, type OddsTrendMarket } from "@/services/phase7a";

type Market = {
  marketKey: string;
  label: string;
  lineValue: number | null;
  capturedAt: string;
  selections: Array<{ selectionKey: string; odds: number | null }>;
};

type TrendMarket = OddsTrendMarket;

const selectionName: Record<string, string> = {
  HOME: "主胜",
  DRAW: "平",
  AWAY: "客胜",
  OVER: "大球",
  UNDER: "小球",
};
const selectionOrder: Record<string, number> = { HOME: 0, DRAW: 1, AWAY: 2, OVER: 0, UNDER: 1 };
const price = (value: number | null | undefined) => (value == null ? "暂无" : value.toFixed(2));
const directionText = (direction?: "UP" | "DOWN" | "STABLE") =>
  direction === "UP" ? "上涨 ↑" : direction === "DOWN" ? "下降 ↓" : direction === "STABLE" ? "稳定" : "暂无明显变化";

export function OddsCenter({
  matchId,
  oddsSource,
  sportteryOdds,
}: {
  matchId: string;
  oddsSource: "JC" | "BD";
  sportteryOdds: Market[];
}) {
  const [trends, setTrends] = useState<TrendMarket[]>([]);

  useEffect(() => {
    if (oddsSource !== "JC") return;
    let active = true;
    getMatchAnalysisDetail(matchId)
      .then((result) => {
        if (active) setTrends(result.oddsTrend?.markets ?? []);
      })
      .catch(() => {
        if (active) setTrends([]);
      });
    return () => {
      active = false;
    };
  }, [matchId, oddsSource]);

  const trendMap = useMemo(() => new Map(trends.map((market) => [market.marketKey, market])), [trends]);

  if (oddsSource === "BD") {
    return (
      <Panel title="赔率数据" code="" statusLabel="北单赛事">
        <div className="grid min-h-40 place-items-center rounded-xl border border-dashed border-white/[0.07] text-center">
          <div>
            <Database className="mx-auto h-6 w-6 text-slate-600" />
            <p className="mt-3 text-sm font-medium text-slate-300">北单赛事</p>
            <p className="mt-1 text-[11px] text-slate-500">官方赔率暂未接入</p>
          </div>
        </div>
      </Panel>
    );
  }

  return (
    <Panel title="赔率数据" code="" statusLabel={sportteryOdds.length ? "竞彩赔率已更新" : "等待赔率更新"}>
      {sportteryOdds.length ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {sportteryOdds.map((market) => {
            const trend = trendMap.get(market.marketKey);
            const sorted = [...market.selections].sort(
              (a, b) => (selectionOrder[a.selectionKey] ?? 99) - (selectionOrder[b.selectionKey] ?? 99),
            );
            return (
              <article key={market.marketKey} className="rounded-2xl border border-red-300/10 bg-red-400/[0.025] p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-white">{market.label}</p>
                    {market.lineValue != null && (
                      <p className="mt-1 text-[10px] text-slate-500">
                        参考让球 {market.lineValue > 0 ? "+" : ""}{market.lineValue}
                      </p>
                    )}
                  </div>
                  <span className="rounded bg-red-400/10 px-2 py-1 text-[9px] text-red-300">竞彩</span>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2">
                  {sorted.map((selection) => {
                    const trendSelection = trend?.selections.find((item) => item.selectionKey === selection.selectionKey);
                    return (
                      <div key={selection.selectionKey} className="rounded-xl bg-[#071522] p-3 text-center">
                        <p className="text-[10px] text-slate-500">{selectionName[selection.selectionKey] ?? "其他"}</p>
                        <p className="mt-1 font-mono text-xl font-semibold text-white">{price(selection.odds)}</p>
                        <div className="mt-2 space-y-1 text-[9px] text-slate-500 sm:grid sm:grid-cols-2 sm:space-y-0">
                          <span>初赔 {price(trendSelection?.initial)}</span>
                          <span>当前 {price(trendSelection?.current ?? selection.odds)}</span>
                        </div>
                        <p className="mt-2 text-[9px] text-cyan-200/70">{directionText(trendSelection?.direction)}</p>
                      </div>
                    );
                  })}
                </div>
                {(!trend || trend.singlePoint) && <p className="mt-3 text-[9px] text-slate-600">暂无足够时间点用于判断变化方向</p>}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="grid min-h-40 place-items-center rounded-xl border border-dashed border-white/[0.07] text-sm text-slate-400">
          赔率暂未更新
        </div>
      )}
    </Panel>
  );
}
