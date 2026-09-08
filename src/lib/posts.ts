import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { createClient } from "@supabase/supabase-js";
import type { Post, PublicFeed, PublicSource } from "@/types";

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

const maxCacheBytes = 5 * 1024 * 1024;

function cachePath() {
  return process.env.PUBLIC_FEED_CACHE_PATH?.trim() || "";
}

function isCachedFeed(value: unknown): value is Pick<PublicFeed, "posts" | "sources" | "lastUpdatedAt"> {
  if (!value || typeof value !== "object") return false;
  const feed = value as Record<string, unknown>;
  return Array.isArray(feed.posts) && Array.isArray(feed.sources) && typeof feed.lastUpdatedAt === "string";
}

async function readCachedFeed(nowIso: string): Promise<PublicFeed | null> {
  const path = cachePath();
  if (!path) return null;
  try {
    const details = await stat(/* turbopackIgnore: true */ path);
    if (!details.isFile() || details.size > maxCacheBytes) return null;
    const parsed: unknown = JSON.parse(await readFile(/* turbopackIgnore: true */ path, "utf8"));
    if (!isCachedFeed(parsed)) return null;
    return { ...parsed, source: "cache", nowIso };
  } catch {
    return null;
  }
}

async function writeCachedFeed(feed: PublicFeed) {
  const path = cachePath();
  if (!path) return;
  const temporary = `${path}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(temporary, JSON.stringify({
      posts: feed.posts,
      sources: feed.sources,
      lastUpdatedAt: feed.lastUpdatedAt,
    }), { encoding: "utf8", mode: 0o600 });
    await rename(temporary, path);
  } catch {
    // Cache persistence is a fallback and must not affect the live feed.
  }
}

export async function getPublicPosts(): Promise<PublicFeed> {
  const nowIso = new Date().toISOString();
  const unavailable: PublicFeed = { posts: [], sources: [], lastUpdatedAt: "", source: "unavailable", nowIso };
  const cachedOrUnavailable = async () => (await readCachedFeed(nowIso)) ?? unavailable;
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return cachedOrUnavailable();
  try {
    const client=createClient(url,key,{auth:{persistSession:false}});
    const [{data,error},sourceResult]=await Promise.all([
      client.from("posts").select("*").eq("status","published").order("published_at",{ascending:false}).limit(200),
      client.from("sources").select("id,name,last_success_at,consecutive_failures").eq("enabled",true),
    ]);
    if (error) return cachedOrUnavailable();
    const mapped=(data ?? []).map((row)=>mapPost(row as DbPost));
    const sources: PublicSource[] = (sourceResult.data ?? []).map(row => ({id:row.id,name:row.name,lastSuccessAt:row.last_success_at,consecutiveFailures:row.consecutive_failures}));
    const feed: PublicFeed = { posts:mapped, sources, lastUpdatedAt:mapped.reduce((latest,post)=>post.updatedAt>latest?post.updatedAt:latest,""), source:"supabase", nowIso };
    await writeCachedFeed(feed);
    return feed;
  } catch {
    return cachedOrUnavailable();
  }
}
