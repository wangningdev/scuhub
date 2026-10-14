"use client";
import { useEffect, useState } from "react";
import type { PublicFeed } from "@/types";

type InitialFeed = Pick<PublicFeed, "posts" | "lastUpdatedAt" | "nowIso"> & Partial<Pick<PublicFeed, "source" | "sources" | "rankingAvailable">>;

export function usePublicFeed(initial: InitialFeed): PublicFeed {
  const [feed, setFeed] = useState<PublicFeed>(() => ({
    posts: initial.posts,
    lastUpdatedAt: initial.lastUpdatedAt,
    nowIso: initial.nowIso,
    source: initial.source ?? "unavailable",
    sources: initial.sources ?? [],
    rankingAvailable: initial.rankingAvailable ?? false,
  }));
  useEffect(() => {
    let active = true;
    let pending = false;
    let inFlight: AbortController | null = null;
    async function refresh() {
      if (document.visibilityState === "hidden" || pending) return;
      pending = true;
      const controller = new AbortController();
      inFlight = controller;
      const timeout = setTimeout(() => controller.abort(), 15000);
      try {
        const response = await fetch("/api/posts", { signal: controller.signal });
        if (!response.ok) throw new Error("unavailable");
        const next: PublicFeed = await response.json();
        if (!Array.isArray(next.posts) || typeof next.lastUpdatedAt !== "string") throw new Error("invalid feed");
        if (active) setFeed(next);
      } catch {
        if (active) setFeed(previous => ({ ...previous, source: "unavailable" }));
      } finally {
        clearTimeout(timeout);
        inFlight = null;
        pending = false;
      }
    }
    void refresh();
    const timer = setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      inFlight?.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return feed;
}
