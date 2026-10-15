import type { Metadata } from "next";
import Link from "next/link";
import { Sparkles } from "lucide-react";

export const metadata: Metadata = { title: "自动更新", robots: { index: false, follow: false } };
export default function AutomaticUpdatesPage() {
  return <main className="admin-shell"><section className="admin-login"><Sparkles size={34} /><h1>信息自动更新</h1><p>截止日期与校园活动均由系统自动判断并发布，无需管理员访问码或人工审核。</p><Link href="/featured">查看精选</Link><Link href="/events">查看校园活动</Link></section></main>;
}
