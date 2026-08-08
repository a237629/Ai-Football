import { ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
import type { TrendDirection } from "@/components/match/types";
const config={up:{label:"增强",icon:ArrowUpRight,style:"text-emerald-300"},down:{label:"减弱",icon:ArrowDownRight,style:"text-red-300"},stable:{label:"稳定",icon:ArrowRight,style:"text-slate-400"}};
export function TrendIndicator({direction}:{direction:TrendDirection}){const item=config[direction];const Icon=item.icon;return <span className={`inline-flex items-center gap-1 whitespace-nowrap font-mono text-[10px] font-medium ${item.style}`}><Icon className="h-3.5 w-3.5"/>{item.label}</span>}
