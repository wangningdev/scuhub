import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import { PreferencesProvider } from '@/components/preferences';
import { siteOrigin } from '@/lib/site-origin';

export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin()),
  title: { default: "川大24H｜校园官方信息工作台", template: "%s｜川大24H" },
  description: "面向本科生和研究生的四川大学公开通知时间线、分板块浏览、热门排行与校园网站导航。",
  applicationName: "川大24H",
  openGraph: { title: "川大24H｜校园官方信息工作台", description: "校园公开通知、近期截止和常用网站，一处快速找到。", type: "website", locale: "zh_CN" },
  twitter: { card: "summary_large_image", title: "川大24H｜校园官方信息工作台", description: "校园公开通知、近期截止和常用网站，一处快速找到。" },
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
