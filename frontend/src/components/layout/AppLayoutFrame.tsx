"use client";

import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { Header } from "@/components/layout/Header";
import { MobileMenu } from "@/components/layout/MobileMenu";
import { MobileNav } from "@/components/layout/MobileNav";
import { Sidebar } from "@/components/layout/Sidebar";
import { useSidebar } from "@/components/layout/SidebarContext";

export function AppLayoutFrame({ children }: { children: ReactNode }) {
  const { desktopCollapsed } = useSidebar();
  return (
    <>
      <Sidebar />
      <motion.div
        animate={{ paddingLeft: desktopCollapsed ? 80 : 240 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className="relative min-h-screen min-w-0 overflow-x-clip max-lg:!pl-0"
      >
        <Header />
        <motion.main
          key="content"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="mx-auto w-full min-w-0 max-w-[1600px] overflow-x-clip p-4 pb-24 sm:p-6 sm:pb-24 lg:p-8"
        >
          {children}
        </motion.main>
      </motion.div>
      <MobileMenu />
      <MobileNav />
    </>
  );
}
