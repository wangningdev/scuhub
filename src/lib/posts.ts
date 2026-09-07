import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Post, PublicSource } from "@/types";

type DbPost = Record<string, unknown>;

function mapPost(row: DbPost): Post {
  return {
    id:String(row.id), title:String(row.title), url:String(row.url),
    source:String(row.source_name), sourceId:String(row.source_id),
    category:row.category as Post["category"], audience:(row.audience as Post["audience"]) ?? ["all"],
    campus:(row.campus as Post["campus"]) ?? ["all"], publishedAt:String(row.published_at),
    publishedPrecision:row.published_precision === "datetime" ? "datetime" : "date",
    summary:row.summary ? String(row.summary) : undefined, isHot:Boolean(row.is_hot),
    status:row.status as Post["status"], fingerprint:String(row.fingerprint),
    firstSeenAt:String(row.first_seen_at), updatedAt:String(row.updated_at),
    deadlineAt:row.deadline_at ? String(row.deadline_at) : undefined,
    deadlineStatus:(row.deadline_status as Post["deadlineStatus"]) ?? null,
    deadlineText:row.deadline_text ? String(row.deadline_text) : undefined,
    deadlineConfidence:row.deadline_confidence == null ? undefined : Number(row.deadline_confidence),
    manualOverrides:(row.manual_overrides as string[]) ?? [],
  };
}

export async function getPublicPosts() {
  const nowIso = new Date().toISOString();
  const unavailable = { posts: [] as Post[], sources: [] as PublicSource[], lastUpdatedAt: "", source: "unavailable", nowIso };
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return unavailable;
  try {
    const client=createClient(url,key,{auth:{persistSession:false}});
    const [{data,error},sourceResult]=await Promise.all([
      client.from("posts").select("*").eq("status","published").order("published_at",{ascending:false}).limit(200),
      client.from("sources").select("id,name,last_success_at,consecutive_failures").eq("enabled",true),
    ]);
    if (error) return unavailable;
    const mapped=(data ?? []).map((row)=>mapPost(row as DbPost));
    const sources: PublicSource[] = (sourceResult.data ?? []).map(row => ({id:row.id,name:row.name,lastSuccessAt:row.last_success_at,consecutiveFailures:row.consecutive_failures}));
    return { posts:mapped, sources, lastUpdatedAt:mapped.reduce((latest,post)=>post.updatedAt>latest?post.updatedAt:latest,""), source:"supabase", nowIso };
  } catch {
    return unavailable;
  }
}
