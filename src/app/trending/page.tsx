import type { Metadata } from "next";
import { CampusWorkspace } from "@/components/campus-workspace";
import { sites } from "@/data/sites";
import { getPublicPosts } from "@/lib/posts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "热点榜",
  description: "按官网公开浏览量查看近 7 天的四川大学校园热点。",
};

export default async function TrendingPage() {
  const feed = await getPublicPosts();
  return <CampusWorkspace view="ranking" initialFeed={feed} allSites={sites} />;
}
