import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import { PreferencesProvider } from '@/components/preferences';
import { siteOrigin } from '@/lib/site-origin';

export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin()),
  title: { default: "川大24H｜四川大学校园信息入口", template: "%s｜川大24H" },
  description: "集中查找四川大学常用网站、校内最新通知与近期截止事项。",
  applicationName: "川大24H",
  openGraph: { title: "川大24H｜校园信息，一页抵达", description: "常用网站、校内通知、近期截止事项，一页快速找到。", type: "website", locale: "zh_CN" },
  twitter: { card: "summary_large_image", title: "川大24H｜校园信息，一页抵达", description: "常用网站、校内通知、近期截止事项，一页快速找到。" },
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
