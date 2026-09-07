"use client";
import { useEffect, useState } from "react";
import type { Post, PublicSource } from "@/types";

interface Feed { posts: Post[]; lastUpdatedAt: string; source?: string; sources?: PublicSource[] }
export function usePublicFeed(initial: Feed): Feed {
  const [feed, setFeed] = useState(initial);
  useEffect(() => {
    let active = true;
    let pending = false;
    const controller = new AbortController();
    async function refresh() {
      if (document.visibilityState === "hidden" || pending) return;
      pending = true;
      try {
        const response = await fetch("/api/posts", { signal: controller.signal });
        if (!response.ok) throw new Error("unavailable");
        const next: Feed = await response.json();
        if (!Array.isArray(next.posts) || typeof next.lastUpdatedAt !== "string") throw new Error("invalid feed");
        if (active) setFeed(next);
      } catch {
        if (active) setFeed(previous => ({ ...previous, source: "unavailable" }));
      } finally { pending = false; }
    }
    void refresh();
    const timer = setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return feed;
}
