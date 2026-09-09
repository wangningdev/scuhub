"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays } from "lucide-react";
import type { Post, PublicFeedSource, PublicSource, Site, Category } from "@/types";
import {
  matchFilters,
  searchSites,
  searchPosts,
  isTodayPost,
  upcomingPosts,
  formatDate,
} from "@/lib/frontend";
import { useNow, usePreferences } from "./preferences";
import {
  Header,
  Footer,
  SearchBox,
  CategoryFilter,
  SiteTile,
  PostRow,
  PanelTitle,
  DeadlineList,
  Empty,
  DataNote,
  SourceNote,
} from "./workspace-ui";
import { LinkReportDialog } from "./link-report-dialog";
import { usePublicFeed } from "./use-public-feed";

export function HomeDashboard({
  initialPosts,
  sites,
  lastUpdatedAt,
  nowIso,
  source,
  sources,
}: {
  initialPosts: Post[];
  sites: Site[];
  lastUpdatedAt: string;
  nowIso: string;
  source?: PublicFeedSource;
  sources?: PublicSource[];
}) {
  const { prefs, setPrefs } = usePreferences();
  const live = usePublicFeed({ posts: initialPosts, lastUpdatedAt, nowIso, source, sources });
  const now = useNow(nowIso);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category | "全部">("全部");
  const [today, setToday] = useState(false);
  const [report, setReport] = useState<Site | null>(null);
  const [siteLimit, setSiteLimit] = useState(8);
  const [postLimit, setPostLimit] = useState(8);
  const allSites = searchSites(sites, query)
    .filter((s) => matchFilters(s, prefs))
    .sort(
      (a, b) =>
        Number(prefs.favoriteSiteIds.includes(b.id)) -
          Number(prefs.favoriteSiteIds.includes(a.id)) ||
        Number(b.isHot) - Number(a.isHot),
    );
  const allPosts = searchPosts(live.posts, query).filter((p) =>
    matchFilters(p, prefs),
  );
  const feed = allPosts.filter(
    (p) => matchFilters(p, prefs, category) && (!today || isTodayPost(p, now)),
  );
  const deadlines = upcomingPosts(
    searchPosts(live.posts, "").filter((p) => matchFilters(p, prefs)),
    now,
  );
  const searching = !!query.trim();
  return (
    <>
      <Header />
      <main className="workspace main-workspace">
        <div className="welcome-line">
          <div>
            <h1>
              校园日常，从这里开始<span className="brand-text">。</span>
            </h1>
            <p>常用系统、最新通知与截止事项，都在手边。</p>
          </div>
          <span className="date-caption">
            <CalendarDays size={16} />
            {formatDate(now)} ·{" "}
            {new Intl.DateTimeFormat("zh-CN", {
              timeZone: "Asia/Shanghai",
              weekday: "long",
            }).format(now)}
          </span>
        </div>
        <SearchBox
          value={query}
          onChange={(v) => {
            setQuery(v);
            setSiteLimit(8);
            setPostLimit(8);
          }}
        />
        <div className="under-search">
          <span>
            试试：
            {["选课", "图书馆", "奖学金"].map((q) => (
              <button
                key={q}
                className="text-button"
                onClick={() => setQuery(q)}
              >
                {q}
              </button>
            ))}
          </span>
          <a href="#deadlines" className="text-button">
            查看近期截止 <ArrowRight size={14} />
          </a>
        </div>
        {searching ? (
          <section className="search-results" aria-live="polite">
            <div className="result-heading">
              <h2>搜索结果</h2>
              <span>
                “{query.trim()}” · {allSites.length} 个入口，{allPosts.length}{" "}
                条信息
              </span>
            </div>
            <section className="panel">
              <PanelTitle title="校园入口" count={allSites.length} />
              <div className="directory-grid">
                {allSites.slice(0, siteLimit).map((s) => (
                  <SiteTile key={s.id} site={s} onReport={setReport} />
                ))}
              </div>
              {!allSites.length && (
                <Empty>没有匹配的入口，试试其他关键词。</Empty>
              )}
              {allSites.length > siteLimit && (
                <button
                  className="load-more"
                  onClick={() => setSiteLimit((n) => n + 8)}
                >
                  展开更多入口
                </button>
              )}
            </section>
            <section className="panel">
              <PanelTitle title="校园信息" count={allPosts.length} />
              {allPosts.slice(0, postLimit).map((p) => (
                <PostRow key={p.id} post={p} now={now} />
              ))}
              {!allPosts.length && <Empty>没有匹配的通知。</Empty>}
              {allPosts.length > postLimit && (
                <button
                  className="load-more"
                  onClick={() => setPostLimit((n) => n + 8)}
                >
                  展开更多信息
                </button>
              )}
            </section>
          </section>
        ) : (
          <>
            <section className="panel quick-panel">
              <PanelTitle title="常用入口">
                <Link className="text-button" href="/sites">
                  全部 {sites.length} 个 <ArrowRight size={14} />
                </Link>
              </PanelTitle>
              <div className="quick-grid">
                {allSites.slice(0, 12).map((s) => (
                  <SiteTile compact key={s.id} site={s} onReport={setReport} />
                ))}
              </div>
              {!allSites.length && <Empty>当前筛选下暂无校园入口。</Empty>}
            </section>
            <div className="dashboard-columns">
              <section className="panel news-panel">
                <PanelTitle title="川大通知">
                  <Link className="text-button" href="/news">
                    全部通知 <ArrowRight size={14} />
                  </Link>
                </PanelTitle>
                <div className="feed-toolbar">
                  <div className="segmented">
                    <button
                      className={!today ? "selected" : ""}
                      aria-pressed={!today}
                      onClick={() => setToday(false)}
                    >
                      最新通知
                    </button>
                    <button
                      className={today ? "selected" : ""}
                      aria-pressed={today}
                      onClick={() => setToday(true)}
                    >
                      24 小时内
                    </button>
                  </div>
                  <DataNote source={live.source} lastUpdatedAt={live.lastUpdatedAt} />
                </div>
                <SourceNote sources={live.sources} now={now} />
                <CategoryFilter value={category} onChange={setCategory} />
                {category !== "全部" && (
                  <button
                    className="text-button follow-button"
                    onClick={() =>
                      setPrefs((p) => ({
                        ...p,
                        followedCategories: p.followedCategories.includes(
                          category,
                        )
                          ? p.followedCategories.filter((c) => c !== category)
                          : [...p.followedCategories, category],
                      }))
                    }
                  >
                    {prefs.followedCategories.includes(category)
                      ? "取消关注此分类"
                      : "关注此分类的截止提醒"}
                  </button>
                )}
                {feed.slice(0, 6).map((p) => (
                  <PostRow key={p.id} post={p} now={now} />
                ))}
                {!feed.length && (
                  <Empty>
                    {live.source === "unavailable" ? "通知暂时无法刷新" : today ? "过去 24 小时暂无可确认的新内容（仅有日期的通知请查看历史）" : "当前筛选下暂无通知"}
                    {today && (
                      <button
                        className="text-button"
                        onClick={() => setToday(false)}
                      >
                        查看历史通知
                      </button>
                    )}
                  </Empty>
                )}
              </section>
              <aside className="panel deadline-panel" id="deadlines">
                <DeadlineList posts={deadlines} now={now} />
              </aside>
            </div>
          </>
        )}
        {searching && (
          <aside className="panel search-deadlines" id="deadlines">
            <DeadlineList posts={deadlines} now={now} />
          </aside>
        )}
      </main>
      <Footer />
      {report && (
        <LinkReportDialog site={report} onClose={() => setReport(null)} />
      )}
    </>
  );
}
