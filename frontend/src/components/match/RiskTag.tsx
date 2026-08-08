import type { RiskLevel } from "@/components/match/types";
const config={low:{label:"低风险",style:"border-emerald-300/15 bg-emerald-400/[0.07] text-emerald-300"},medium:{label:"中风险",style:"border-amber-300/15 bg-amber-400/[0.07] text-amber-300"},high:{label:"高风险",style:"border-red-300/15 bg-red-400/[0.07] text-red-300"}};
export function RiskTag({level}:{level:RiskLevel}){const item=config[level];return <span className={`inline-flex whitespace-nowrap rounded-md border px-2 py-1 text-[9px] font-medium ${item.style}`}>{item.label}</span>}
