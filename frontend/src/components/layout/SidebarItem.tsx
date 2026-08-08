"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronRight } from "lucide-react";
import type { MenuItem } from "@/config/menu";
import { cn } from "@/lib/utils";

type Props = { item: MenuItem; pathname: string; collapsed?: boolean; onExpandSidebar?: () => void; onNavigate?: () => void };

export function SidebarItem({ item, pathname, collapsed = false, onExpandSidebar, onNavigate }: Props) {
  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
  const [expanded, setExpanded] = useState(active);
  const Icon = item.icon;
  useEffect(() => { if (active) setExpanded(true); }, [active]);

  const itemClass = cn("group relative flex w-full items-center gap-3 overflow-hidden rounded-xl border px-3 py-2.5 text-sm transition-all duration-300 hover:scale-[1.02]", active ? "border-cyan-300/15 bg-gradient-to-r from-emerald-400/[0.15] to-blue-500/[0.05] text-cyan-100 shadow-[inset_3px_0_0_rgba(34,211,238,0.8),0_10px_30px_-24px_rgba(34,211,238,0.9)]" : "border-transparent text-slate-500 hover:border-cyan-300/10 hover:bg-cyan-300/[0.04] hover:text-slate-200", collapsed && "justify-center px-2");
  const content = <><Icon className={cn("h-4 w-4 shrink-0", active ? "text-cyan-300" : "text-slate-600 group-hover:text-cyan-400/80")} />{!collapsed && <><span className="flex-1 text-left">{item.title}</span>{item.children && <ChevronRight className={cn("h-3.5 w-3.5 transition-transform duration-300", expanded && "rotate-90 text-cyan-400")} />}</>}</>;

  return <li>{item.children ? <button type="button" className={itemClass} title={collapsed ? item.title : undefined} aria-expanded={expanded} onClick={() => { if (collapsed) onExpandSidebar?.(); setExpanded((value) => !value); }}>{content}</button> : <Link href={item.href} className={itemClass} title={collapsed ? item.title : undefined} onClick={onNavigate}>{content}</Link>}
    <AnimatePresence initial={false}>{item.children && expanded && !collapsed && <motion.ul key="children" initial={{ height: 0, opacity: 0, y: -6 }} animate={{ height: "auto", opacity: 1, y: 0 }} exit={{ height: 0, opacity: 0, y: -6 }} transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }} className="ml-5 mt-1.5 overflow-hidden border-l border-cyan-300/10 pl-3">{item.children.map((child) => <li key={child.href}><Link href={child.href} onClick={onNavigate} className={cn("relative my-0.5 block rounded-lg px-3 py-1.5 text-xs transition-all duration-300 hover:translate-x-0.5", pathname === child.href ? "bg-gradient-to-r from-emerald-400/[0.12] to-blue-500/[0.04] text-cyan-200 before:absolute before:-left-[13px] before:top-1/2 before:h-1 before:w-1 before:-translate-y-1/2 before:rounded-full before:bg-cyan-300 before:shadow-[0_0_8px_#22d3ee]" : "text-slate-600 hover:text-slate-300")}>{child.title}</Link></li>)}</motion.ul>}</AnimatePresence>
  </li>;
}
