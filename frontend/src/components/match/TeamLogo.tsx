"use client";
import { useState } from "react";
export function TeamLogo({ src, name }: { src?: string; name: string }) {
  const [failed, setFailed] = useState(false);
  const size = "h-9 w-9 md:h-12 md:w-12";
  if (!src || failed) return <span aria-label={`${name}队徽`} className={`${size} grid shrink-0 place-items-center rounded-full border border-white/[0.08] bg-slate-800/80 text-xs font-semibold text-slate-400`}>{name.slice(0, 1)}</span>;
  return <img src={src} alt={`${name}队徽`} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className={`${size} shrink-0 rounded-full border border-white/[0.08] bg-white/[0.04] object-contain p-1`}/>;
}
