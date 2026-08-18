const labels: Record<string, string> = {
  LOW_DATA_COMPLETENESS: "数据完整度不足", STALE_ODDS: "赔率数据已过期", MODEL_DISAGREEMENT: "模型分歧较大",
  LOW_MARKET_COVERAGE: "市场数据覆盖不足", NO_STANDINGS: "暂无积分数据", NO_FORM: "近期状态数据不足",
  HIGH_MARKET_VOLATILITY: "市场波动较大",
};

export function riskFlagText(flag: string) { return flag === "AVAILABILITY_UNKNOWN" ? null : labels[flag] ?? "模型风险提示"; }
export function RiskFlagLabel({ flag }: { flag: string }) { const text = riskFlagText(flag); return text ? <span className="rounded bg-amber-300/[0.06] px-2 py-1 text-amber-200">{text}</span> : null; }
