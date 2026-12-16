import { CampusWorkspace } from "@/components/campus-workspace";
import { sites } from "@/data/sites";
import { getPublicPosts } from "@/lib/posts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "全部动态", description: "按发布时间查看适合当前身份的校园通知和活动。" };

export default async function TimelinePage() {
  const feed = await getPublicPosts();
  return <CampusWorkspace view="timeline" initialFeed={feed} allSites={sites} />;
}
import type { Metadata } from "next";
