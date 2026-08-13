"use client";

import { useEffect, useRef, useState } from "react";
import { http } from "@/services/http";

export function TeamLogo({ src, name, large = false, status }: { src?: string; name: string; large?: boolean; status?: "REAL" | "FALLBACK" }) {
  const [failed, setFailed] = useState(false);
  const reported = useRef("");
  useEffect(() => { setFailed(false); reported.current = ""; }, [src]);
  const size = large ? "h-16 w-16 sm:h-20 sm:w-20" : "h-9 w-9 md:h-12 md:w-12";
  const fallback = <span aria-hidden className={large ? "text-3xl" : "text-lg"}>⚽</span>;
  if (!src || failed || status === "FALLBACK") return <span data-logo-status="FALLBACK" aria-label={`${name}队徽暂缺，显示默认足球图标`} className={`${size} grid shrink-0 place-items-center rounded-full border border-cyan-300/15 bg-cyan-400/[0.06]`}>{fallback}</span>;
  return <span data-logo-status="REAL" className={`${size} relative grid shrink-0 place-items-center overflow-hidden rounded-full border border-white/[0.08] bg-cyan-400/[0.06]`}><span aria-hidden className={large ? "text-3xl opacity-60" : "text-lg opacity-60"}>⚽</span><img src={src} alt={`${name}队徽`} loading={large ? "eager" : "lazy"} referrerPolicy="no-referrer" onError={() => { setFailed(true); if (reported.current !== src) { reported.current = src; void http.post("/team-assets/broken", { logoUrl: src, teamName: name }).catch(() => undefined); } }} className="absolute inset-0 h-full w-full object-contain p-1"/></span>;
}
