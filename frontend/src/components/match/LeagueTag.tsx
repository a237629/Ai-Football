import type { LeagueCategory } from "@/components/match/types";
const style={top:"border-blue-300/15 bg-blue-400/[0.07] text-blue-200",champions:"border-violet-300/15 bg-violet-400/[0.07] text-violet-200",asia:"border-amber-300/15 bg-amber-400/[0.07] text-amber-200",other:"border-white/[0.07] bg-white/[0.03] text-slate-300"};
export function LeagueTag({name,category="other"}:{name:string;category?:LeagueCategory}){return <span className={`inline-flex whitespace-nowrap rounded-md border px-2 py-1 text-[9px] font-medium ${style[category]}`}>{name}</span>}
