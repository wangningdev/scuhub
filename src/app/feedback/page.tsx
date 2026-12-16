import type { Metadata } from "next";
import { CampusWorkspace } from "@/components/campus-workspace";
import { sites } from "@/data/sites";
import { getPublicPosts } from "@/lib/posts";

export const metadata: Metadata = { title: "反馈", description: "告诉万事屋你遇到的问题或希望增加的功能。" };
export const dynamic = "force-dynamic";
export default async function FeedbackPage() {
  return <CampusWorkspace view="feedback" initialFeed={await getPublicPosts({ preferCache: true })} allSites={sites} />;
}
