"use client";
import { useState } from "react";
import type { Site, Category } from "@/types";
import { matchFilters, searchSites } from "@/lib/frontend";
import { usePreferences } from "./preferences";
import {
  SearchBox,
  CategoryFilter,
  SiteTile,
  Footer,
  Empty,
} from "./workspace-ui";
import { LinkReportDialog } from "./link-report-dialog";
export function SiteDirectory({ sites }: { sites: Site[] }) {
  const { prefs } = usePreferences();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category | "全部">("全部");
  const [favorites, setFavorites] = useState(false);
  const [report, setReport] = useState<Site | null>(null);
  const results = searchSites(sites, query)
    .filter(
      (s) =>
        matchFilters(s, prefs, category) &&
        (!favorites || prefs.favoriteSiteIds.includes(s.id)),
    )
    .sort(
      (a, b) =>
        Number(prefs.favoriteSiteIds.includes(b.id)) -
          Number(prefs.favoriteSiteIds.includes(a.id)) ||
        Number(b.isHot) - Number(a.isHot),
    );
  return (
    <>
      <section className="workspace directory-page">
        <SearchBox
          value={query}
          onChange={setQuery}
          placeholder="搜索网站名称、别名或用途"
        />
        <div className="directory-toolbar">
          <div className="segmented">
            <button
              className={!favorites ? "selected" : ""}
              aria-pressed={!favorites}
              onClick={() => setFavorites(false)}
            >
              全部入口
            </button>
            <button
              className={favorites ? "selected" : ""}
              aria-pressed={favorites}
              onClick={() => setFavorites(true)}
            >
              我的收藏 · {prefs.favoriteSiteIds.length}
            </button>
          </div>
          <span className="muted">{results.length} 个入口</span>
        </div>
        <CategoryFilter value={category} onChange={setCategory} />
        <div className="directory-grid">
          {results.map((s) => (
            <SiteTile key={s.id} site={s} onReport={setReport} />
          ))}
        </div>
        {!results.length && (
          <Empty>
            {favorites
              ? "还没有匹配的收藏，点击入口旁的星标添加。"
              : "没有匹配的网站，请调整筛选或关键词。"}
          </Empty>
        )}
      </section>
      <Footer />
      {report && (
        <LinkReportDialog site={report} onClose={() => setReport(null)} />
      )}
    </>
  );
}
