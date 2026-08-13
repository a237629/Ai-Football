"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Bell, Bookmark, ChevronDown, LogOut, Menu, UserRound } from "lucide-react";
import { SystemStatus } from "@/components/layout/SystemStatus";
import { useSidebar } from "@/components/layout/SidebarContext";
import { getPageTitle } from "@/config/menu";
import { useAuthStore } from "@/store/auth-store";

export function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const { setMobileOpen } = useSidebar();
  const [open, setOpen] = useState(false);
  const userInfo = useAuthStore((state) => state.userInfo);
  const logout = useAuthStore((state) => state.logout);
  const title = pathname === "/favorites" ? "我的收藏" : pathname === "/follows" ? "我的关注" : getPageTitle(pathname);
  const exit = () => { logout(); router.replace("/login"); };

  return <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-white/[0.07] bg-[#07101d]/70 px-4 backdrop-blur-2xl sm:px-6 lg:h-[76px]">
    <div className="flex min-w-0 items-center gap-3">
      <button type="button" onClick={() => setMobileOpen(true)} className="grid h-9 w-9 place-items-center rounded-lg border border-white/[0.07] text-slate-400 transition hover:border-cyan-300/15 hover:text-cyan-300 lg:hidden" aria-label="打开菜单"><Menu className="h-4 w-4" /></button>
      <div className="min-w-0"><div className="flex items-center gap-2 text-[10px] tracking-[0.12em] text-slate-600"><span>当前位置</span><span className="text-cyan-500/50">/</span><span className="truncate text-cyan-300/70">{title}</span></div><h1 className="mt-1 text-lg font-semibold text-white">{title}</h1></div>
    </div>
    <SystemStatus />
    <div className="flex items-center gap-2">
      <nav className="hidden items-center gap-1 md:flex">
        <Link href="/favorites" className={`flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs transition ${pathname === "/favorites" ? "bg-cyan-400/10 text-cyan-200" : "text-slate-500 hover:bg-white/[0.04] hover:text-white"}`}><Bookmark className="h-3.5 w-3.5"/>我的收藏</Link>
        <Link href="/follows" className={`flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs transition ${pathname === "/follows" ? "bg-cyan-400/10 text-cyan-200" : "text-slate-500 hover:bg-white/[0.04] hover:text-white"}`}><Bell className="h-3.5 w-3.5"/>我的关注</Link>
      </nav>
      <div className="relative">
        <button type="button" onClick={() => setOpen((value) => !value)} className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] p-1.5 pr-2.5 transition hover:border-cyan-300/15" aria-expanded={open}><span className="grid h-8 w-8 overflow-hidden place-items-center rounded-lg bg-gradient-to-br from-blue-500/25 to-cyan-400/15 text-cyan-200">{userInfo?.avatar ? <img src={userInfo.avatar} alt="用户头像" className="h-full w-full object-cover"/> : <UserRound className="h-4 w-4" />}</span><div className="hidden text-left sm:block"><p className="text-[9px] font-semibold tracking-[0.1em] text-amber-300">专业会员</p><p className="mt-0.5 text-xs text-slate-400">{userInfo?.username ?? userInfo?.phone ?? "已登录用户"}</p></div><ChevronDown className="h-3.5 w-3.5 text-slate-600" /></button>
        <AnimatePresence>{open && <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="absolute right-0 mt-2 w-40 rounded-xl border border-white/[0.08] bg-[#0b1524]/95 p-1.5 shadow-2xl backdrop-blur-2xl"><Link href="/profile" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs text-slate-400 hover:bg-white/[0.05] hover:text-white"><UserRound className="h-3.5 w-3.5" />个人中心</Link><button type="button" onClick={exit} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-slate-400 hover:bg-red-400/10 hover:text-red-300"><LogOut className="h-3.5 w-3.5" />退出登录</button></motion.div>}</AnimatePresence>
      </div>
    </div>
  </header>;
}
