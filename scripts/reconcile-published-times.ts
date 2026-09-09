import { createClient } from "@supabase/supabase-js";
import { fetchOfficialPublication, enabledSourceIds, type ServerSourceId } from "../src/lib/server-crawler";

const sourceIds = enabledSourceIds.filter(id => id !== "competition");
const sourceSet = new Set<string>(sourceIds);

type StoredPost = {
  id: string;
  source_id: string;
  url: string;
  published_at: string;
  published_precision: "date" | "datetime";
  manual_overrides: string[] | null;
};

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("server_configuration_missing");
  const client = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await client.from("posts")
    .select("id,source_id,url,published_at,published_precision,manual_overrides")
    .in("source_id", sourceIds)
    .order("published_at", { ascending: false });
  if (error) throw error;

  const posts = (data ?? []) as StoredPost[];
  let checked = 0;
  let updated = 0;
  let unavailable = 0;
  let skippedManual = 0;
  for (let index = 0; index < posts.length; index += 4) {
    await Promise.all(posts.slice(index, index + 4).map(async (post) => {
      if (!sourceSet.has(post.source_id)) return;
      if (post.manual_overrides?.includes("publishedAt")) { skippedManual += 1; return; }
      checked += 1;
      try {
        const official = await fetchOfficialPublication(post.source_id as ServerSourceId, post.url);
        if (!official) { unavailable += 1; return; }
        const sameInstant = Date.parse(post.published_at) === Date.parse(official.publishedAt);
        if (sameInstant && post.published_precision === official.precision) return;
        const { error: updateError } = await client.from("posts").update({
          published_at: official.publishedAt,
          published_precision: official.precision,
          updated_at: new Date().toISOString(),
        }).eq("id", post.id);
        if (updateError) throw updateError;
        updated += 1;
      } catch {
        unavailable += 1;
      }
    }));
  }
  console.log(JSON.stringify({ checked, updated, unavailable, skippedManual }));
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : "reconciliation_failed");
  process.exitCode = 1;
});
