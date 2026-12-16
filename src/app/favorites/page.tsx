import type { Metadata } from "next";
import { CampusWorkspace } from "@/components/campus-workspace";
import { sites } from "@/data/sites";
import { getPublicPosts } from "@/lib/posts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "我的收藏",
  description: "在当前设备集中查看收藏的校园通知和常用网站。",
  robots: { index: false, follow: false },
};

export default async function FavoritesPage() {
  const feed = await getPublicPosts({ preferCache: true });
  return <CampusWorkspace view="favorites" initialFeed={feed} allSites={sites} />;
}
