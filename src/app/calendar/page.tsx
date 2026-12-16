import type { Metadata } from "next";
import { CampusWorkspace } from "@/components/campus-workspace";
import { sites } from "@/data/sites";
import { getPublicPosts } from "@/lib/posts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "校园日历",
  description: "按月份查看已确认截止事项、校园活动日程与本地截止提醒。",
};

export default async function CalendarPage() {
  const feed = await getPublicPosts();
  return <CampusWorkspace view="calendar" initialFeed={feed} allSites={sites} />;
}
