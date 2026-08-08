import type { Metadata } from "next";
import { AppShell } from "@/components/common/app-shell";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI Football Lab",
  description: "智能足球策略分析平台",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN" className="dark">
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
