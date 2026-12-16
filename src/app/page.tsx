import { CampusWorkspace } from "@/components/campus-workspace";
import { sites } from "@/data/sites";
import { getPublicPosts } from "@/lib/posts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "精选", description: "自动精选适合当前身份的重要校园动态。" };

export default async function Home() {
  const feed = await getPublicPosts();
  return <CampusWorkspace view="featured" initialFeed={feed} allSites={sites} />;
}
import type { Metadata } from "next";
