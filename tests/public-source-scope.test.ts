import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { GET } from "@/app/api/posts/route";
import { posts } from "./fixtures/posts";
import { activeSourceIds, sources } from "@/data/sources";
import { getPublicPosts } from "@/lib/posts";
import { buildShanghaiMonthGrid } from "@/lib/schedule";
import type { PublicFeed } from "@/types";

vi.mock("server-only", () => ({}));

const now = "2026-12-15T01:24:00+08:00";
const event = { ...posts[0], id: "other", title: "体育学院联合举办体育文化周", contentKind: "event", eventStartAt: now } as const;
const oldFeed = {
  posts: [
    { ...event, id: "hidden-event", sourceId: "campus-events", source: "旧名" },
    event,
    { ...posts[1], id: "hidden-notice", sourceId: "campus-events", deadlineAt: now },
    { ...posts[1], id: "legacy", sourceId: "finance", source: "四川大学体育学院", deadlineAt: now },
    { ...posts[0], id: "unknown", sourceId: "other-source", source: "其他来源" },
  ],
  sources: sources.map(({ id, name }) => ({ id, name })),
  lastUpdatedAt: now,
};
const request = vi.fn<typeof fetch>();
let directory: string;
let cache: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "public-scope-"));
  cache = join(directory, "cache.json");
  await writeFile(cache, JSON.stringify(oldFeed));
  vi.stubEnv("PUBLIC_FEED_CACHE_PATH", cache);
  vi.stubEnv("SCU24H_LOCAL_SNAPSHOT_FILE", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://database.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-only");
  vi.stubGlobal("fetch", request.mockReset().mockRejectedValue(new Error("unexpected request")));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await rm(directory, { recursive: true, force: true });
});

test("cache-first, unconfigured and failed live reads preserve all other rows and the cache file", async () => {
  const modified = (await stat(cache)).mtimeMs;
  const expected = oldFeed.posts.filter(post => post.sourceId !== "campus-events");
  const cached = await getPublicPosts({ preferCache: true });
  expect(cached.posts).toEqual(expected);
  expect(cached.sources.map(source => source.id)).toEqual(activeSourceIds);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  expect((await getPublicPosts()).posts).toEqual(expected);
  expect(request).not.toHaveBeenCalled();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://database.test");
  request.mockImplementation(async () => Response.json({ error: "offline" }, { status: 400 }));
  const response = await GET();
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ source: "cache", posts: expected });
  expect(request).toHaveBeenCalledTimes(3);
  expect(await readFile(cache, "utf8")).toEqual(JSON.stringify(oldFeed));
  expect((await stat(cache)).mtimeMs).toBe(modified);
  const day = buildShanghaiMonthGrid(2026, 12, cached.posts, Date.parse(now)).find(cell => cell.isToday)!;
  expect(day.events.map(post => post.id)).toEqual(["other"]);
  expect(day.deadlines.map(post => post.id)).toEqual(["legacy"]);
});

test("live API excludes the source before the limit and also handles stale responses before ranking and caching", async () => {
  const urls: URL[] = [];
  request.mockImplementation(async input => {
    const url = new URL(String(input));
    urls.push(url);
    if (url.pathname.endsWith("/sources")) return Response.json(oldFeed.sources);
    if (url.pathname.endsWith("/posts")) return Response.json(oldFeed.posts.map(post => ({
      id: post.id, source_id: post.sourceId, source_name: post.source, title: post.title,
      published_at: new Date().toISOString(), status: "published", content_kind: post.contentKind,
      updated_at: post.sourceId === "campus-events" ? "2099-01-01" : now,
      source_view_count: post.sourceId === "campus-events" ? 100 : null,
    })));
    return Response.json([{ post_id: "other", click_count: 5 }]);
  });
  const response = await GET();
  const feed: PublicFeed = await response.json();
  expect(response.status).toBe(200);
  expect(feed).toMatchObject({ source: "supabase", rankingAvailable: false, lastUpdatedAt: now });
  expect(feed.sources.map(source => source.id)).toEqual(activeSourceIds);
  expect(feed.posts.map(post => post.id)).toEqual(["other", "legacy", "unknown"]);
  expect(feed.posts[0]).toMatchObject({ title: event.title, clickCount7d: 5 });
  const query = urls.find(url => url.pathname.endsWith("/posts"))!.searchParams;
  expect(query.get("source_id")).toBe("neq.campus-events");
  expect(query.get("limit")).toBe("200");
  expect(JSON.parse(await readFile(cache, "utf8")).posts).toEqual(feed.posts);
});

test("a broken explicit snapshot returns 503 even with a valid cache and configured database", async () => {
  const snapshot = join(directory, "broken.json");
  await writeFile(snapshot, "{");
  vi.stubEnv("SCU24H_LOCAL_SNAPSHOT_FILE", snapshot);
  const response = await GET();
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ posts: [], sources: [], snapshotUnavailable: true });
  expect(request).not.toHaveBeenCalled();
});

const fixture = process.env.SCU24H_VERIFY_SNAPSHOT;
test.runIf(fixture)("the December 15 snapshot keeps exactly the other 178 posts in original order", async () => {
  const path = fixture!;
  const bytes = await readFile(path);
  const modified = (await stat(path)).mtimeMs;
  const original: PublicFeed = JSON.parse(bytes.toString());
  const expected = original.posts.filter(post => post.sourceId !== "campus-events");
  const removed = original.posts.filter(post => post.sourceId === "campus-events");
  const statuses = original.sources.filter(source => source.id !== "campus-events");
  expect(original.posts).toHaveLength(200);
  expect(original.sources).toHaveLength(11);
  expect(removed.filter(post => post.contentKind === "event")).toHaveLength(14);
  expect(removed.filter(post => post.contentKind === "notice")).toHaveLength(8);
  expect(expected).toHaveLength(178);
  expect(statuses.map(source => source.id).sort()).toEqual([...activeSourceIds].sort());
  vi.stubEnv("SCU24H_LOCAL_SNAPSHOT_FILE", path);
  vi.stubEnv("SCU24H_LOCAL_SNAPSHOT_NOW_ISO", now);
  const response = await GET();
  expect(response.status).toBe(200);
  const api: PublicFeed = await response.json();
  for (const feed of [api, await getPublicPosts({ preferCache: true })]) {
    expect(feed.fixedClock).toBe(true);
    expect(feed.nowIso).toBe(now);
    expect(feed.posts).toStrictEqual(expected);
    expect(feed.sources).toStrictEqual(statuses);
  }
  expect(api.posts.filter(post => post.sourceId === "mental-health")).toHaveLength(3);
  expect(api.posts.some(post => post.sourceId === "tuanwei" && post.title.includes("跑步活动"))).toBe(true);
  expect(api.posts.some(post => post.sourceId === "jwc" && post.title.includes("体质健康测试"))).toBe(true);
  const days = buildShanghaiMonthGrid(2026, 12, api.posts, Date.parse(now));
  expect(days.flatMap(day => day.events)).toHaveLength(0);
  expect(days.flatMap(day => day.deadlines).length).toBeGreaterThan(0);
  expect(request).not.toHaveBeenCalled();
  expect(bytes.equals(await readFile(path))).toBe(true);
  expect((await stat(path)).mtimeMs).toBe(modified);
  const hash = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");
  console.log(JSON.stringify({
    originalSha256: hash(bytes),
    remainingIdsSha256: hash(JSON.stringify(api.posts.map(post => post.id))),
    remainingPostsSha256: hash(JSON.stringify(api.posts)),
    remainingBySource: Object.fromEntries([...new Set(api.posts.map(post => post.sourceId))].map(id =>
      [id, api.posts.filter(post => post.sourceId === id).length])),
  }));
});
