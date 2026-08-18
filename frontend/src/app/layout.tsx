import type { Metadata } from "next";
import { AppShell } from "@/components/common/app-shell";
import "./globals.css";
import { BrandConfig } from "@/config/brand";

export const metadata: Metadata = {
  title: { default: BrandConfig.name, template: `%s | ${BrandConfig.name}` },
  description: BrandConfig.subtitle,
  icons: { icon: BrandConfig.mark, apple: BrandConfig.mark },
  openGraph: { title: BrandConfig.name, description: BrandConfig.subtitle, images: [BrandConfig.mark] },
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
