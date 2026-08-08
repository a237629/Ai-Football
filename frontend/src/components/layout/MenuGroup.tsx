import type { MenuItem } from "@/config/menu";
import { SidebarItem } from "@/components/layout/SidebarItem";

export function MenuGroup({ label, items, pathname, collapsed, onExpandSidebar, onNavigate }: { label: string; items: MenuItem[]; pathname: string; collapsed?: boolean; onExpandSidebar?: () => void; onNavigate?: () => void }) {
  return <section className="mb-4">{!collapsed && <p className="mb-2 px-3 text-[10px] font-medium tracking-[0.14em] text-slate-600">{label}</p>}<ul className="space-y-1">{items.map((item) => <SidebarItem key={item.href} item={item} pathname={pathname} collapsed={collapsed} onExpandSidebar={onExpandSidebar} onNavigate={onNavigate} />)}</ul></section>;
}
