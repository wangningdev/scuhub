"use client";
import { useState } from "react";
import type { Category, Post, PublicFeedSource, PublicSource } from "@/types";
import { matchFilters, searchPosts } from "@/lib/frontend";
import { usePreferences, useNow } from "./preferences";
import { usePublicFeed } from "./use-public-feed";
import {
  SearchBox,
  CategoryFilter,
  PostRow,
  Footer,
  Empty,
  DataNote,
  SourceNote,
} from "./workspace-ui";
export function NewsExplorer({
  posts,
  lastUpdatedAt,
  initialCategory = "全部",
  source,
  sources,
  nowIso,
}: {
  posts: Post[];
  lastUpdatedAt: string;
  initialCategory?: Category | "全部";
  source?: PublicFeedSource;
  sources?: PublicSource[];
  nowIso: string;
}) {
  const { prefs } = usePreferences();
  const live = usePublicFeed({ posts, lastUpdatedAt, nowIso, source, sources });
  const now = useNow(nowIso);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category | "全部">(initialCategory);
  const [limit, setLimit] = useState(20);
  const results = searchPosts(live.posts, query).filter((p) =>
    matchFilters(p, prefs, category),
  );
  return (
    <>
      <section className="workspace news-page">
        <SearchBox
          value={query}
          onChange={(v) => {
            setQuery(v);
            setLimit(20);
          }}
          placeholder="搜索通知标题、来源或内容摘要"
        />
        <div className="directory-toolbar">
          <span className="muted">{results.length} 条校园信息</span>
          <DataNote source={live.source} lastUpdatedAt={live.lastUpdatedAt} />
        </div>
        <section className="panel">
          <SourceNote sources={live.sources} now={now} />
          <CategoryFilter
            locked={initialCategory !== "全部"}
            value={category}
            onChange={(v) => {
              setCategory(v);
              setLimit(20);
            }}
          />
          {results.slice(0, limit).map((p) => (
            <PostRow key={p.id} post={p} now={now} />
          ))}
          {!results.length && (
            <Empty>当前筛选下暂无信息，试试其他关键词。</Empty>
          )}
          {results.length > limit && (
            <button
              className="load-more"
              onClick={() => setLimit((n) => n + 20)}
            >
              加载更多 · 还有 {results.length - limit} 条
            </button>
          )}
        </section>
      </section>
      <Footer />
    </>
  );
}
