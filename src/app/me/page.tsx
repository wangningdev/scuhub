import type { Metadata } from "next";
import { CampusWorkspace } from "@/components/campus-workspace";
import { sites } from "@/data/sites";
import { getPublicPosts } from "@/lib/posts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "我的",
  description: "在当前设备管理身份偏好、浅深色外观、收藏、已读记录、截止提醒与来源状态。",
  robots: { index: false, follow: false },
};

export default async function MePage() {
  const feed = await getPublicPosts({ preferCache: true });
  return <CampusWorkspace view="me" initialFeed={feed} allSites={sites} />;
}
