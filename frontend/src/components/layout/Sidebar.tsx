"use client";

import { motion } from "framer-motion";
import { ChevronLeft, ChevronRight, CreditCard } from "lucide-react";
import { MenuGroup } from "@/components/layout/MenuGroup";
import { useSidebar } from "@/components/layout/SidebarContext";
import { menuGroups } from "@/config/menu";
import { usePathname } from "next/navigation";
import { useAuthStore } from "@/store/auth-store";
import { BrandMark } from "@/components/brand/BrandMark";
import { BrandConfig } from "@/config/brand";

export function Sidebar() {
  const pathname = usePathname();
  const { desktopCollapsed, toggleCollapsed } = useSidebar();
  const isAdmin = useAuthStore((state) => state.userInfo?.role === "ADMIN");
  const groups = isAdmin ? [...menuGroups, { label: "后台管理", items: [{ title: "管理后台", href: "/admin", icon: CreditCard }] }] : menuGroups;
  return <motion.aside animate={{ width: desktopCollapsed ? 80 : 240 }} transition={{ duration: .24, ease: [0.22, 1, 0.36, 1] }} className="fixed inset-y-0 left-0 z-30 hidden overflow-visible border-r border-white/[0.07] bg-[#07101d]/82 shadow-[24px_0_80px_-55px_rgba(14,165,233,0.5)] backdrop-blur-2xl lg:flex lg:flex-col">
    <div className="relative border-b border-white/[0.06] px-4 py-4"><div className="flex items-center gap-3"><BrandMark size={40} className="shrink-0 rounded-xl" />{!desktopCollapsed && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}><p className="whitespace-nowrap text-[12px] font-semibold tracking-[0.08em] text-slate-100">{BrandConfig.uppercaseName}</p><p className="mt-0.5 text-[9px] tracking-[0.12em] text-cyan-300/70">{BrandConfig.subtitle}</p></motion.div>}</div>{!desktopCollapsed && <p className="mt-3 whitespace-nowrap border-l border-cyan-300/20 pl-3 text-[9px] leading-4 tracking-[0.12em] text-slate-600">数据驱动 · 赛事智能</p>}
      <button type="button" onClick={toggleCollapsed} className="absolute -right-4 top-5 z-50 grid h-8 w-8 place-items-center rounded-full border border-cyan-300/25 bg-[#0a1525] text-slate-400 shadow-[0_8px_24px_rgba(0,0,0,.45)] transition-[transform,color,border-color,background-color] duration-[240ms] hover:scale-105 hover:border-cyan-300/50 hover:bg-[#0d1d31] hover:text-cyan-200 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#07101d]" aria-label={desktopCollapsed ? "展开侧边栏" : "收起侧边栏"} aria-pressed={desktopCollapsed}>{desktopCollapsed ? <ChevronRight className="h-4 w-4"/> : <ChevronLeft className="h-4 w-4"/>}</button>
    </div>
    <nav className="terminal-scroll min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-3 py-4">{groups.map((group) => <MenuGroup key={group.label} label={group.label} items={group.items} pathname={pathname} collapsed={desktopCollapsed}/>)}</nav>
    {!desktopCollapsed && <div className="border-t border-white/[0.06] px-5 py-3 text-[9px] text-slate-700">终端 V2.0 · 安全连接</div>}
  </motion.aside>;
}
