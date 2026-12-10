"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  BellRing,
  CalendarClock,
  CalendarDays,
  ChevronRight,
  CircleAlert,
  ExternalLink,
  Eye,
  Flame,
  FolderKanban,
  Filter,
  GraduationCap,
  LayoutList,
  Menu,
  MessageSquare,
  Search,
  Sparkles,
  Settings2,
  Star,
  Tag,
  Trophy,
  University,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { sources as sourceCatalog } from "@/data/sources";
import { compareStudentSources, studentSourceLinks } from "@/lib/source-priority";
import { topicCatalog } from "@/lib/taxonomy";
import { monthlyEvents, selectFeaturedPosts, selectUpcomingDeadlines } from "@/lib/featured";
import {
  deadlineLabel,
  exactSiteMatches,
  formatDate,
  formatDeadline,
  matchFilters,
  searchPosts,
  searchSites,
} from "@/lib/frontend";
import { trackEvent } from "@/lib/analytics";
import type { Category, Post, PublicFeed, Site } from "@/types";
import { LinkReportDialog } from "./link-report-dialog";
import { usePreferences } from "./preferences";
import { usePublicFeed } from "./use-public-feed";
import { FeedbackForm } from "./feedback-form";
import { VisitTracker } from "./visit-tracker";
import { ColorThemeSwitch } from "./color-theme-switch";
import {
  FeaturedSourcesPanel,
  SourceDirectoryPanel,
  restrictedSourceHint,
  type RestrictedSourceStatus,
  type StudentSourceLinkItem,
} from "./source-directory";

type WorkspaceView = "featured" | "timeline" | "sections" | "ranking" | "sites" | "favorites" | "events" | "feedback";
type TimeRange = "7" | "30" | "90" | "all";
type ContentFilter = "all" | "notice" | "event";

const navigation = [
  { href: "/featured", view: "featured", label: "精选", icon: Sparkles },
  { href: "/timeline", view: "timeline", label: "全部动态", icon: LayoutList },
  { href: "/sections", view: "sections", label: "分板块", icon: FolderKanban },
  { href: "/ranking", view: "ranking", label: "热点榜", icon: Trophy },
  { href: "/sites", view: "sites", label: "校园网站", icon: University },
  { href: "/favorites", view: "favorites", label: "我的收藏", icon: Star },
] as const;

const sectionCategories: Category[] = [
  "教务学习",
  "校园办事",
  "科研竞赛",
  "生活服务",
  "就业实习",
];

const sectionLabels: Record<Category, string> = {
  教务学习: "教务学习",
  校园办事: "奖助办事",
  科研竞赛: "科研竞赛",
  生活服务: "校园生活",
  就业实习: "就业发展",
};

function parseSectionCategory(search: string): Category | undefined {
  const category = new URLSearchParams(search).get("category");
  return category && sectionCategories.includes(category as Category) ? (category as Category) : undefined;
}

function resolveWorkspaceRoute(pathname: string, search = ""): { view: WorkspaceView; category?: Category } | null {
  const normalized = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  if (normalized === "/" || normalized === "/featured") return { view: "featured" };
  if (normalized === "/feedback") return { view: "feedback" };
  if (normalized === "/events") return { view: "events" };
  const item = navigation.find((nav) => nav.href === normalized);
  if (!item) return null;
  return item.view === "sections"
    ? { view: "sections", category: parseSectionCategory(search) }
    : { view: item.view };
}

function isModifiedClick(event: React.MouseEvent) {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;
}

function scrollWorkspaceToTop() {
  if (typeof window === "undefined" || typeof window.scrollTo !== "function") return;
  try {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  } catch {
    window.scrollTo(0, 0);
  }
}

function shanghaiDateKey(value: string | number) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));
}

function dateHeading(key: string, now: number) {
  const today = shanghaiDateKey(now);
  const yesterday = shanghaiDateKey(now - 86400000);
  if (key === today) return "今天";
  if (key === yesterday) return "昨天";
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(new Date(`${key}T12:00:00+08:00`));
}

function audienceLabel(post: Post) {
  if (post.audience.includes("all")) return "全体同学";
  if (post.audience.includes("undergraduate") && post.audience.includes("graduate")) {
    return "本研通用";
  }
  return post.audience.includes("graduate") ? "研究生" : "本科生";
}

function recordPostClick(post: Post) {
  trackEvent("post_open", { post_id: post.id, source_id: post.sourceId });
  void fetch("/api/post-clicks", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ postId: post.id }),
    keepalive: true,
  }).catch(() => undefined);
}

function PostDeadline({ post, now }: { post: Post; now: number }) {
  if (post.deadlineStatus !== "confirmed" || !post.deadlineAt || !Number.isFinite(Date.parse(post.deadlineAt))) return null;
  return <span className="post-deadline" title={`截止时间：${formatDeadline(post)}`}><CalendarClock size={13} aria-hidden="true" />{deadlineLabel(post.deadlineAt, now)}</span>;
}

function PostItem({
  post,
  now,
  rank,
  featuredReason,
  isFavorite,
  onToggleFavorite,
}: {
  post: Post;
  now: number;
  rank?: number;
  featuredReason?: string;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
}) {
  return (
    <article className={`timeline-item${rank ? " ranking-item" : ""}`}>
      {rank ? <span className={`rank-number${rank <= 3 ? " top-rank" : ""}`}>{rank}</span> : <span className="timeline-dot" aria-hidden="true" />}
      <div className="timeline-copy">
        <div className="timeline-source-row">
          {featuredReason && <span className="featured-reason"><Sparkles size={12} aria-hidden="true" />{featuredReason}</span>}
          <span className="source-pill">{post.source}</span>
          <span>{audienceLabel(post)}</span>
          <span>{sectionLabels[post.category]}</span>
          {onToggleFavorite && (
            <button
              type="button"
              className={`timeline-star-button${isFavorite ? " favorited" : ""}`}
              aria-label={isFavorite ? `取消收藏：${post.title}` : `收藏通知：${post.title}`}
              aria-pressed={Boolean(isFavorite)}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onToggleFavorite();
              }}
              title={isFavorite ? "已收藏" : "收藏通知"}
            >
              <Star size={14} fill={isFavorite ? "currentColor" : "none"} />
            </button>
          )}
        </div>
        <a href={post.url} target="_blank" rel="noopener noreferrer" onClick={() => recordPostClick(post)}>
          <h3>{post.title}<ExternalLink size={14} aria-hidden="true" /><PostDeadline post={post} now={now} /></h3>
        </a>
        {post.summary && <p className="timeline-summary">{post.summary}</p>}
        {post.topics.length > 0 && <div className="post-topic-list">{post.topics.map((topic) => <span key={topic}>{topic}</span>)}</div>}
        <div className="timeline-meta">
          <time dateTime={post.publishedAt}>{post.publishedPrecision === "date" ? formatDate(post.publishedAt, false) : formatDate(post.publishedAt, true)}</time>
          {post.sourceViewCount != null && post.sourceViewCount > 0 && <span><Eye size={13} aria-hidden="true" />官网浏览 {post.sourceViewCount} 次</span>}
          {post.contentKind === "event" && post.eventStartAt && <strong><CalendarDays size={13} aria-hidden="true" />{formatDate(post.eventStartAt, true)}{post.eventEndAt ? ` 至 ${formatDate(post.eventEndAt, true)}` : ""}{post.eventLocation ? ` · ${post.eventLocation}` : ""}</strong>}
        </div>
      </div>
    </article>
  );
}

function Timeline({
  posts,
  now,
  favoritePostIds = [],
  onToggleFavorite,
  emptyTitle,
  emptyDetail,
  featuredReasons,
}: {
  posts: Post[];
  now: number;
  favoritePostIds?: string[];
  onToggleFavorite?: (id: string) => void;
  emptyTitle?: string;
  emptyDetail?: string;
  featuredReasons?: Record<string, string>;
}) {
  const groups = useMemo(() => {
    const map = new Map<string, Post[]>();
    [...posts].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).forEach((post) => {
      const key = shanghaiDateKey(post.publishedAt);
      map.set(key, [...(map.get(key) ?? []), post]);
    });
    return [...map.entries()];
  }, [posts]);
  if (!groups.length) return <EmptyState title={emptyTitle ?? "暂时没有符合条件的通知"} detail={emptyDetail ?? "你可以调整筛选或切换身份，也可以前往校园网站查看学校入口。"} />;
  return <div className="timeline-list">{groups.map(([key, items]) => (
    <section className="timeline-day" key={key}>
      <header className="timeline-day-heading"><span>{dateHeading(key, now)}</span><small>{items.length} 条</small></header>
      <div className="timeline-day-items">
        {items.map((post) => (
          <PostItem
            key={post.id}
            post={post}
            now={now}
            featuredReason={featuredReasons?.[post.id]}
            isFavorite={favoritePostIds.includes(post.id)}
            onToggleFavorite={onToggleFavorite ? () => onToggleFavorite(post.id) : undefined}
          />
        ))}
      </div>
    </section>
  ))}</div>;
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return <div className="workspace-empty"><CircleAlert size={27} /><strong>{title}</strong><p>{detail}</p></div>;
}

function UpcomingDeadlinePanel({ posts, now }: { posts: Post[]; now: number }) {
  const [expanded, setExpanded] = useState(false);
  return <section className="upcoming-deadlines" aria-label="即将截止的学生事项">
    <header><h2><span aria-hidden="true" />即将截止</h2><div><small>未来 14 天 · 按截止时间排序</small>{posts.length > 5 && <button onClick={() => setExpanded((value) => !value)}>{expanded ? "收起" : `查看全部 ${posts.length} 条`}<ChevronRight size={14} /></button>}</div></header>
    {posts.length ? <ol>{(expanded ? posts : posts.slice(0, 5)).map((post, index) => <li key={post.id}><a href={post.url} target="_blank" rel="noopener noreferrer" onClick={() => recordPostClick(post)}><span className="upcoming-index">{index + 1}</span><span className="upcoming-title"><strong>{post.title}</strong><small>{post.source}</small></span><span className={`upcoming-countdown${Date.parse(post.deadlineAt!) - now <= 3 * 86400000 ? " urgent" : ""}`}><b>{deadlineLabel(post.deadlineAt!, now)}</b><time dateTime={post.deadlineAt} title={formatDeadline(post)}>{formatDeadline(post, false)} 截止</time></span><ExternalLink className="upcoming-open" size={14} aria-hidden="true" /></a></li>)}</ol> : <p className="upcoming-empty">未来 14 天暂无已明确学生办理期限的通知。</p>}
  </section>;
}

function SiteCard({ site, favorite, onFavorite, onReport, onCapability }: { site: Site; favorite: boolean; onFavorite: () => void; onReport: () => void; onCapability: (value: string) => void }) {
  return <article className="directory-card">
    <div className="directory-card-head">
      <div><strong>{site.name}</strong><span>{site.category}</span></div>
      <button className={`icon-button${favorite ? " favorited" : ""}`} aria-label={favorite ? `取消收藏${site.name}` : `收藏${site.name}`} onClick={onFavorite}><Star size={18} fill={favorite ? "currentColor" : "none"} /></button>
    </div>
    <p>{site.description}</p>
    <div className="capability-list">{site.capabilities.map((capability) => <button key={capability} onClick={() => onCapability(capability)}>{capability}</button>)}</div>
    <div className="directory-card-actions">
      <a href={site.url} target="_blank" rel="noopener noreferrer" onClick={() => trackEvent("site_open", { site_id: site.id })}>打开官网<ExternalLink size={14} /></a>
      <button onClick={onReport}>链接失效？</button>
    </div>
  </article>;
}

function IdentityGate({ choose }: { choose: (audience: "undergraduate" | "graduate") => void }) {
  return <div className="onboarding-layer" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
    <div className="onboarding-panel">
      <span className="onboarding-eyebrow">欢迎来到万事屋</span>
      <h1 id="onboarding-title">先选择你的身份</h1>
      <p>我们只用它筛选更相关的公开通知，选择会保存在这台设备上，不读取任何登录数据。</p>
      <div className="identity-options">
        <button onClick={() => choose("undergraduate")}><span><GraduationCap size={25} /></span><strong>我是本科生</strong><small>教务、竞赛、奖助与校园生活</small><ChevronRight size={19} /></button>
        <button onClick={() => choose("graduate")}><span><UserRound size={25} /></span><strong>我是研究生</strong><small>培养、科研、资助与就业发展</small><ChevronRight size={19} /></button>
      </div>
      <small className="privacy-note">之后可随时在左侧或手机设置中切换</small>
    </div>
  </div>;
}

export function CampusWorkspace({ view, initialFeed, allSites, initialCategory }: { view: WorkspaceView; initialFeed: PublicFeed; allSites: Site[]; initialCategory?: Category }) {
  const { prefs: preferences, setPrefs: setPreferences, ready } = usePreferences();
  const feed = usePublicFeed(initialFeed);
  const now = Date.parse(feed.nowIso || initialFeed.nowIso);
  const routerPathname = usePathname();
  const [currentView, setCurrentView] = useState<WorkspaceView>(view);
  const [activeCategory, setActiveCategory] = useState<Category | undefined>(initialCategory);
  const [routeState, setRouteState] = useState({ view, initialCategory, pathname: routerPathname });
  if (
    routeState.view !== view ||
    routeState.initialCategory !== initialCategory ||
    routeState.pathname !== routerPathname
  ) {
    setRouteState({ view, initialCategory, pathname: routerPathname });
    if (routeState.view !== view || routeState.initialCategory !== initialCategory) {
      setCurrentView(view);
      setActiveCategory(initialCategory);
    } else if (routerPathname) {
      const sameLocation = typeof window !== "undefined" && window.location.pathname === routerPathname;
      const resolved = resolveWorkspaceRoute(routerPathname, sameLocation ? window.location.search : "");
      if (resolved) {
        setCurrentView(resolved.view);
        setActiveCategory(
          resolved.view === "sections" && !sameLocation && view === "sections"
            ? initialCategory
            : resolved.category,
        );
      }
    }
  }
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeSearchIndex, setActiveSearchIndex] = useState(-1);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rankingCategory, setRankingCategory] = useState<Category | "全部">(initialCategory ?? "全部");
  const [siteCategory, setSiteCategory] = useState<Category | "全部" | "收藏">(initialCategory ?? "全部");
  const [timelineCategory, updateTimelineCategory] = useState<Category | "全部">("全部");
  const [contentFilter, setContentFilter] = useState<ContentFilter>("all");
  const [timeRange, setTimeRange] = useState<TimeRange>("30");
  const [featuredTimeRange, setFeaturedTimeRange] = useState<TimeRange>("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [favoriteTab, setFavoriteTab] = useState<"posts" | "sites">("posts");
  const [topicFilter, setTopicFilter] = useState("");
  const setTimelineCategory = (category: Category | "全部") => {
    updateTimelineCategory(category);
    setTopicFilter("");
  };
  const [siteQuery, setSiteQuery] = useState("");
  const [siteCapability, setSiteCapability] = useState("");
  const [sourceDirectoryExpanded, setSourceDirectoryExpanded] = useState(false);
  const [reportSite, setReportSite] = useState<Site | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Campus selection is retired; old saved values must not hide content.
  const workspacePreferences = useMemo(() => ({ ...preferences, campus: "all" as const }), [preferences]);
  const filteredPosts = useMemo(() => feed.posts
    .filter((post) => post.status === "published" && matchFilters(post, workspacePreferences))
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)), [feed.posts, workspacePreferences]);
  const filteredSites = useMemo(() => allSites
    .filter((site) => siteCategory === "收藏" ? preferences.favoriteSiteIds.includes(site.id) : matchFilters(site, workspacePreferences, siteCategory))
    .filter((site) => !siteQuery.trim() || searchSites([site], siteQuery).length > 0)
    .filter((site) => !siteCapability || site.capabilities.includes(siteCapability)),
    [allSites, preferences, workspacePreferences, siteCategory, siteQuery, siteCapability]);
  const favoritePosts = useMemo(() => feed.posts.filter((post) => post.status === "published" && (preferences.favoritePostIds ?? []).includes(post.id)), [feed.posts, preferences.favoritePostIds]);
  const favoriteSites = useMemo(() => allSites.filter((site) => preferences.favoriteSiteIds.includes(site.id)), [allSites, preferences.favoriteSiteIds]);
  const scopedPosts = filteredPosts
    .filter((post) => timelineCategory === "全部" || post.category === timelineCategory)
    .filter((post) => contentFilter === "all" || post.contentKind === contentFilter)
    .filter((post) => sourceFilter === "all" || post.sourceId === sourceFilter)
    .filter((post) => !topicFilter || post.topics.includes(topicFilter));
  const timelinePosts = scopedPosts.filter((post) => timeRange === "all" || Date.parse(post.publishedAt) >= now - Number(timeRange) * 86400000);
  const featuredScopedPosts = scopedPosts.filter((post) => featuredTimeRange === "all" || Date.parse(post.publishedAt) >= now - Number(featuredTimeRange) * 86400000);
  const rankedPosts = filteredPosts.filter((post) => rankingCategory === "全部" || post.category === rankingCategory).filter((post) => Date.parse(post.publishedAt) >= now - 7 * 86400000 && post.sourceViewCount != null).sort((a, b) => (b.sourceViewCount ?? 0) - (a.sourceViewCount ?? 0) || Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).slice(0, 20);
  const allMonthlyEvents = monthlyEvents(filteredPosts, now);
  const upcomingEvents = allMonthlyEvents.slice(0, 4);
  const featuredPosts = selectFeaturedPosts(featuredScopedPosts, now);
  const upcomingDeadlines = selectUpcomingDeadlines(scopedPosts, now);
  const availableTopics = useMemo(() => topicCatalog.filter((topic) =>
    (timelineCategory === "全部" || topic.category === timelineCategory) &&
    filteredPosts.some((post) => post.topics.includes(topic.label))
  ).map((topic) => topic.label), [filteredPosts, timelineCategory]);
  const orderedStudentSourceLinks = useMemo(
    () => [...studentSourceLinks].sort((a, b) => compareStudentSources(a.id, b.id)),
    [],
  );
  const featuredStudentSources = useMemo(
    () => orderedStudentSourceLinks.slice(0, 5),
    [orderedStudentSourceLinks],
  );
  const restrictedSourceStatuses = useMemo(() => {
    const map = new Map<string, RestrictedSourceStatus>();
    for (const source of sourceCatalog) {
      if (source.accessStatus === "pending" || source.accessStatus === "restricted") {
        map.set(source.id, source.accessStatus);
      }
    }
    return map;
  }, []);
  const availableSources = useMemo(() => {
    const map = new Map<string, string>();
    for (const source of orderedStudentSourceLinks) {
      map.set(source.id, source.name);
    }
    for (const source of sourceCatalog) {
      if (!map.has(source.id)) map.set(source.id, source.name);
    }
    for (const post of filteredPosts) {
      if (!map.has(post.sourceId)) map.set(post.sourceId, post.source);
    }
    return [...map.entries()].sort(
      ([idA, nameA], [idB, nameB]) =>
        compareStudentSources(idA, idB) || nameA.localeCompare(nameB, "zh-CN"),
    );
  }, [orderedStudentSourceLinks, filteredPosts]);
  const focusedSectionPosts = !activeCategory ? [] : filteredPosts.filter((post) => post.category === activeCategory).filter((post) => contentFilter === "all" || post.contentKind === contentFilter).filter((post) => sourceFilter === "all" || post.sourceId === sourceFilter).filter((post) => timeRange === "all" || Date.parse(post.publishedAt) >= now - Number(timeRange) * 86400000);
  const siteResults = query.trim() ? searchSites(allSites, query).slice(0, 6) : [];
  const postResults = query.trim() ? searchPosts(feed.posts, query).slice(0, 8) : [];
  const restrictedSources = useMemo(() => {
    const linkMap = new Map<string, StudentSourceLinkItem>(
      orderedStudentSourceLinks.map((item) => [item.id, item]),
    );
    return sourceCatalog
      .filter((source) => source.accessStatus === "restricted" || source.accessStatus === "pending")
      .map((source) => {
        const link = linkMap.get(source.id);
        return {
          id: source.id,
          name: link?.name ?? source.name,
          url: link?.url ?? source.listUrl,
          accessStatus: source.accessStatus as RestrictedSourceStatus,
        };
      })
      .sort((a, b) => compareStudentSources(a.id, b.id));
  }, [orderedStudentSourceLinks]);
  const isDefaultSitesView = siteCategory === "全部" && !siteQuery.trim() && !siteCapability;

  const totalSearchResults = siteResults.length + postResults.length;

  useEffect(() => {
    function handlePopState() {
      const resolved = resolveWorkspaceRoute(window.location.pathname, window.location.search);
      if (!resolved) return;
      setCurrentView(resolved.view);
      setActiveCategory(resolved.category);
      setSettingsOpen(false);
      setSearchOpen(false);
      setActiveSearchIndex(-1);
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    const titles: Record<WorkspaceView, string> = { featured: "精选", timeline: "全部动态", sections: activeCategory ? sectionLabels[activeCategory] : "分板块", ranking: "热点榜", sites: "校园网站", favorites: "我的收藏", events: "校园活动", feedback: "反馈" };
    document.title = `${titles[currentView]}｜万事屋`;
  }, [currentView, activeCategory]);

  function navigateWorkspace(nextView: WorkspaceView, href: string, nextCategory?: Category) {
    setCurrentView(nextView);
    setActiveCategory(nextView === "sections" ? nextCategory : undefined);
    if (nextView === "sites") setSourceDirectoryExpanded(false);
    setSettingsOpen(false);
    setSearchOpen(false);
    setActiveSearchIndex(-1);
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (currentUrl !== href) {
      window.history.pushState({}, "", href);
    }
    scrollWorkspaceToTop();
  }

  function handleWorkspaceLink(
    event: React.MouseEvent<HTMLAnchorElement>,
    nextView: WorkspaceView,
    href: string,
    nextCategory?: Category,
  ) {
    if (isModifiedClick(event)) return;
    event.preventDefault();
    navigateWorkspace(nextView, href, nextCategory);
  }

  function handleOpenSourceDirectory(event: React.MouseEvent<HTMLAnchorElement>) {
    if (isModifiedClick(event)) return;
    event.preventDefault();
    setSiteCategory("全部");
    setSiteQuery("");
    setSiteCapability("");
    navigateWorkspace("sites", "/sites");
    setSourceDirectoryExpanded(true);
  }

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target as Node)) {
        setSearchOpen(false);
        setActiveSearchIndex(-1);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function chooseAudience(audience: "undergraduate" | "graduate") {
    setPreferences((current) => ({ ...current, audience, onboardingComplete: true }));
  }
  function toggleFavorite(id: string) {
    setPreferences((current) => ({ ...current, favoriteSiteIds: current.favoriteSiteIds.includes(id) ? current.favoriteSiteIds.filter((value) => value !== id) : [...current.favoriteSiteIds, id] }));
  }
  function handleNavClickFromFavorites() {
    navigateWorkspace("sites", "/sites");
  }
  function toggleFavoritePost(id: string) {
    setPreferences((current) => {
      const currentFavs = current.favoritePostIds ?? [];
      return {
        ...current,
        favoritePostIds: currentFavs.includes(id) ? currentFavs.filter((v) => v !== id) : [...currentFavs, id],
      };
    });
  }
  function handleSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (!totalSearchResults) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveSearchIndex((prev) => (prev + 1 < totalSearchResults ? prev + 1 : 0));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveSearchIndex((prev) => (prev - 1 >= 0 ? prev - 1 : totalSearchResults - 1));
    } else if (event.key === "Escape") {
      event.preventDefault();
      setSearchOpen(false);
      setActiveSearchIndex(-1);
    } else if (event.key === "Enter" && activeSearchIndex >= 0 && activeSearchIndex < totalSearchResults) {
      event.preventDefault();
      if (activeSearchIndex < siteResults.length) {
        const targetSite = siteResults[activeSearchIndex];
        trackEvent("search_keyboard_open_site", { site_id: targetSite.id });
        const opened = window.open(targetSite.url, "_blank", "noopener,noreferrer");
        if (opened) opened.opener = null;
      } else {
        const targetPost = postResults[activeSearchIndex - siteResults.length];
        recordPostClick(targetPost);
        const opened = window.open(targetPost.url, "_blank", "noopener,noreferrer");
        if (opened) opened.opener = null;
      }
      setSearchOpen(false);
      setActiveSearchIndex(-1);
    }
  }

  function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    const exact = exactSiteMatches(allSites, query);
    if (exact.length === 1) {
      trackEvent("search_exact_open", { site_id: exact[0].id });
      const opened = window.open(exact[0].url, "_blank", "noopener,noreferrer");
      if (opened) opened.opener = null;
      setSearchOpen(false);
      return;
    }
    setSearchOpen(Boolean(query.trim()));
  }

  return <div className="campus-app">
    <VisitTracker view={currentView} />
    <aside className="workspace-sidebar">
      <Link className="workspace-brand" href="/" onClick={(e) => handleWorkspaceLink(e, "featured", "/")}><Image src="/wanshiwu-mark.svg" alt="" width={38} height={38} priority /><div><strong>万事屋</strong><small>个人信息小站</small></div></Link>
      <div className="sidebar-identity">
        <span>我的身份</span>
        <div><button className={preferences.audience === "undergraduate" ? "selected" : ""} onClick={() => chooseAudience("undergraduate")}>本科生</button><button className={preferences.audience === "graduate" ? "selected" : ""} onClick={() => chooseAudience("graduate")}>研究生</button></div>
      </div>
      <nav className="workspace-navigation" aria-label="主要导航">{navigation.map((item) => { const Icon = item.icon; return <Link key={item.view} href={item.href} aria-current={currentView === item.view ? "page" : undefined} onClick={(e) => handleWorkspaceLink(e, item.view, item.href)}><Icon size={19} /><span>{item.label}</span></Link>; })}</nav>
      <div className="sidebar-feedback"><Link href="/feedback" aria-current={currentView === "feedback" ? "page" : undefined} onClick={(e) => handleWorkspaceLink(e, "feedback", "/feedback")}><MessageSquare size={19} /><span>反馈与建议</span></Link></div>
      <div className="restricted-sources"><span>官网直达</span>{restrictedSources.map((source) => <a key={source.id} href={source.url} target="_blank" rel="noopener noreferrer"><span><strong>{source.name}</strong><small>{restrictedSourceHint(source.accessStatus)}</small></span><ExternalLink size={14} aria-hidden="true" /></a>)}</div>
      <p className="sidebar-disclaimer">仅聚合公开信息，不读取登录后的个人数据</p>
    </aside>

    <header className="mobile-workspace-header">
      <Link className="workspace-brand" href="/" onClick={(e) => handleWorkspaceLink(e, "featured", "/")}><Image src="/wanshiwu-mark.svg" alt="" width={38} height={38} priority /><div><strong>万事屋</strong><small>个人信息小站</small></div></Link>
      <div className="mobile-header-actions"><ColorThemeSwitch compact /><Link className="icon-button" href="/feedback" aria-label="反馈与建议" onClick={(e) => handleWorkspaceLink(e, "feedback", "/feedback")}><MessageSquare size={20} /></Link><button className="icon-button" aria-label="打开身份设置" onClick={() => setSettingsOpen(true)}><Menu size={22} /></button></div>
    </header>

    <div className="workspace-content">
      <header className="global-toolbar">
        <div className="global-search-container" ref={searchContainerRef}>
          <form className="global-search" onSubmit={submitSearch}>
            <Search size={19} />
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setSearchOpen(Boolean(event.target.value.trim()));
                setActiveSearchIndex(-1);
              }}
              onKeyDown={handleSearchKeyDown}
              onFocus={() => query.trim() && setSearchOpen(true)}
              placeholder="搜索校园网站或动态，精确网站名可直达"
              aria-label="全局搜索"
            />
            {query && <button type="button" aria-label="清空搜索" onClick={() => { setQuery(""); setSearchOpen(false); setActiveSearchIndex(-1); searchRef.current?.focus(); }}><X size={17} /></button>}
            <kbd>Enter 直达</kbd>
          </form>
          {searchOpen && Boolean(query.trim()) && <div className="search-popover">
            <section><h2>校园网站 <span>{siteResults.length}</span></h2>{siteResults.length ? siteResults.map((site, index) => <a key={site.id} href={site.url} target="_blank" rel="noopener noreferrer" className={activeSearchIndex === index ? "active-result" : undefined}><University size={17} /><span><strong>{site.name}</strong><small>{site.description}</small></span><ExternalLink size={14} /></a>) : <p>没有找到匹配的网站</p>}</section>
            <section><h2>校园通知 <span>{postResults.length}</span></h2>{postResults.length ? postResults.map((post, index) => <a key={post.id} href={post.url} target="_blank" rel="noopener noreferrer" className={activeSearchIndex === siteResults.length + index ? "active-result" : undefined} onClick={() => recordPostClick(post)}><BellRing size={17} /><span><strong>{post.title}</strong><small>{post.source} · {formatDate(post.publishedAt)}</small></span><ExternalLink size={14} /></a>) : <p>没有找到匹配的通知</p>}</section>
          </div>}
        </div>
        <div className="toolbar-status"><span className={feed.source === "unavailable" || feed.source === "cache" ? "offline" : ""} />{feed.source === "unavailable" ? "数据连接暂不可用" : feed.source === "cache" ? (feed.lastUpdatedAt ? `缓存截至 ${formatDate(feed.lastUpdatedAt, true)}` : "暂无缓存通知") : feed.lastUpdatedAt ? `更新于 ${formatDate(feed.lastUpdatedAt, true)}` : "暂无已发布通知"}</div>
        <ColorThemeSwitch />
      </header>

      <main className="workspace-main">
        {currentView === "feedback" && <FeedbackForm onReturnFeatured={(e) => handleWorkspaceLink(e, "featured", "/featured")} />}
        {(currentView === "timeline" || currentView === "featured") && <>
          <div className="view-heading"><div><span className="heading-kicker">{currentView === "featured" ? "FEATURED" : "ALL UPDATES"}</span><h1>{currentView === "featured" ? "精选" : "全部动态"}</h1></div><span>{currentView === "featured" ? featuredPosts.length : timelinePosts.length} 条{currentView === "featured" ? "精选动态" : "筛选结果"}</span></div>
          <div className="workspace-filter-bar" aria-label="通知筛选"><Filter size={16} /><select aria-label="类别" value={timelineCategory} onChange={(event) => setTimelineCategory(event.target.value as Category | "全部")}><option>全部</option>{sectionCategories.map((category) => <option key={category} value={category}>{sectionLabels[category]}</option>)}</select><select aria-label="内容类型" value={contentFilter} onChange={(event) => setContentFilter(event.target.value as ContentFilter)}><option value="all">通知与活动</option><option value="notice">只看通知</option><option value="event">只看活动</option></select><select aria-label="来源" value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value)}><option value="all">全部来源</option>{availableSources.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select><select aria-label="发布时间" value={currentView === "featured" ? featuredTimeRange : timeRange} onChange={(event) => { const nextRange = event.target.value as TimeRange; if (currentView === "featured") { setFeaturedTimeRange(nextRange); } else { setTimeRange(nextRange); } }}><option value="7">近 7 天</option><option value="30">近 30 天</option><option value="90">近 90 天</option><option value="all">全部时间</option></select></div>
          {availableTopics.length > 0 && <div className="topic-filter-row"><Tag size={15} /><button className={!topicFilter ? "selected" : ""} onClick={() => setTopicFilter("")}>全部主题</button>{availableTopics.map((topic) => <button className={topicFilter === topic ? "selected" : ""} key={topic} onClick={() => setTopicFilter(topic)}>{topic}</button>)}</div>}
          {currentView === "featured" && <UpcomingDeadlinePanel posts={upcomingDeadlines} now={now} />}
          {currentView === "featured" && (
            <FeaturedSourcesPanel
              sources={featuredStudentSources}
              totalCount={orderedStudentSourceLinks.length}
              restrictedStatuses={restrictedSourceStatuses}
              onOpenDirectory={handleOpenSourceDirectory}
            />
          )}
          <div className="timeline-layout"><section className="timeline-panel">{currentView === "featured" ? <Timeline posts={featuredPosts.map(({ post }) => post)} featuredReasons={Object.fromEntries(featuredPosts.map(({ post, reason }) => [post.id, reason]))} now={now} favoritePostIds={preferences.favoritePostIds ?? []} onToggleFavorite={toggleFavoritePost} emptyTitle="暂无符合条件的精选动态" emptyDetail="可调整筛选，或前往全部动态查看校园通知与活动。" /> : <Timeline posts={timelinePosts} now={now} favoritePostIds={preferences.favoritePostIds ?? []} onToggleFavorite={toggleFavoritePost} />}</section><aside className="workspace-rail">
            <section><header><h2><CalendarDays size={17} />本月活动</h2><Link href="/events" onClick={(e) => handleWorkspaceLink(e, "events", "/events")}>查看全部</Link></header>{upcomingEvents.length ? upcomingEvents.map((post) => <a className="rail-deadline" key={post.id} href={post.url} target="_blank" rel="noopener noreferrer" onClick={() => recordPostClick(post)}><strong>{formatDate(post.eventStartAt!, true)}{post.eventEndAt && Date.parse(post.eventStartAt!) < now && Date.parse(post.eventEndAt) >= now ? " · 进行中" : ""}</strong><span>{post.title}</span><small>{post.eventLocation || post.eventOrganizer || post.source}</small></a>) : <p className="rail-empty">本月暂无可展示的活动</p>}</section>
            <section><header><h2><Flame size={17} />热点榜</h2><Link href="/ranking" onClick={(e) => handleWorkspaceLink(e, "ranking", "/ranking")}>Top 20</Link></header>{rankedPosts.slice(0, 5).length ? rankedPosts.slice(0, 5).map((post, index) => <a className="rail-rank" key={post.id} href={post.url} target="_blank" rel="noopener noreferrer" onClick={() => recordPostClick(post)}><b>{index + 1}</b><span>{post.title}<small>官网浏览 {post.sourceViewCount} 次</small></span></a>) : <p className="rail-empty">近 7 天暂无公开浏览量</p>}</section>
          </aside></div>
        </>}

        {currentView === "sections" && <>
          <div className="view-heading"><div><span className="heading-kicker">SECTIONS</span><h1>{activeCategory ? sectionLabels[activeCategory] : "分板块浏览"}</h1></div>{activeCategory && <Link className="back-to-board" href="/sections" onClick={(e) => handleWorkspaceLink(e, "sections", "/sections")}>返回全部板块</Link>}</div>
          {activeCategory ? <><div className="workspace-filter-bar"><Filter size={16} /><select aria-label="内容类型" value={contentFilter} onChange={(event) => setContentFilter(event.target.value as ContentFilter)}><option value="all">通知与活动</option><option value="notice">只看通知</option><option value="event">只看活动</option></select><select aria-label="来源" value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value)}><option value="all">全部来源</option>{availableSources.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select><select aria-label="发布时间" value={timeRange} onChange={(event) => setTimeRange(event.target.value as TimeRange)}><option value="7">近 7 天</option><option value="30">近 30 天</option><option value="90">近 90 天</option><option value="all">全部时间</option></select></div><section className="ranking-panel"><Timeline posts={focusedSectionPosts} now={now} favoritePostIds={preferences.favoritePostIds ?? []} onToggleFavorite={toggleFavoritePost} /></section></> : <div className="section-board">{sectionCategories.map((category) => { const allItems = filteredPosts.filter((post) => post.category === category); const items = allItems.slice(0, 6); const updatedAt = items[0]?.publishedAt; return <section key={category} className="section-column"><header><div><span>{sectionLabels[category]}</span><small>{allItems.length} 条{updatedAt ? ` · 更新 ${formatDate(updatedAt)}` : ""}</small></div><Link href={`/sections?category=${encodeURIComponent(category)}`} onClick={(e) => handleWorkspaceLink(e, "sections", `/sections?category=${encodeURIComponent(category)}`, category)}>查看更多<ChevronRight size={14} /></Link></header>{items.length ? items.map((post) => <a key={post.id} href={post.url} target="_blank" rel="noopener noreferrer" onClick={() => recordPostClick(post)}><strong>{post.title}</strong><PostDeadline post={post} now={now} /><span>{post.source}<time>{formatDate(post.publishedAt)}</time></span></a>) : <p className="section-empty">暂无近期更新</p>}</section>; })}</div>}
        </>}

        {currentView === "ranking" && <>
          <div className="view-heading"><div><span className="heading-kicker">HOT TOPICS</span><h1>热点榜</h1></div><span>{preferences.audience === "graduate" ? "研究生" : "本科生"}模式</span></div>
          <div className="ranking-filter" aria-label="排行分类筛选">{(["全部", ...sectionCategories] as const).map((category) => <button key={category} className={rankingCategory === category ? "selected" : ""} onClick={() => setRankingCategory(category)}>{category === "全部" ? "全部" : sectionLabels[category]}</button>)}</div>
          <section className="ranking-panel">{!feed.rankingAvailable || !rankedPosts.length ? <EmptyState title="暂无可排行的官网浏览量" detail="只有官网公开浏览次数的近期通知才会进入排行；缺失计数不会按 0 补位。" /> : rankedPosts.map((post, index) => <PostItem key={post.id} post={post} now={now} rank={index + 1} isFavorite={(preferences.favoritePostIds ?? []).includes(post.id)} onToggleFavorite={() => toggleFavoritePost(post.id)} />)}</section>
        </>}

        {currentView === "sites" && <>
          <div className="view-heading"><div><span className="heading-kicker">CAMPUS SITES</span><h1>校园网站导航</h1></div><span>{filteredSites.length} 个入口</span></div>
          <div className="site-search-row"><Search size={17} /><input aria-label="搜索校园网站" placeholder="按网站名称或用途搜索" value={siteQuery} onChange={(event) => setSiteQuery(event.target.value)} />{siteCapability && <button onClick={() => setSiteCapability("")}>用途：{siteCapability}<X size={14} /></button>}</div>
          <div className="site-filter-row">
            <button key="全部" className={siteCategory === "全部" ? "selected" : ""} onClick={() => setSiteCategory("全部")}>全部</button>
            <button key="收藏" className={siteCategory === "收藏" ? "selected" : ""} onClick={() => setSiteCategory("收藏")}>
              <Star size={13} fill={siteCategory === "收藏" ? "currentColor" : "none"} />
              我的收藏{preferences.favoriteSiteIds.length > 0 ? ` (${preferences.favoriteSiteIds.length})` : ""}
            </button>
            {sectionCategories.map((category) => (
              <button key={category} className={siteCategory === category ? "selected" : ""} onClick={() => setSiteCategory(category)}>{sectionLabels[category]}</button>
            ))}
          </div>
          {isDefaultSitesView && (
            <SourceDirectoryPanel
              sources={orderedStudentSourceLinks}
              restrictedStatuses={restrictedSourceStatuses}
              expanded={sourceDirectoryExpanded}
              onToggleExpanded={() => setSourceDirectoryExpanded((value) => !value)}
            />
          )}
          {filteredSites.length ? <div className="site-directory-grid">{[...filteredSites].sort((a, b) => Number(preferences.favoriteSiteIds.includes(b.id)) - Number(preferences.favoriteSiteIds.includes(a.id)) || Number(b.isHot) - Number(a.isHot)).map((site) => <SiteCard key={site.id} site={site} favorite={preferences.favoriteSiteIds.includes(site.id)} onFavorite={() => toggleFavorite(site.id)} onReport={() => setReportSite(site)} onCapability={(value) => setSiteCapability(value)} />)}</div> : <EmptyState title={siteCategory === "收藏" ? "还没有收藏的校园网站" : "没有匹配的校园网站"} detail={siteCategory === "收藏" ? "在常用网站卡片右上角点击星标，即可把常用入口集中到这里。" : "请更换名称、用途或类别筛选。"} />}
        </>}
        {currentView === "events" && <>
          <div className="view-heading"><div><span className="heading-kicker">CAMPUS EVENTS</span><h1>校园活动</h1></div><span>{allMonthlyEvents.length} 场活动</span></div>
          <section className="ranking-panel">{allMonthlyEvents.length ? allMonthlyEvents.map((post) => <PostItem key={post.id} post={post} now={now} isFavorite={(preferences.favoritePostIds ?? []).includes(post.id)} onToggleFavorite={() => toggleFavoritePost(post.id)} />) : <EmptyState title="本月暂无可展示的活动" detail="活动更新后会自动出现在这里，也可前往全部动态查看官网预告。" />}</section>
        </>}
        {currentView === "favorites" && <>
          <div className="view-heading"><div><span className="heading-kicker">FAVORITES</span><h1>我的收藏</h1></div><span>{favoritePosts.length + favoriteSites.length} 项收藏</span></div>
          <div className="favorites-tabs" role="tablist" aria-label="收藏类型">
            <button id="favorite-posts-tab" role="tab" aria-selected={favoriteTab === "posts"} aria-controls="favorite-posts-panel" tabIndex={favoriteTab === "posts" ? 0 : -1} onClick={() => setFavoriteTab("posts")} onKeyDown={(event) => { if (["ArrowLeft", "ArrowRight", "End"].includes(event.key)) { event.preventDefault(); setFavoriteTab("sites"); document.getElementById("favorite-sites-tab")?.focus(); } }}>通知 <span>{favoritePosts.length}</span></button>
            <button id="favorite-sites-tab" role="tab" aria-selected={favoriteTab === "sites"} aria-controls="favorite-sites-panel" tabIndex={favoriteTab === "sites" ? 0 : -1} onClick={() => setFavoriteTab("sites")} onKeyDown={(event) => { if (["ArrowLeft", "ArrowRight", "Home"].includes(event.key)) { event.preventDefault(); setFavoriteTab("posts"); document.getElementById("favorite-posts-tab")?.focus(); } }}>校园网站 <span>{favoriteSites.length}</span></button>
          </div>
          {favoriteTab === "posts" ? <section className="ranking-panel" id="favorite-posts-panel" role="tabpanel" aria-labelledby="favorite-posts-tab"><Timeline posts={favoritePosts} now={now} favoritePostIds={preferences.favoritePostIds ?? []} onToggleFavorite={toggleFavoritePost} emptyTitle="暂无收藏的通知" emptyDetail="点击通知右上角的星标，就能在这里找到它。" /></section> : <section id="favorite-sites-panel" role="tabpanel" aria-labelledby="favorite-sites-tab">{favoriteSites.length ? <div className="site-directory-grid">{favoriteSites.map((site) => <SiteCard key={site.id} site={site} favorite onFavorite={() => toggleFavorite(site.id)} onReport={() => setReportSite(site)} onCapability={(value) => { setSiteCapability(value); setSiteQuery(""); setSiteCategory("全部"); handleNavClickFromFavorites(); }} />)}</div> : <EmptyState title="暂无收藏的校园网站" detail="点击校园网站卡片右上角的星标，就能把常用入口保存在这里。" />}</section>}
        </>}
      </main>
      <footer className="workspace-footer"><span>万事屋 · 个人信息小站</span><span>请以原网站内容为准 · 不存储搜索内容与原始 IP</span></footer>
    </div>

    <nav className="mobile-bottom-nav" aria-label="手机端模式导航">{navigation.map((item) => { const Icon = item.icon; return <Link key={item.view} href={item.href} aria-current={currentView === item.view ? "page" : undefined} onClick={(e) => handleWorkspaceLink(e, item.view, item.href)}><Icon size={20} /><span>{item.label}</span></Link>; })}</nav>

    {settingsOpen && <div className="mobile-settings-layer" role="dialog" aria-modal="true" aria-labelledby="settings-title"><button className="settings-backdrop" aria-label="关闭设置" onClick={() => setSettingsOpen(false)} /><section className="mobile-settings"><header><h2 id="settings-title">身份设置</h2><button className="icon-button" aria-label="关闭设置" onClick={() => setSettingsOpen(false)}><X size={20} /></button></header><label>身份<select value={preferences.audience} onChange={(event) => chooseAudience(event.target.value as "undergraduate" | "graduate")}><option value="undergraduate">本科生</option><option value="graduate">研究生</option></select></label>{restrictedSources.length > 0 && <div className="restricted-sources"><span>官网直达</span>{restrictedSources.map((source) => <a key={source.id} href={source.url} target="_blank" rel="noopener noreferrer"><span><strong>{source.name}</strong><small>{restrictedSourceHint(source.accessStatus)}</small></span><ExternalLink size={14} aria-hidden="true" /></a>)}</div>}<div className="privacy-box"><Settings2 size={18} /><p>偏好仅保存在当前设备。本站只聚合无需登录即可查看的公开信息。</p></div></section></div>}
    {ready && !preferences.onboardingComplete && <IdentityGate choose={chooseAudience} />}
    {reportSite && <LinkReportDialog site={reportSite} onClose={() => setReportSite(null)} />}
  </div>;
}
