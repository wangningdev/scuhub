import { getPublicPosts } from "@/lib/posts";

export async function GET() {
  const feed = await getPublicPosts();
  return Response.json(feed, {
    status: feed.source === "unavailable" ? 503 : 200,
    headers: { "Cache-Control": feed.source === "unavailable" ? "no-store" : "public, max-age=0, s-maxage=60" },
  });
}
