"use client";

import { motion } from "framer-motion";
import { AIModelStatus } from "@/components/dashboard/AIModelStatus";
import { AIStrategyCard } from "@/components/dashboard/AIStrategyCard";
import { LiveMatchCard } from "@/components/dashboard/LiveMatchCard";
import { MarketOverview } from "@/components/dashboard/MarketOverview";
import { OddsTrendAnalysis } from "@/components/dashboard/OddsTrendAnalysis";
import { ReviewHistory } from "@/components/dashboard/ReviewHistory";

const matches=[
  {id:"mci-che-20260807",league:"英格兰超级联赛",minute:"67' LIVE",home:"曼彻斯特城",away:"切尔西",score:"2 : 1",odds:["1.42","4.80","8.20"] as [string,string,string],handicap:"主 -0.75",total:"3.0 大",probability:72.8,trend:[1.58,1.54,1.56,1.49,1.46,1.42]},
  {id:"rso-vil-20260807",league:"西班牙甲级联赛",minute:"42' LIVE",home:"皇家社会",away:"比利亚雷亚尔",score:"0 : 0",odds:["2.18","3.10","3.65"] as [string,string,string],handicap:"主 -0.25",total:"2.25 小",probability:51.4,trend:[2.32,2.28,2.25,2.27,2.21,2.18]},
  {id:"b04-bvb-20260807",league:"德国甲级联赛",minute:"19' LIVE",home:"勒沃库森",away:"多特蒙德",score:"1 : 0",odds:["1.86","3.90","4.10"] as [string,string,string],handicap:"主 -0.5",total:"3.25 大",probability:63.7,trend:[2.02,1.98,1.95,1.91,1.89,1.86]},
];
const strategies=[
  {match:"曼城 vs 切尔西",direction:"曼城 -0.75",score:91,risk:"低" as const,reason:"控球压制与射门质量持续占优，实时赔率与模型方向保持一致。"},
  {match:"勒沃库森 vs 多特",direction:"全场大于 3.0",score:86,risk:"中" as const,reason:"比赛转换节奏提升，两队禁区触球与预期进球同步增长。"},
];

export function Dashboard(){return <motion.div initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} transition={{duration:.4}} className="space-y-5">
  <MarketOverview />
  <section><div className="mb-2 flex items-end justify-between"><div><h2 className="text-base font-semibold text-white">实时赛事中心</h2><p className="mt-0.5 text-[10px] text-slate-600">核心市场与AI概率实时监控</p></div><span className="flex items-center gap-1.5 text-[10px] text-emerald-300"><span className="status-pulse h-1.5 w-1.5 rounded-full bg-emerald-400" />3场比赛进行中</span></div><div className="grid gap-3 xl:grid-cols-[1.65fr_.8fr]"><LiveMatchCard match={matches[0]} featured /><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1"><LiveMatchCard match={matches[1]} /><LiveMatchCard match={matches[2]} /></div></div></section>
  <section><div className="mb-2 flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-base font-semibold text-white">AI交易信号</h2><p className="mt-0.5 text-[10px] text-slate-600">模型筛选出的实时策略机会</p></div><div className="flex gap-3 text-[9px]"><span className="text-emerald-300">● 高价值</span><span className="text-amber-300">● 关注</span><span className="text-red-300">● 风险</span></div></div><div className="grid gap-3 md:grid-cols-2">{strategies.map(strategy=><AIStrategyCard key={strategy.match} strategy={strategy}/>)}</div></section>
  <OddsTrendAnalysis />
  <section><h2 className="mb-2 text-sm font-semibold text-slate-300">系统辅助信息</h2><div className="grid gap-3 xl:grid-cols-[1.1fr_.9fr]"><AIModelStatus/><ReviewHistory/></div></section>
  </motion.div>}
