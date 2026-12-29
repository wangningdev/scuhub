import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import { PreferencesProvider } from '@/components/preferences';
import { restoreColorTheme } from '@/lib/color-theme';
import { siteOrigin } from '@/lib/site-origin';

export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin()),
  title: { default: "万事屋｜个人信息小站", template: "%s｜万事屋" },
  description: "面向四川大学学生的个人信息小站，提供精选、全部动态、热点榜、校园活动与常用网站。",
  applicationName: "万事屋",
  // Match the tab bar's system appearance, independent of the page override.
  icons: {
    icon: ["light", "dark"].flatMap((scheme) =>
      [16, 32].map((size) => ({
        url: `/wanshiwu-favicon-${size}-on-${scheme}.png`,
        sizes: `${size}x${size}`,
        type: "image/png",
        media: `(prefers-color-scheme: ${scheme})`,
      })),
    ),
  },
  openGraph: { title: "万事屋｜个人信息小站", description: "个人整理的校园公开通知、近期截止和常用网站，一处快速找到。", type: "website", locale: "zh_CN" },
  twitter: { card: "summary_large_image", title: "万事屋｜个人信息小站", description: "个人整理的校园公开通知、近期截止和常用网站，一处快速找到。" },
};

export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#9a0000" },
    { media: "(prefers-color-scheme: dark)", color: "#1d1d1f" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const analyticsEnabled = process.env.NEXT_PUBLIC_ENABLE_VERCEL_ANALYTICS === "true";
  return (
    <html lang="zh-CN" className="h-full antialiased" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: restoreColorTheme }} /></head>
      <body className="min-h-full"><PreferencesProvider>{children}</PreferencesProvider>{analyticsEnabled && <Analytics />}</body>
    </html>
  );
}
