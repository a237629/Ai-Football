"use client";

import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { usePathname } from "next/navigation";
import { MenuGroup } from "@/components/layout/MenuGroup";
import { useSidebar } from "@/components/layout/SidebarContext";
import { menuGroups } from "@/config/menu";
import { BrandMark } from "@/components/brand/BrandMark";

export function MobileMenu() {
  const pathname = usePathname();
  const { mobileOpen, setMobileOpen } = useSidebar();
  return <AnimatePresence>{mobileOpen && <><motion.button type="button" aria-label="关闭菜单" onClick={() => setMobileOpen(false)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-40 bg-slate-950/70 backdrop-blur-sm lg:hidden" /><motion.aside initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }} transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }} className="fixed inset-y-0 left-0 z-50 w-[min(86vw,320px)] border-r border-cyan-300/10 bg-[#07101d]/98 p-4 shadow-2xl lg:hidden"><div className="mb-5 flex items-center justify-between border-b border-white/[0.06] pb-4"><div className="flex items-center gap-3"><BrandMark size={36} className="rounded-xl"/><div><p className="text-xs font-semibold text-white">KICKLENS</p><p className="mt-1 text-[10px] text-cyan-300/60">足球数据研究平台</p></div></div><button type="button" onClick={() => setMobileOpen(false)} className="grid h-9 w-9 place-items-center rounded-lg border border-white/[0.07] text-slate-500"><X className="h-4 w-4" /></button></div><nav className="terminal-scroll h-[calc(100vh-86px)] overflow-y-auto">{menuGroups.map((group) => <MenuGroup key={group.label} label={group.label} items={group.items} pathname={pathname} onNavigate={() => setMobileOpen(false)} />)}</nav></motion.aside></>}</AnimatePresence>;
}
