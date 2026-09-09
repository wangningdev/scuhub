import type { Metadata } from "next";
import { CampusWorkspace } from "@/components/campus-workspace";
import { sites } from "@/data/sites";
import { getPublicPosts } from "@/lib/posts";
import { categories, type Category } from "@/types";

export const revalidate = 300;
export const metadata: Metadata = { title: "分板块校园信息", description: "按教务学习、奖助办事、科研竞赛、校园生活和就业发展浏览四川大学公开通知。" };

export default async function SectionsPage({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  const { category } = await searchParams;
  const decoded = category ? decodeURIComponent(category) : undefined;
  const initialCategory = categories.slice(1).includes(decoded as Category) ? decoded as Category : undefined;
  const feed = await getPublicPosts();
  return <CampusWorkspace view="sections" initialFeed={feed} allSites={sites} initialCategory={initialCategory} />;
}
