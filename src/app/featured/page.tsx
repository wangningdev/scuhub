import type { Metadata } from "next";
import { CampusWorkspace } from "@/components/campus-workspace";
import { sites } from "@/data/sites";
import { getPublicPosts } from "@/lib/posts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "精选", description: "按身份自动精选临近截止、学习安排、奖助办事和重要校园动态。" };
export default async function FeaturedPage() {
  const feed = await getPublicPosts();
  return <CampusWorkspace view="featured" initialFeed={feed} allSites={sites} />;
}
