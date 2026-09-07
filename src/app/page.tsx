import { HomeDashboard } from "@/components/home-dashboard";
import { sites } from "@/data/sites";
import { getPublicPosts } from "@/lib/posts";

export const revalidate = 300;

export default async function Home() {
  const { posts, lastUpdatedAt, nowIso, source, sources } = await getPublicPosts();
  return <HomeDashboard initialPosts={posts} sites={sites} lastUpdatedAt={lastUpdatedAt} nowIso={nowIso} source={source} sources={sources} />;
}
