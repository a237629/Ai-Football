export function Panel({ title, code: _code, children, className = "", statusLabel = "数据已更新" }: { title: string; code: string; children: React.ReactNode; className?: string; statusLabel?: string }) {
  return <section className={`min-w-0 overflow-hidden rounded-[20px] border border-white/[0.065] bg-[#091424]/65 p-4 backdrop-blur-xl sm:p-6 ${className}`}>
    <header className="mb-5 flex min-w-0 items-start justify-between gap-4"><h2 className="text-lg font-semibold tracking-wide text-white">{title}</h2><span className="flex shrink-0 items-center gap-1.5 text-[10px] text-slate-500"><i className="h-1.5 w-1.5 rounded-full bg-cyan-400"/>{statusLabel}</span></header>
    <div className="min-w-0">{children}</div>
  </section>;
}
