import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { activeSourceNames, currentSourceStatuses, excludedPublicSourceId } from "@/data/sources";
import type { Post, PublicFeed, PublicSource } from "@/types";

type DbPost = Record<string, unknown>;

function withCurrentSources(feed: PublicFeed): PublicFeed {
  return {
    ...feed,
    sources: currentSourceStatuses(feed.sources),
    posts: feed.posts.filter(post => post.sourceId !== excludedPublicSourceId).map(post => {
      const name = activeSourceNames.get(post.sourceId);
      return name && name !== post.source ? { ...post, source: name } : post;
    }),
  };
}

function mapPost(row: DbPost): Post {
  return {
    id:String(row.id), title:String(row.title), url:String(row.url),
    source:String(row.source_name), sourceId:String(row.source_id),
    category:row.category as Post["category"], audience:(row.audience as Post["audience"]) ?? ["all"],
    campus:(row.campus as Post["campus"]) ?? ["all"], publishedAt:String(row.published_at),
    publishedPrecision:row.published_precision === "datetime" ? "datetime" : "date",
    summary:row.summary ? String(row.summary) : undefined,
    sourceViewCount: row.source_view_count == null ? undefined : Number(row.source_view_count),
    clickCount7d: Number(row.click_count_7d ?? 0), isHot:Boolean(row.is_hot),
    status:row.status as Post["status"], fingerprint:String(row.fingerprint),
    firstSeenAt:String(row.first_seen_at), updatedAt:String(row.updated_at),
    deadlineAt:row.deadline_at ? String(row.deadline_at) : undefined,
    deadlineStatus:(row.deadline_status as Post["deadlineStatus"]) ?? null,
    deadlineText:row.deadline_text ? String(row.deadline_text) : undefined,
    deadlineConfidence:row.deadline_confidence == null ? undefined : Number(row.deadline_confidence),
    manualOverrides:(row.manual_overrides as string[]) ?? [],
    contentKind: row.content_kind === "event" ? "event" : "notice",
    topics: (row.topics as string[]) ?? [],
    eventStartAt: row.event_start_at ? String(row.event_start_at) : undefined,
    eventEndAt: row.event_end_at ? String(row.event_end_at) : undefined,
    eventLocation: row.event_location ? String(row.event_location) : undefined,
    eventOrganizer: row.event_organizer ? String(row.event_organizer) : undefined,
    sourceViewCountUpdatedAt: row.source_view_count_updated_at ? String(row.source_view_count_updated_at) : undefined,
  };
}

const maxCacheBytes = 5 * 1024 * 1024;
const maxSnapshotBytes = 10 * 1024 * 1024;

function cachePath() {
  return process.env.PUBLIC_FEED_CACHE_PATH?.trim() || "";
}

function localSnapshotPath() {
  return process.env.SCU24H_LOCAL_SNAPSHOT_FILE?.trim() || "";
}

function isCachedFeed(value: unknown): value is Pick<PublicFeed, "posts" | "sources" | "lastUpdatedAt" | "rankingAvailable"> & { source?: unknown; nowIso?: unknown } {
  if (!value || typeof value !== "object") return false;
  const feed = value as Record<string, unknown>;
  return Array.isArray(feed.posts) && Array.isArray(feed.sources) && typeof feed.lastUpdatedAt === "string";
}

async function readLocalSnapshot(nowIso: string): Promise<PublicFeed | null> {
  const path = localSnapshotPath();
  if (!path) return null;
  try {
    const details = await stat(/* turbopackIgnore: true */ path);
    if (!details.isFile() || details.size > maxSnapshotBytes) return null;
    const parsed: unknown = JSON.parse(await readFile(/* turbopackIgnore: true */ path, "utf8"));
    if (!isCachedFeed(parsed)) return null;
    const overrideNow = process.env.SCU24H_LOCAL_SNAPSHOT_NOW_ISO?.trim();
    const fixedClock = Boolean(overrideNow && Number.isFinite(Date.parse(overrideNow)));
    const source: PublicFeed["source"] = parsed.source === "supabase" ? "supabase" : "cache";
    return withCurrentSources({
      posts: parsed.posts,
      sources: parsed.sources,
      lastUpdatedAt: parsed.lastUpdatedAt,
      rankingAvailable: parsed.rankingAvailable === true,
      source,
      nowIso: fixedClock && overrideNow ? overrideNow : nowIso,
      fixedClock,
    });
  } catch {
    return null;
  }
}

async function readCachedFeed(nowIso: string): Promise<PublicFeed | null> {
  const path = cachePath();
  if (!path) return null;
  try {
    const details = await stat(/* turbopackIgnore: true */ path);
    if (!details.isFile() || details.size > maxCacheBytes) return null;
    const parsed: unknown = JSON.parse(await readFile(/* turbopackIgnore: true */ path, "utf8"));
    if (!isCachedFeed(parsed)) return null;
    return withCurrentSources({ ...parsed, rankingAvailable: parsed.rankingAvailable === true, source: "cache", nowIso });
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
      rankingAvailable: feed.rankingAvailable,
    }), { encoding: "utf8", mode: 0o600 });
    await rename(temporary, path);
  } catch {
    // Cache persistence is a fallback and must not affect the live feed.
  }
}

export async function getPublicPosts(options: { preferCache?: boolean } = {}): Promise<PublicFeed> {
  const nowIso = new Date().toISOString();
  const unavailable: PublicFeed = { posts: [], sources: [], lastUpdatedAt: "", source: "unavailable", rankingAvailable: false, nowIso };
  if (localSnapshotPath()) {
    const snapshot = await readLocalSnapshot(nowIso);
    return snapshot ?? { ...unavailable, snapshotUnavailable: true };
  }
  if (options.preferCache) {
    const cached = await readCachedFeed(nowIso);
    if (cached) return cached;
  }
  const cachedOrUnavailable = async () => (await readCachedFeed(nowIso)) ?? unavailable;
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return cachedOrUnavailable();
  try {
    const client=createClient(url,key,{auth:{persistSession:false}});
    const signal = AbortSignal.timeout(8000);
    const [{data,error},sourceResult,rankingResult]=await Promise.all([
      client.from("posts").select("*").eq("status","published").neq("source_id", excludedPublicSourceId)
        .order("published_at",{ascending:false}).limit(200).abortSignal(signal),
      client.from("sources").select("id,name,last_success_at,consecutive_failures").eq("enabled",true).abortSignal(signal),
      client.rpc("get_public_post_click_counts").abortSignal(signal),
    ]);
    if (error) return cachedOrUnavailable();
    const clickCounts = new Map<string, number>(
      (rankingResult.data ?? []).map((row: Record<string, unknown>) => [
        String(row.post_id),
        Number(row.click_count ?? 0),
      ]),
    );
    const mapped=(data ?? []).map((row)=>({
      ...mapPost(row as DbPost),
      clickCount7d: clickCounts.get(String(row.id)) ?? 0,
    }));
    const sources: PublicSource[] = (sourceResult.data ?? []).map(row => ({id:row.id,name:row.name,lastSuccessAt:row.last_success_at,consecutiveFailures:row.consecutive_failures}));
    const sevenDaysAgo = Date.now() - 7 * 86400000;
    const feed = withCurrentSources({ posts: mapped, sources, lastUpdatedAt: "", source: "supabase", rankingAvailable: false, nowIso });
    feed.rankingAvailable = feed.posts.some(post => Date.parse(post.publishedAt) >= sevenDaysAgo && post.sourceViewCount != null);
    feed.lastUpdatedAt = feed.posts.reduce((latest, post) => post.updatedAt > latest ? post.updatedAt : latest, "");
    await writeCachedFeed(feed);
    return feed;
  } catch {
    return cachedOrUnavailable();
  }
}
