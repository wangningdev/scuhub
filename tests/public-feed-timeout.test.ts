import { afterEach, expect, test, vi } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { posts } from "./fixtures/posts";

vi.mock("server-only", () => ({}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("a stalled Supabase request is aborted and serves the last successful feed", async () => {
  const directory = await mkdtemp(join(tmpdir(), "scu24h-timeout-"));
  const cache = join(directory, "public-feed.json");
  try {
    await writeFile(cache, JSON.stringify({ posts: [posts[0]], sources: [], lastUpdatedAt: posts[0].updatedAt, rankingAvailable: false }));
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "public");
    vi.stubEnv("PUBLIC_FEED_CACHE_PATH", cache);
    const controller = new AbortController();
    const deadline = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
    const fetchRequest = vi.fn((_url: string, options?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      if (options?.signal?.aborted) {
        reject(new DOMException("Request timed out", "TimeoutError"));
        return;
      }
      options?.signal?.addEventListener("abort", () => reject(new DOMException("Request timed out", "TimeoutError")), { once: true });
    }));
    vi.stubGlobal("fetch", fetchRequest);
    const { getPublicPosts } = await import("@/lib/posts");
    const result = getPublicPosts();
    await vi.waitFor(() => expect(fetchRequest).toHaveBeenCalledTimes(3));
    controller.abort();
    const feed = await result;
    expect(deadline).toHaveBeenCalledWith(8000);
    expect(fetchRequest.mock.calls.every(([, options]) => options?.signal === controller.signal)).toBe(true);
    expect(feed).toMatchObject({ source: "cache", posts: [posts[0]], lastUpdatedAt: posts[0].updatedAt });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
