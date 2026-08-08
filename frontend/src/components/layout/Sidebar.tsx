"use client";

import { motion } from "framer-motion";
import { ChevronsLeft, ChevronsRight } from "lucide-react";
import { MenuGroup } from "@/components/layout/MenuGroup";
import { useSidebar } from "@/components/layout/SidebarContext";
import { menuGroups } from "@/config/menu";
import { usePathname } from "next/navigation";

export function Sidebar() {
  const pathname = usePathname();
  const { collapsed, toggleCollapsed, setCollapsed } = useSidebar();
  return (
    <motion.aside animate={{ width: collapsed ? 80 : 240 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }} className="fixed inset-y-0 left-0 z-30 hidden overflow-hidden border-r border-white/[0.07] bg-[#07101d]/82 shadow-[24px_0_80px_-55px_rgba(14,165,233,0.5)] backdrop-blur-2xl lg:flex lg:flex-col">
      <div className="relative border-b border-white/[0.06] px-4 py-4"><div className="flex items-center gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-cyan-300/20 bg-gradient-to-br from-blue-500/15 to-cyan-400/10 text-xl">⚽</span>{!collapsed && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}><p className="whitespace-nowrap text-[12px] font-semibold tracking-[0.08em] text-slate-100">AI FOOTBALL</p><p className="mt-0.5 text-[9px] tracking-[0.18em] text-cyan-300/70">TRADING LAB</p></motion.div>}</div>{!collapsed && <p className="mt-3 whitespace-nowrap border-l border-cyan-300/20 pl-3 text-[9px] leading-4 tracking-[0.12em] text-slate-600">数据驱动 · 赛事智能</p>}<button type="button" onClick={toggleCollapsed} className="absolute -right-0.5 top-5 grid h-7 w-7 translate-x-1/2 place-items-center rounded-full border border-cyan-300/15 bg-[#0a1525] text-slate-500 shadow-lg transition duration-300 hover:scale-[1.02] hover:text-cyan-300" aria-label={collapsed ? "展开侧边栏" : "收起侧边栏"}>{collapsed ? <ChevronsRight className="h-3.5 w-3.5" /> : <ChevronsLeft className="h-3.5 w-3.5" />}</button></div>
      <nav className="terminal-scroll flex-1 overflow-y-auto px-3 py-4">{menuGroups.map((group) => <MenuGroup key={group.label} label={group.label} items={group.items} pathname={pathname} collapsed={collapsed} onExpandSidebar={() => setCollapsed(false)} />)}</nav>
      {!collapsed && <div className="border-t border-white/[0.06] px-5 py-3 text-[9px] text-slate-700">终端 V2.0 · 安全连接</div>}
    </motion.aside>
  );
}
