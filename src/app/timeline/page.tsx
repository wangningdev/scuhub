import { CampusWorkspace } from "@/components/campus-workspace";
import { sites } from "@/data/sites";
import { getPublicPosts } from "@/lib/posts";

export const revalidate = 300;

export default async function TimelinePage() {
  const feed = await getPublicPosts();
  return <CampusWorkspace view="timeline" initialFeed={feed} allSites={sites} />;
}
