import type { LucideIcon } from "lucide-react";
import { Bot, ChartNoAxesCombined, FlaskConical, House, Trophy, UserRound, WalletCards } from "lucide-react";

export type MenuItem = { title: string; href: string; icon: LucideIcon; children?: Array<{ title: string; href: string }> };

export const menuItems: MenuItem[] = [
  { title: "首页", href: "/dashboard", icon: House },
  { title: "赛事中心", href: "/matches", icon: Trophy, children: [
    { title: "今日赛事", href: "/matches/today" }, { title: "实时比赛", href: "/matches/live" }, { title: "历史赛事", href: "/matches/history" },
  ] },
  { title: "赔率中心", href: "/odds", icon: ChartNoAxesCombined, children: [
    { title: "欧赔监控", href: "/odds/european" }, { title: "亚盘监控", href: "/odds/asian" }, { title: "大小球分析", href: "/odds/totals" },
  ] },
  { title: "AI分析中心", href: "/ai-analysis", icon: Bot, children: [
    { title: "今日AI分析", href: "/ai-analysis" }, { title: "AI精选", href: "/ai-analysis/featured" }, { title: "模型说明", href: "/ai-analysis/model" },
  ] },
  { title: "交易实验室", href: "/trading-lab/combos", icon: FlaskConical, children: [
    { title: "今日组合", href: "/trading-lab/combos" }, { title: "AI挑战", href: "/trading-lab/challenges" }, { title: "实验记录", href: "/trading-lab/experiments" }, { title: "策略复盘", href: "/trading-lab/reviews" },
  ] },
  { title: "会员中心", href: "/membership", icon: WalletCards },
  { title: "用户中心", href: "/profile", icon: UserRound, children: [
    { title: "个人资料", href: "/profile/info" }, { title: "安全设置", href: "/profile/security" },
  ] },
];

export const menuGroups = [
  { label: "核心功能", items: [menuItems[0]] }, { label: "数据中心", items: [menuItems[1], menuItems[2]] }, { label: "AI智能", items: [menuItems[3], menuItems[4]] }, { label: "账户管理", items: [menuItems[6], menuItems[5]] },
];

export const mobileMenuItems = [
  { title: "首页", href: "/dashboard", icon: House }, { title: "赛事", href: "/matches", icon: Trophy }, { title: "赔率", href: "/odds", icon: ChartNoAxesCombined }, { title: "AI", href: "/ai-analysis", icon: Bot }, { title: "我的", href: "/profile", icon: UserRound },
];

export function getPageTitle(pathname: string) {
  if (pathname.startsWith("/match/")) return "比赛详情";
  for (const item of menuItems) { const child = item.children?.find((entry) => entry.href === pathname); if (child) return child.title; if (pathname === item.href || pathname.startsWith(`${item.href}/`)) return item.title; }
  return "策略中心";
}
