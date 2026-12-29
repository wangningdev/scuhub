// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { usePublicFeed } from "@/components/use-public-feed";
import { posts } from "./fixtures/posts";
import type { PublicFeed } from "@/types";

const initial: PublicFeed = { posts: [posts[0]], sources: [], lastUpdatedAt: posts[0].updatedAt, source: "supabase", rankingAvailable: false, nowIso: "2026-10-14T10:00:00+08:00" };

function FeedProbe() {
  const feed = usePublicFeed(initial);
  return <div><span>{feed.source}</span><span>{feed.posts[0]?.title}</span></div>;
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("a stalled browser refresh retains notices and permits the next refresh", async () => {
  vi.useFakeTimers();
  const refreshed = { ...initial, posts: [{ ...posts[0], title: "恢复连接后的通知" }] };
  const request = vi.fn()
    .mockImplementationOnce((_url: string, options: RequestInit) => new Promise((_resolve, reject) => {
      options.signal?.addEventListener("abort", () => reject(new DOMException("Timed out", "AbortError")), { once: true });
    }))
    .mockResolvedValue({ ok: true, json: async () => refreshed });
  vi.stubGlobal("fetch", request);
  render(<FeedProbe />);
  await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
  expect(screen.getByText("unavailable")).toBeTruthy();
  expect(screen.getByText(posts[0].title)).toBeTruthy();
  await act(async () => { await vi.advanceTimersByTimeAsync(45000); });
  expect(request).toHaveBeenCalledTimes(2);
  expect(screen.getByText("supabase")).toBeTruthy();
  expect(screen.getByText("恢复连接后的通知")).toBeTruthy();
});
