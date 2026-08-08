"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

type SidebarState = {
  collapsed: boolean;
  mobileOpen: boolean;
  toggleCollapsed: () => void;
  setCollapsed: (value: boolean) => void;
  setMobileOpen: (value: boolean) => void;
};

const SidebarContext = createContext<SidebarState | null>(null);

export function SidebarProvider({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  return <SidebarContext.Provider value={{ collapsed, mobileOpen, toggleCollapsed: () => setCollapsed((value) => !value), setCollapsed, setMobileOpen }}>{children}</SidebarContext.Provider>;
}

export function useSidebar() {
  const state = useContext(SidebarContext);
  if (!state) throw new Error("useSidebar 必须在 SidebarProvider 内使用");
  return state;
}
