import "server-only";
import { createClient } from "@supabase/supabase-js";
import { posts as fallbackPosts, postsLastUpdatedAt } from "@/data/posts";
import type { Post } from "@/types";

type DbPost = Record<string, unknown>;

function mapPost(row: DbPost): Post {
  return {
    id:String(row.id), title:String(row.title), url:String(row.url),
    source:String(row.source_name), sourceId:String(row.source_id),
    category:row.category as Post["category"], audience:(row.audience as Post["audience"]) ?? ["all"],
    campus:(row.campus as Post["campus"]) ?? ["all"], publishedAt:String(row.published_at),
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

export async function getPublicPosts():Promise<{posts:Post[];lastUpdatedAt:string;source:"supabase"|"fallback";nowIso:string}> {
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return { posts:fallbackPosts, lastUpdatedAt:postsLastUpdatedAt, source:"fallback", nowIso:new Date().toISOString() };
  try {
    const client=createClient(url,key,{auth:{persistSession:false}});
    const { data,error }=await client.from("posts").select("*").eq("status","published").order("published_at",{ascending:false}).limit(200);
    if (error || !data?.length) throw error ?? new Error("No public posts");
    const mapped=data.map((row)=>mapPost(row as DbPost));
    return { posts:mapped, lastUpdatedAt:mapped.reduce((latest,post)=>post.updatedAt>latest?post.updatedAt:latest,mapped[0].updatedAt), source:"supabase", nowIso:new Date().toISOString() };
  } catch {
    return { posts:fallbackPosts, lastUpdatedAt:postsLastUpdatedAt, source:"fallback", nowIso:new Date().toISOString() };
  }
}
