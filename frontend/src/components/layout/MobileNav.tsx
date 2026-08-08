"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { mobileMenuItems } from "@/config/menu";
import { cn } from "@/lib/utils";

export function MobileNav() {
  const pathname = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-blue-300/10 bg-[#07101d]/95 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur-2xl lg:hidden">
      <ul className="grid h-16 grid-cols-5">{mobileMenuItems.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = item.icon;
        return <li key={item.href}><Link href={item.href} className={cn("flex h-full flex-col items-center justify-center gap-1 text-[10px]", active ? "text-blue-300" : "text-slate-500")}><Icon className="h-5 w-5" /><span>{item.title}</span></Link></li>;
      })}</ul>
    </nav>
  );
}
