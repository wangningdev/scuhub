import { createClient } from "@supabase/supabase-js";
import { activeSourceIds, isEnabledSourceId, sourceRegistrationRows } from "../src/data/sources";
import { classifyPost, inferTopics } from "../src/lib/crawler/classify";
import type { Category } from "../src/types";

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("server_configuration_missing");
  const db = createClient(url, key, { auth: { persistSession: false } });
  const { error } = await db.from("sources").upsert(sourceRegistrationRows, { onConflict: "id" });
  if (error) throw error;
  let updated = 0;
  let checked = 0;
  for (let offset = 0; ; offset += 200) {
    const result = await db.from("posts").select("id,source_id,title,category,topics,manual_overrides,updated_at")
      .in("source_id", activeSourceIds).order("id").range(offset, offset + 199);
    if (result.error) throw result.error;
    for (const post of result.data) {
      if (!isEnabledSourceId(post.source_id)) continue;
      checked++;
      const overrides: string[] = post.manual_overrides ?? [];
      const topics = overrides.includes("topics") ? post.topics : inferTopics(post.title);
      const category = overrides.includes("category") ? post.category : classifyPost(post.title, post.category as Category);
      if (category === post.category && JSON.stringify(topics) === JSON.stringify(post.topics)) continue;
      const change = await db.from("posts").update({ topics, category, updated_at: new Date().toISOString() }).eq("id", post.id).eq("updated_at", post.updated_at).select("id");
      if (change.error) throw change.error;
      updated += change.data.length;
    }
    if (result.data.length < 200) break;
  }
  console.log(JSON.stringify({ registered: sourceRegistrationRows.filter(source => source.enabled).map(source => source.id), disabled: sourceRegistrationRows.filter(source => !source.enabled).map(source => source.id), checked, updated }));
}

main().catch(error => { console.error(error instanceof Error ? error.message : "sync_failed"); process.exitCode = 1; });
