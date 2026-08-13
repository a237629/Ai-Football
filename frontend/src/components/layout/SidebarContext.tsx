"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

const STORAGE_KEY = "ai-football.desktop-sidebar-collapsed";
type SidebarState = {
  collapsed: boolean;
  desktopCollapsed: boolean;
  mobileOpen: boolean;
  toggleCollapsed: () => void;
  setMobileOpen: (value: boolean) => void;
};

const SidebarContext = createContext<SidebarState | null>(null);

export function SidebarProvider({ children }: { children: ReactNode }) {
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => { setDesktopCollapsed(window.localStorage.getItem(STORAGE_KEY) === "true"); }, []);
  const toggleCollapsed = useCallback(() => {
    setDesktopCollapsed((value) => {
      const next = !value;
      window.localStorage.setItem(STORAGE_KEY, String(next));
      return next;
    });
  }, []);
  return <SidebarContext.Provider value={{ collapsed: desktopCollapsed, desktopCollapsed, mobileOpen, toggleCollapsed, setMobileOpen }}>{children}</SidebarContext.Provider>;
}

export function useSidebar() {
  const state = useContext(SidebarContext);
  if (!state) throw new Error("useSidebar 必须在 SidebarProvider 内使用");
  return state;
}
