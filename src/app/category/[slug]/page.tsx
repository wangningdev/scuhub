import { notFound } from "next/navigation";
import { NewsExplorer } from "@/components/news-explorer";
import { SimpleHeader } from "@/components/simple-header";
import { categories, type Category } from "@/types";
import { getPublicPosts } from "@/lib/posts";

const valid=categories.slice(1) as readonly Category[];
export function generateStaticParams(){return valid.map((slug)=>({slug}));}
export const revalidate=300;
export default async function CategoryPage({params}:PageProps<"/category/[slug]">){const {slug}=await params;const decoded=decodeURIComponent(slug) as Category;if(!valid.includes(decoded))notFound();const data=await getPublicPosts();return <main className="min-h-screen"><SimpleHeader title={decoded} description={`集中查看与“${decoded}”相关的公开校园信息。`}/><NewsExplorer posts={data.posts.filter((post)=>post.category===decoded)} lastUpdatedAt={data.lastUpdatedAt} initialCategory={decoded} nowIso={data.nowIso} source={data.source} sources={data.sources}/></main>}
