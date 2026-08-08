import type { ReactNode } from "react";
import { TerminalBackground } from "@/components/background/TerminalBackground";
import { AppLayoutFrame } from "@/components/layout/AppLayoutFrame";
import { SidebarProvider } from "@/components/layout/SidebarContext";

export function AppLayout({ children }: { children: ReactNode }) {
  return <div className="min-h-screen bg-[#050b14] text-white"><TerminalBackground /><SidebarProvider><AppLayoutFrame>{children}</AppLayoutFrame></SidebarProvider></div>;
}
