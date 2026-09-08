import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import { PreferencesProvider } from '@/components/preferences';
import { siteOrigin } from '@/lib/site-origin';

export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin()),
  title: { default: "校园信息小站｜川大24H 非官方校园信息入口", template: "%s｜校园信息小站" },
  description: "集中查找四川大学常用网站、校内最新通知与近期截止事项。",
  applicationName: "校园信息小站｜川大24H",
  openGraph: { title: "校园信息小站｜川大24H", description: "常用网站、校内通知、近期截止事项，一页快速找到。", type: "website", locale: "zh_CN" },
  twitter: { card: "summary_large_image", title: "校园信息小站｜川大24H", description: "常用网站、校内通知、近期截止事项，一页快速找到。" },
};

export const viewport: Viewport = { themeColor: "#8f1534", colorScheme: "light" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  const analyticsEnabled = process.env.NEXT_PUBLIC_ENABLE_VERCEL_ANALYTICS === "true";
  return (
    <html lang="zh-CN" className="h-full antialiased" data-scroll-behavior="smooth">
      <body className="min-h-full"><PreferencesProvider>{children}</PreferencesProvider>{analyticsEnabled && <Analytics />}</body>
    </html>
  );
}
