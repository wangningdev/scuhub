import type { Metadata } from "next";
import { NewsExplorer } from "@/components/news-explorer";
import { SimpleHeader } from "@/components/simple-header";
import { getPublicPosts } from "@/lib/posts";

export const revalidate=300;
export const metadata:Metadata={ title:"全部校园信息", description:"按时间、分类与培养层次查看四川大学公开通知。" };
export default async function NewsPage(){const data=await getPublicPosts();return <main className="min-h-screen"><SimpleHeader title="校园通知" description="按时间、分类和培养层次，找到与你有关的校园消息。"/><NewsExplorer posts={data.posts} lastUpdatedAt={data.lastUpdatedAt} nowIso={data.nowIso} source={data.source} sources={data.sources}/></main>}
