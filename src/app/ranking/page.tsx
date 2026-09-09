import type { Metadata } from "next";
import { CampusWorkspace } from "@/components/campus-workspace";
import { sites } from "@/data/sites";
import { getPublicPosts } from "@/lib/posts";

export const revalidate = 300;
export const metadata: Metadata = { title: "近 7 天热门排行", description: "查看近 7 天被有效点击过的四川大学公开通知。" };

export default async function RankingPage() {
  const feed = await getPublicPosts();
  return <CampusWorkspace view="ranking" initialFeed={feed} allSites={sites} />;
}
