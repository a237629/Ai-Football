const services = ["赛事数据", "赔率数据", "AI引擎"];
export function SystemStatus() {
  return <div className="hidden items-center gap-5 xl:flex"><div><div className="flex items-center gap-2 text-[10px] font-semibold tracking-[0.12em] text-emerald-300"><span className="status-pulse h-1.5 w-1.5 rounded-full bg-emerald-400" />系统在线</div><p className="mt-1 font-mono text-[10px] text-slate-600">延迟 28毫秒</p></div><div className="flex gap-3 rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2">{services.map((service) => <span key={service} className="flex items-center gap-1.5 text-[10px] text-slate-400"><span className="h-1 w-1 rounded-full bg-emerald-400 shadow-[0_0_7px_rgba(52,211,153,0.8)]" />{service}</span>)}</div></div>;
}
