import type { Metadata } from "next";
import { CampusWorkspace } from "@/components/campus-workspace";
import { sites } from "@/data/sites";
import { getPublicPosts } from "@/lib/posts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "校园活动", description: "系统自动整理的校园讲座、展览、比赛与文化活动。" };
export default async function EventsPage() {
  const feed = await getPublicPosts();
  return <CampusWorkspace view="events" initialFeed={feed} allSites={sites} />;
}
