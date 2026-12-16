import type { Metadata } from "next";
import { CampusWorkspace } from "@/components/campus-workspace";
import { sites } from "@/data/sites";
import { getPublicPosts } from "@/lib/posts";
import { categories, type Category } from "@/types";

const sectionLabelAliases: Record<string, Category> = {
  奖助办事: "校园办事",
  校园生活: "生活服务",
  就业发展: "就业实习",
};

export const revalidate = 300;
export const metadata: Metadata = { title: "分板块校园信息", description: "按教务学习、奖助办事、科研竞赛和校园生活浏览四川大学公开通知。" };

export default async function SectionsPage({ searchParams }: PageProps<"/sections">) {
  const { category } = await searchParams;
  const initialCategory = typeof category === "string"
    ? (categories.slice(1).includes(category as Category) ? category as Category : sectionLabelAliases[category])
    : undefined;
  const feed = await getPublicPosts({ preferCache: true });
  return <CampusWorkspace view="sections" initialFeed={feed} allSites={sites} initialCategory={initialCategory} />;
}
