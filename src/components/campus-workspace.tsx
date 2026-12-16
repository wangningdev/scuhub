"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  Bell,
  BellRing,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  CircleAlert,
  ExternalLink,
  Eye,
  Filter,
  FolderKanban,
  GraduationCap,
  Home,
  LayoutList,
  Menu,
  MessageSquare,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trophy,
  University,
  User,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { currentSourceStatuses, sources as sourceCatalog } from "@/data/sources";
import { compareStudentSources, studentSourceLinks } from "@/lib/source-priority";
import { topicCatalog } from "@/lib/taxonomy";
import { monthlyEvents, selectFeaturedPosts } from "@/lib/featured";
import {
  exactSiteMatches,
  limitLocalHistory,
  formatDate,
  matchFilters,
  searchPosts,
  searchSites,
} from "@/lib/frontend";
import {
  analyzeDeadline,
  dedupePostsById,
  evaluateSourceHealth,
  eventIntersectsShanghaiDate,
  filterPostsUnified,
  formatAudienceLabel,
  formatEventSchedule,
  formatPublishedDisplay,
  formatRelativeTimeSafe,
  formatShanghaiDateHeading,
  getDeadlineUrgency,
  selectConfirmedDeadlines,
  shanghaiDateKey,
} from "@/lib/schedule";
import { trackEvent } from "@/lib/analytics";
import type { Audience, Category, Post, PublicFeed, Site } from "@/types";
import { LinkReportDialog } from "./link-report-dialog";
import { useDialogFocus } from "./use-dialog-focus";
import { useNow, usePreferences } from "./preferences";
import { usePublicFeed } from "./use-public-feed";
import { FeedbackForm } from "./feedback-form";
import { VisitTracker } from "./visit-tracker";
import { ColorThemeSwitch } from "./color-theme-switch";
import { MiniCalendar } from "./mini-calendar";
import { PostDetailDrawer } from "./post-detail-drawer";
import { CalendarView, MeView, type CalendarTab } from "./v2-views";
import {
  SourceDirectoryPanel,
  type RestrictedSourceStatus,
} from "./source-directory";

export type WorkspaceView =
  | "featured"
  | "timeline"
  | "sections"
  | "ranking"
  | "calendar"
  | "sites"
  | "favorites"
  | "events"
  | "me"
  | "feedback";

type TimeRange = "7" | "30" | "90" | "all";
type ContentFilter = "all" | "notice" | "event";

const desktopNavigation = [
  { href: "/featured", view: "featured", label: "精选首页", icon: Sparkles },
  { href: "/timeline", view: "timeline", label: "全部动态", icon: LayoutList },
  { href: "/sections", view: "sections", label: "分板块", icon: FolderKanban },
  { href: "/ranking", view: "ranking", label: "热点榜", icon: Trophy },
  { href: "/calendar", view: "calendar", label: "日历", icon: CalendarDays },
  { href: "/sites", view: "sites", label: "校园网站", icon: University },
  { href: "/favorites", view: "favorites", label: "我的收藏", icon: Star },
  { href: "/me", view: "me", label: "我的", icon: User },
] as const;

// Strictly 4 items per owner decision
const mobileBottomNavigation = [
  { href: "/featured", view: "featured", label: "首页", icon: Home },
  { href: "/calendar", view: "calendar", label: "日历", icon: CalendarDays },
  { href: "/sites", view: "sites", label: "校园", icon: University },
  { href: "/me", view: "me", label: "我的", icon: User },
] as const;

const sectionCategories: Category[] = [
  "教务学习",
  "校园办事",
  "科研竞赛",
  "生活服务",
  "就业实习",
];

const sectionOverviewCategories: Category[] = [
  "教务学习",
  "校园办事",
  "科研竞赛",
  "生活服务",
];

const sectionLabels: Record<Category, string> = {
  教务学习: "教务学习",
  校园办事: "奖助办事",
  科研竞赛: "科研竞赛",
  生活服务: "校园生活",
  就业实习: "就业发展",
};

const sectionCategoryAliases: Record<string, Category> = Object.fromEntries(
  Object.entries(sectionLabels).map(([category, label]) => [label, category as Category]),
);

function isTopicCompatibleWithCategory(topic: string, category?: Category): boolean {
  if (!topic || !category) return true;
  return topicCatalog.some((entry) => entry.label === topic && entry.category === category);
}

const shortSourceNames = new Map<string, string>(
  studentSourceLinks.map((item) => [item.id, item.name]),
);

function getShortSourceName(post: Pick<Post, "sourceId" | "source">): string {
  return shortSourceNames.get(post.sourceId) ?? post.source.replace(/^四川大学/, "");
}

function parseSectionCategory(search: string): Category | undefined {
  const category = new URLSearchParams(search).get("category");
  if (!category) return undefined;
  if (sectionCategories.includes(category as Category)) {
    return category as Category;
  }
  return sectionCategoryAliases[category];
}

function parseCalendarTab(search: string): CalendarTab {
  const tab = new URLSearchParams(search).get("tab");
  if (tab === "events" || tab === "reminders" || tab === "deadlines") return tab;
  return "deadlines";
}

function resolveWorkspaceRoute(
  pathname: string,
  search = "",
): { view: WorkspaceView; category?: Category; calendarTab?: CalendarTab } | null {
  const normalized =
    pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  if (normalized === "/" || normalized === "/featured") return { view: "featured" };
  if (normalized === "/timeline") return { view: "timeline" };
  if (normalized === "/sections") {
    return { view: "sections", category: parseSectionCategory(search) };
  }
  if (normalized === "/ranking" || normalized === "/trending") return { view: "ranking" };
  if (normalized === "/calendar") {
    return { view: "calendar", calendarTab: parseCalendarTab(search) };
  }
  if (normalized === "/events") return { view: "events" };
  if (normalized === "/sites") return { view: "sites" };
  if (normalized === "/favorites" || normalized === "/saved") return { view: "favorites" };
  if (normalized === "/me") return { view: "me" };
  if (normalized === "/feedback") return { view: "feedback" };
  return null;
}

function isModifiedClick(event: React.MouseEvent) {
  return (
    event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0
  );
}

function scrollWorkspaceToTop() {
  if (typeof window === "undefined" || typeof window.scrollTo !== "function") return;
  try {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  } catch {
    window.scrollTo(0, 0);
  }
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

function PostRowItem({
  post,
  nowMs,
  rank,
  isFavorite,
  isRead,
  isReminded,
  onToggleFavorite,
  onToggleRead,
  onToggleReminder,
  onOpenDetail,
  onOpenExternal,
  compactTime = false,
}: {
  post: Post;
  nowMs: number;
  rank?: number;
  isFavorite: boolean;
  isRead: boolean;
  isReminded: boolean;
  onToggleFavorite: () => void;
  onToggleRead: () => void;
  onToggleReminder: () => void;
  onOpenDetail: () => void;
  onOpenExternal: () => void;
  compactTime?: boolean;
}) {
  const urgency = getDeadlineUrgency(post, nowMs);
  const showActiveDeadline = Boolean(urgency && urgency.tier !== "expired");
  const isEvent = post.contentKind === "event" && Boolean(post.eventStartAt);
  const primaryTopic = post.topics[0];

  return (
    <article className={`v2-feed-item${isRead ? " is-read" : ""}${rank ? " has-rank" : ""}`}>
      {rank != null && (
        <span className={`v2-rank-num${rank <= 3 ? " top" : ""}`} aria-label={`第 ${rank} 名`}>
          {rank}
        </span>
      )}
      <div className="v2-feed-item-body">
        <div className="v2-feed-top-row">
          <div className="v2-feed-top-left">
            {!isRead && <span className="v2-unread-dot" aria-label="未读" title="未读" />}
            {primaryTopic && <span className="v2-topic-pill">{primaryTopic}</span>}
            <span className="v2-source-name desktop-source">{post.source}</span>
            <span className="v2-source-name mobile-source">{getShortSourceName(post)}</span>
            <span className="v2-audience-tag">{formatAudienceLabel(post.audience)}</span>
          </div>
          <time className="v2-feed-time" dateTime={post.publishedAt}>
            {formatPublishedDisplay(post, { compact: compactTime })}
          </time>
        </div>

        <a
          className="v2-feed-title-link"
          href={post.url}
          target="_blank"
          rel="noopener noreferrer"
          title={post.title}
          onClick={onOpenExternal}
        >
          <h3>{post.title}</h3>
        </a>

        <div className="v2-feed-item-actions">
          <button
            type="button"
            className="v2-row-action-btn detail-btn"
            aria-label={`阅读详情：${post.title}`}
            title="阅读摘要与详情"
            onClick={onOpenDetail}
          >
            <BookOpen size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`v2-row-action-btn star-btn${isFavorite ? " favorited" : ""}`}
            aria-label={isFavorite ? `取消收藏：${post.title}` : `收藏通知：${post.title}`}
            aria-pressed={isFavorite}
            title={isFavorite ? "已收藏" : "收藏通知"}
            onClick={onToggleFavorite}
          >
            <Star size={15} fill={isFavorite ? "currentColor" : "none"} aria-hidden="true" />
          </button>
        </div>

        <div className="v2-feed-bottom-meta">
          <span className="v2-mobile-only-meta">
            {!isRead && <span className="v2-unread-dot" aria-hidden="true" />}
            <span className="v2-audience-tag">{formatAudienceLabel(post.audience)}</span>
            <span className="v2-meta-text">{getShortSourceName(post)}</span>
            <time className="v2-meta-text" dateTime={post.publishedAt}>
              {formatPublishedDisplay(post, { compact: true })}
            </time>
            {primaryTopic && <span className="v2-meta-text">{primaryTopic}</span>}
          </span>
          {showActiveDeadline && urgency && (
            <span
              className={`v2-inline-deadline tier-${urgency.tier}`}
              title={urgency.analyzed.displayFull}
            >
              {urgency.symbol} {urgency.label} · {urgency.analyzed.displayDateTime}
            </span>
          )}
          {isEvent && (
            <span className="v2-inline-event">
              <CalendarDays size={12} aria-hidden="true" />
              {formatEventSchedule(post, nowMs)}
              {post.eventLocation ? ` · ${post.eventLocation}` : ""}
            </span>
          )}
          <span className="v2-meta-text v2-desktop-only-meta">{sectionLabels[post.category]}</span>
          {post.sourceViewCount != null && post.sourceViewCount > 0 && (
            <span className="v2-meta-text v2-views v2-desktop-only-meta">
              <Eye size={12} aria-hidden="true" />
              官网浏览 {post.sourceViewCount.toLocaleString("zh-CN")} 次
            </span>
          )}
        </div>

        <div className={`v2-feed-bottom-controls${showActiveDeadline ? " has-reminder" : ""}`}>
          {showActiveDeadline && (
            <button
              type="button"
              className={`v2-mini-toggle${isReminded ? " active" : ""}`}
              aria-label={isReminded ? `取消提醒：${post.title}` : `设截止提醒：${post.title}`}
              aria-pressed={isReminded}
              onClick={onToggleReminder}
            >
              {isReminded ? <BellRing size={13} aria-hidden="true" /> : <Bell size={13} aria-hidden="true" />}
              <span>{isReminded ? "已提醒" : "提醒"}</span>
            </button>
          )}
          <button
            type="button"
            className={`v2-mini-toggle read-toggle${isRead ? " is-read" : ""}`}
            aria-label={isRead ? `标记为未读：${post.title}` : `标记为已读：${post.title}`}
            aria-pressed={isRead}
            onClick={onToggleRead}
          >
            {isRead ? <CheckCircle2 size={13} aria-hidden="true" /> : <Circle size={13} aria-hidden="true" />}
            <span>{isRead ? "已读" : "未读"}</span>
          </button>
        </div>
      </div>
    </article>
  );
}

function GroupedFeed({
  posts,
  nowMs,
  favoritePostIds,
  readPostIds,
  remindedPostIds,
  onToggleFavorite,
  onToggleRead,
  onToggleReminder,
  onOpenDetail,
  onOpenExternal,
  emptyTitle,
  emptyDetail,
  emptyAction,
  activeSourceCount,
  lastUpdatedAt,
  showSyncHint = false,
}: {
  posts: Post[];
  nowMs: number;
  favoritePostIds: string[];
  readPostIds: string[];
  remindedPostIds: string[];
  onToggleFavorite: (id: string) => void;
  onToggleRead: (id: string) => void;
  onToggleReminder: (id: string) => void;
  onOpenDetail: (post: Post) => void;
  onOpenExternal: (post: Post) => void;
  emptyTitle?: string;
  emptyDetail?: string;
  emptyAction?: React.ReactNode;
  activeSourceCount: number;
  lastUpdatedAt: string;
  showSyncHint?: boolean;
}) {
  const groups = useMemo(() => {
    const map = new Map<string, Post[]>();
    const sorted = dedupePostsById(posts).sort(
      (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt) || a.id.localeCompare(b.id),
    );
    for (const post of sorted) {
      const key = shanghaiDateKey(post.publishedAt) || "unknown";
      const list = map.get(key);
      if (list) list.push(post);
      else map.set(key, [post]);
    }
    return [...map.entries()];
  }, [posts]);

  if (!groups.length) {
    return (
      <div className="v2-empty-card">
        <CircleAlert size={24} aria-hidden="true" />
        <strong>{emptyTitle ?? "暂时没有符合条件的通知"}</strong>
        <p>{emptyDetail ?? "你可以调整主题、来源或身份筛选，或前往校园网站查看官方入口。"}</p>
        {emptyAction && <div className="v2-empty-actions">{emptyAction}</div>}
      </div>
    );
  }

  return (
    <div className="v2-date-groups">
      {groups.map(([key, items], groupIndex) => {
        const heading = formatShanghaiDateHeading(key, nowMs);
        return (
          <section className="v2-date-group" key={key} aria-label={heading.full}>
            <header className="v2-date-group-head">
              <div className="v2-date-group-title">
                <h2 className="v2-date-group-heading">
                  <span>{heading.primary}</span>
                  {heading.secondary && (
                    <span className="v2-date-group-sub">{heading.secondary}</span>
                  )}
                </h2>
                <small className="v2-count-pill">{items.length} 条</small>
              </div>
              {showSyncHint && groupIndex === 0 && (
                <span className="v2-date-group-meta">
                  按发布时间排序 · 可筛选 {activeSourceCount} 个来源
                  {lastUpdatedAt ? ` · ${formatRelativeTimeSafe(lastUpdatedAt, nowMs)}` : ""}
                </span>
              )}
            </header>
            <div className="v2-date-group-card">
              {items.map((post) => (
                <PostRowItem
                  key={post.id}
                  post={post}
                  nowMs={nowMs}
                  isFavorite={favoritePostIds.includes(post.id)}
                  isRead={readPostIds.includes(post.id)}
                  isReminded={remindedPostIds.includes(post.id)}
                  onToggleFavorite={() => onToggleFavorite(post.id)}
                  onToggleRead={() => onToggleRead(post.id)}
                  onToggleReminder={() => onToggleReminder(post.id)}
                  onOpenDetail={() => onOpenDetail(post)}
                  onOpenExternal={() => onOpenExternal(post)}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

type DeadlineListProps = {
  posts: Post[];
  nowMs: number;
  remindedPostIds: string[];
  onToggleReminder: (id: string) => void;
  onOpenDetail: (post: Post, trigger: HTMLButtonElement) => void;
  onOpenExternal: (post: Post) => void;
};

function DeadlineList({
  posts,
  nowMs,
  remindedPostIds,
  onToggleReminder,
  onOpenDetail,
  onOpenExternal,
}: DeadlineListProps) {
  return (
    <ol className="v2-rail-deadline-list">
      {posts.map((post) => {
        const urgency = getDeadlineUrgency(post, nowMs);
        if (!urgency) return null;
        const reminded = remindedPostIds.includes(post.id);
        return (
          <li key={post.id} className={`v2-rail-deadline-item tier-${urgency.tier}`}>
            <div className="v2-rail-deadline-top">
              <span className={`v2-urgency-badge tier-${urgency.tier}`}>
                {urgency.symbol} {urgency.label}
              </span>
              <time dateTime={post.deadlineAt} title={urgency.analyzed.displayFull}>
                {urgency.analyzed.displayWithSuffix}
              </time>
            </div>
            <a
              className="v2-rail-deadline-title"
              href={post.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onOpenExternal(post)}
            >
              {post.title}
            </a>
            <div className="v2-rail-deadline-foot">
              <span>
                {post.source} · {formatAudienceLabel(post.audience)}
              </span>
              <div className="v2-rail-deadline-actions">
                <button
                  type="button"
                  className="v2-rail-mini-btn"
                  aria-label={`查看截止详情：${post.title}`}
                  onClick={(event) => onOpenDetail(post, event.currentTarget)}
                >
                  详情
                </button>
                <button
                  type="button"
                  className={`v2-rail-bell-btn${reminded ? " active" : ""}`}
                  aria-label={reminded ? `取消提醒：${post.title}` : `开启提醒：${post.title}`}
                  aria-pressed={reminded}
                  onClick={() => onToggleReminder(post.id)}
                >
                  {reminded ? <BellRing size={13} aria-hidden="true" /> : <Bell size={13} aria-hidden="true" />}
                </button>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

type DeadlineTriggerProps = {
  activeFilterSummary: string;
  expanded: boolean;
  onExpand: React.MouseEventHandler<HTMLButtonElement>;
};

function DesktopDeadlineRail({
  posts,
  activeFilterSummary,
  expanded,
  onExpand,
  ...actions
}: DeadlineListProps & DeadlineTriggerProps) {
  if (posts.length === 0) {
    return (
      <section
        className="v2-rail-deadlines collapsed"
        aria-label="即将截止的事项"
      >
        <p className="v2-deadline-collapsed-note">
          {activeFilterSummary
            ? `「${activeFilterSummary}」未来 14 天暂无截止项（截止区已自动收起）`
            : "未来 14 天暂无已确认截止事项（截止区已自动收起）"}
        </p>
      </section>
    );
  }

  return (
    <section className="v2-rail-deadlines" aria-label="即将截止的事项">
      <header className="v2-rail-deadlines-head">
        <h2>
          <span className="v2-warn-icon" aria-hidden="true">▲</span>
          即将截止
        </h2>
        <small>未来 14 天 · 共 {posts.length} 条</small>
      </header>
      {posts.some((post) => post.sourceId === "kyy") && (
        <small className="v2-page-sub">项目申报资格请以官网原文为准。</small>
      )}
      <DeadlineList posts={posts.slice(0, 3)} {...actions} />
      {posts.length > 3 && (
        <button
          type="button"
          className="v2-rail-expand-btn"
          aria-expanded={expanded}
          aria-haspopup="dialog"
          onClick={onExpand}
        >
          展开全部 {posts.length} 条截止事项 ›
        </button>
      )}
    </section>
  );
}

function MobileDeadlineStrip({
  posts,
  nowMs,
  activeFilterSummary,
  remindedPostIds,
  onToggleReminder,
  onOpenExternal,
  onGoCalendar,
  onSelectDate,
}: {
  posts: Post[];
  nowMs: number;
  activeFilterSummary: string;
  remindedPostIds: string[];
  onToggleReminder: (id: string) => void;
  onOpenExternal: (post: Post) => void;
  onSelectDate: (date: string) => void;
  onGoCalendar: (e: React.MouseEvent<HTMLAnchorElement>) => void;
}) {
  if (posts.length === 0) {
    return (
      <div className="v2-mobile-deadline-collapsed" role="status">
        {activeFilterSummary
          ? `「${activeFilterSummary}」未来 14 天暂无截止项（截止区已自动收起）`
          : "未来 14 天暂无截止项（截止区已自动收起）"}
      </div>
    );
  }

  const topTwo = posts.slice(0, 2);
  const urgentCount = posts.filter((p) => {
    const u = getDeadlineUrgency(p, nowMs);
    return u?.tier === "urgent";
  }).length;

  return (
    <section className="v2-mobile-deadline-strip" aria-label="移动端近期截止摘要">
      <header className="v2-mobile-deadline-head">
        <strong>
          <span aria-hidden="true">▲</span>{" "}
          {urgentCount > 0 ? `临近截止（${urgentCount} 项）` : `近期截止（${posts.length} 项）`}
        </strong>
        <Link href="/calendar" onClick={onGoCalendar}>
          全部 {posts.length} 条 ›
        </Link>
      </header>
      <div className="v2-mobile-deadline-items">
        {topTwo.map((post) => {
          const urgency = getDeadlineUrgency(post, nowMs);
          if (!urgency) return null;
          const reminded = remindedPostIds.includes(post.id);
          return (
            <div key={post.id} className="v2-mobile-deadline-row">
              <a
                className="v2-mobile-deadline-title"
                href={post.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onOpenExternal(post)}
              >
                {post.title}
              </a>
              <div className="v2-mobile-deadline-meta-row">
                <div className="v2-mobile-deadline-meta">
                  <button
                    type="button"
                    aria-label={`查看 ${urgency.analyzed.calendarDateKey} 当天日程：${post.title}`}
                    onClick={() => onSelectDate(urgency.analyzed.calendarDateKey)}
                  >
                    <span className={`v2-urgency-badge tier-${urgency.tier}`}>
                      {urgency.symbol} {urgency.analyzed.displayWithSuffix}
                    </span>
                  </button>
                  <small>
                    {getShortSourceName(post)} · {formatAudienceLabel(post.audience)}
                  </small>
                </div>
                <button
                  type="button"
                  className={`v2-mobile-bell-btn${reminded ? " active" : ""}`}
                  aria-label={reminded ? `取消提醒：${post.title}` : `设截止提醒：${post.title}`}
                  aria-pressed={reminded}
                  onClick={() => onToggleReminder(post.id)}
                >
                  {reminded ? <BellRing size={15} aria-hidden="true" /> : <Bell size={15} aria-hidden="true" />}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function SiteCard({
  site,
  favorite,
  onFavorite,
  onReport,
  onCapability,
}: {
  site: Site;
  favorite: boolean;
  onFavorite: () => void;
  onReport: () => void;
  onCapability: (value: string) => void;
}) {
  return (
    <article className="directory-card">
      <div className="directory-card-head">
        <div>
          <strong>{site.name}</strong>
          <span>{site.category}</span>
        </div>
        <button
          type="button"
          className={`icon-button${favorite ? " favorited" : ""}`}
          aria-label={favorite ? `取消收藏${site.name}` : `收藏${site.name}`}
          aria-pressed={favorite}
          onClick={onFavorite}
        >
          <Star size={17} fill={favorite ? "currentColor" : "none"} aria-hidden="true" />
        </button>
      </div>
      <p>{site.description}</p>
      <div className="capability-list">
        {site.capabilities.map((capability) => (
          <button type="button" key={capability} onClick={() => onCapability(capability)}>
            {capability}
          </button>
        ))}
      </div>
      <div className="directory-card-actions">
        <a
          href={site.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => trackEvent("site_open", { site_id: site.id })}
        >
          打开官网
          <ExternalLink size={14} aria-hidden="true" />
        </a>
        <button type="button" onClick={onReport}>
          链接失效？
        </button>
      </div>
    </article>
  );
}

function IdentityGate({
  choose,
}: {
  choose: (audience: Audience) => void;
}) {
  const panelRef = useDialogFocus<HTMLDivElement>(true, () => choose("all"));

  return (
    <div
      className="onboarding-layer"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div ref={panelRef} className="onboarding-panel">
        <span className="onboarding-eyebrow">欢迎来到万事屋 2.0</span>
        <h1 id="onboarding-title">先选择你的身份</h1>
        <p>我们只用它筛选更相关的公开通知，选择会保存在这台设备上，不读取任何登录数据。</p>
        <div className="identity-options">
          <button type="button" onClick={() => choose("undergraduate")}>
            <span>
              <GraduationCap size={24} aria-hidden="true" />
            </span>
            <strong>我是本科生</strong>
            <small>教务、竞赛、奖助与校园生活</small>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => choose("graduate")}>
            <span>
              <UserRound size={24} aria-hidden="true" />
            </span>
            <strong>我是研究生</strong>
            <small>培养、科研、资助与就业发展</small>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
        <small className="privacy-note">之后可随时在左侧栏、手机顶栏或「我的」中切换</small>
      </div>
    </div>
  );
}

export function CampusWorkspace({
  view,
  initialFeed,
  allSites,
  initialCategory,
}: {
  view: WorkspaceView;
  initialFeed: PublicFeed;
  allSites: Site[];
  initialCategory?: Category;
}) {
  const { prefs: preferences, setPrefs: setPreferences, ready } = usePreferences();
  const feed = usePublicFeed(initialFeed);
  const nowMs = useNow(feed.nowIso, feed.fixedClock, feed.posts);
  const routerPathname = usePathname();

  const [currentView, setCurrentView] = useState<WorkspaceView>(view);
  const [activeCategory, setActiveCategory] = useState<Category | undefined>(initialCategory);
  const [calendarTab, setCalendarTab] = useState<CalendarTab>("deadlines");
  useEffect(() => {
    if (view === "calendar") {
      const tab = parseCalendarTab(window.location.search);
      queueMicrotask(() => setCalendarTab(tab));
    }
  }, [view]);
  const [routeState, setRouteState] = useState({
    view,
    initialCategory,
    pathname: routerPathname,
  });
  if (
    routeState.view !== view ||
    routeState.initialCategory !== initialCategory ||
    routeState.pathname !== routerPathname
  ) {
    setRouteState({ view, initialCategory, pathname: routerPathname });
    if (routeState.view !== view || routeState.initialCategory !== initialCategory) {
      setCurrentView(view);
      setActiveCategory(initialCategory);
      if (view === "calendar" && typeof window !== "undefined") {
        setCalendarTab(parseCalendarTab(window.location.search));
      }
    } else if (routerPathname) {
      const sameLocation =
        typeof window !== "undefined" && window.location.pathname === routerPathname;
      const resolved = resolveWorkspaceRoute(
        routerPathname,
        sameLocation ? window.location.search : "",
      );
      if (resolved) {
        setCurrentView(resolved.view);
        const nextCategory =
          resolved.view === "sections" && !sameLocation && view === "sections"
            ? initialCategory
            : resolved.category;
        setActiveCategory(nextCategory);
        if (resolved.view === "calendar") {
          setCalendarTab(resolved.calendarTab ?? "deadlines");
        }
      }
    }
  }

  // Search & popovers
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [activeSearchIndex, setActiveSearchIndex] = useState(-1);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [desktopPopover, setDesktopPopover] = useState<"topics" | "source" | "more" | null>(null);
  const [identityMenuOpen, setIdentityMenuOpen] = useState(false);
  const [deadlinesOpen, setDeadlinesOpen] = useState(false);
  const [detailPost, setDetailPost] = useState<Post | null>(null);

  // Unified filter state
  const [rankingCategory, setRankingCategory] = useState<Category | "全部">(
    initialCategory ?? "全部",
  );
  const [siteCategory, setSiteCategory] = useState<Category | "全部" | "收藏">(
    initialCategory ?? "全部",
  );
  const [timelineCategory, setTimelineCategory] = useState<Category | "全部">("全部");
  const [contentFilter, setContentFilter] = useState<ContentFilter>("all");
  const [selectedRange, setSelectedRange] = useState<TimeRange | null>(null);
  const [sourceFilter, setSourceFilter] = useState("all");
  const [topicFilter, setTopicFilter] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [favoriteTab, setFavoriteTab] = useState<"posts" | "sites">("posts");
  const [siteQuery, setSiteQuery] = useState("");
  const [siteCapability, setSiteCapability] = useState("");
  const [sourceDirectoryExpanded, setSourceDirectoryExpanded] = useState(false);
  const [reportSite, setReportSite] = useState<Site | null>(null);

  const searchRef = useRef<HTMLInputElement>(null);
  const fromMobileDeadlines = useRef(false);
  const deadlineTrigger = useRef<HTMLButtonElement>(null);
  const deadlinePanel = useDialogFocus<HTMLElement>(deadlinesOpen, () => setDeadlinesOpen(false), deadlineTrigger);
  const detailReturnTarget = useRef<HTMLElement | null>(null);
  const filterSheet = useDialogFocus<HTMLElement>(mobileFilterOpen, () => setMobileFilterOpen(false));
  const menuSheet = useDialogFocus<HTMLElement>(moreMenuOpen, () => setMoreMenuOpen(false));
  const searchSheet = useDialogFocus<HTMLElement>(mobileSearchOpen, () => setMobileSearchOpen(false));
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const filterBarRef = useRef<HTMLDivElement>(null);
  const identityMenuRef = useRef<HTMLDivElement>(null);

  const readPostIds = useMemo(() => preferences.readPostIds ?? [], [preferences.readPostIds]);
  const favoritePostIds = useMemo(
    () => preferences.favoritePostIds ?? [],
    [preferences.favoritePostIds],
  );
  const remindedPostIds = useMemo(
    () => preferences.remindedPostIds ?? [],
    [preferences.remindedPostIds],
  );

  // Campus selection is retired; keep campus="all" so legacy stored values never hide content.
  const workspacePreferences = useMemo(
    () => ({ ...preferences, campus: "all" as const }),
    [preferences],
  );

  const audienceDisplayName =
    preferences.audience === "graduate"
      ? "研究生"
      : preferences.audience === "undergraduate"
        ? "本科生"
        : "全部";

  // Unified filtered posts by audience first
  const audiencePosts = useMemo(
    () =>
      filterPostsUnified(feed.posts, {
        audience: workspacePreferences.audience,
        nowMs,
      }),
    [feed.posts, workspacePreferences.audience, nowMs],
  );

  const availableSources = useMemo(
    () => currentSourceStatuses(feed.sources)
      .sort((a, b) => compareStudentSources(a.id, b.id))
      .map((source) => ({ ...source, shortName: shortSourceNames.get(source.id) ?? source.name })),
    [feed.sources],
  );
  const currentSourceName = availableSources.find(({ id }) => id === sourceFilter)?.shortName;
  if (sourceFilter !== "all" && !currentSourceName) setSourceFilter("all");

  const activeSection = currentView === "sections" ? activeCategory : undefined;
  // Only null permits a page default. An explicit "all" also applies to the timeline and sections.
  const activeTimeRange = selectedRange ?? (currentView === "timeline" || activeSection ? "30" : "all");
  const topicCategory = activeSection ?? (timelineCategory === "全部" ? undefined : timelineCategory);

  // Apply the same section rules for links, history traversal and incoming route props.
  if (activeSection && timelineCategory !== activeSection) setTimelineCategory(activeSection);
  if (activeSection && selectedRange === null) setSelectedRange("30");
  if (!isTopicCompatibleWithCategory(topicFilter, topicCategory)) setTopicFilter("");

  const scopedPosts = useMemo(
    () => filterPostsUnified(audiencePosts, {
      audience: "all",
      category: activeSection ?? timelineCategory,
      contentKind: contentFilter,
      sourceId: sourceFilter,
      topic: topicFilter,
      timeRange: activeTimeRange,
      query,
      unreadOnly,
      readPostIds,
      nowMs,
    }),
    [audiencePosts, activeSection, timelineCategory, contentFilter, sourceFilter, topicFilter,
      activeTimeRange, query, unreadOnly, readPostIds, nowMs],
  );

  const featuredEntries = useMemo(
    () => selectFeaturedPosts(scopedPosts, nowMs),
    [scopedPosts, nowMs],
  );
  const featuredPostList = useMemo(
    () => featuredEntries.map(({ post }) => post),
    [featuredEntries],
  );

  // Calendar date selection strictly applies active filters (including the publication window)
  // and matches ONLY confirmed deadlines (by Beijing calendarDateKey) or campus events intersecting that day.
  // Plain notices published on that day are NEVER mixed into calendar schedule results.
  const displayedFeaturedPosts = useMemo(() => {
    if (!selectedDateKey) return featuredPostList;
    return scopedPosts.filter((post) => {
      const analyzed = analyzeDeadline(post);
      if (analyzed?.calendarDateKey === selectedDateKey) return true;
      if (eventIntersectsShanghaiDate(post, selectedDateKey)) return true;
      return false;
    });
  }, [selectedDateKey, featuredPostList, scopedPosts]);

  // Extra matches in timeline when user filters Featured (e.g., 考试成绩)
  const extraTimelineMatches = useMemo(() => {
    if (currentView !== "featured" || (!topicFilter && sourceFilter === "all" && timelineCategory === "全部")) {
      return [];
    }
    const featuredIds = new Set(featuredPostList.map((p) => p.id));
    return scopedPosts.filter((p) => !featuredIds.has(p.id));
  }, [currentView, topicFilter, sourceFilter, timelineCategory, featuredPostList, scopedPosts]);

  const upcomingDeadlines = useMemo(
    () => selectConfirmedDeadlines(scopedPosts, nowMs),
    [scopedPosts, nowMs],
  );

  const rankedPosts = useMemo(
    () =>
      audiencePosts
        .filter((post) => rankingCategory === "全部" || post.category === rankingCategory)
        .filter(
          (post) =>
            Date.parse(post.publishedAt) >= nowMs - 7 * 86_400_000 &&
            post.sourceViewCount != null,
        )
        .sort(
          (a, b) =>
            (b.sourceViewCount ?? 0) - (a.sourceViewCount ?? 0) ||
            Date.parse(b.publishedAt) - Date.parse(a.publishedAt),
        )
        .slice(0, 20),
    [audiencePosts, rankingCategory, nowMs],
  );

  const allMonthlyEvents = useMemo(
    () => monthlyEvents(audiencePosts, nowMs),
    [audiencePosts, nowMs],
  );

  const availableTopics = useMemo(
    () =>
      topicCatalog
        .filter(
          (topic) =>
            (!topicCategory || topic.category === topicCategory) &&
            audiencePosts.some((post) => post.topics.includes(topic.label)),
        )
        .map((topic) => topic.label),
    [audiencePosts, topicCategory],
  );

  // Desktop / tablet (>= 768px) shows top 5 topics inline without clipping and folds the rest into 「更多主题」
  const DESKTOP_INLINE_TOPIC_LIMIT = 5;
  const overflowTopics = useMemo(
    () => availableTopics.slice(DESKTOP_INLINE_TOPIC_LIMIT),
    [availableTopics],
  );
  const selectedOverflowTopic = overflowTopics.includes(topicFilter)
    ? topicFilter
    : null;

  const orderedStudentSourceLinks = useMemo(
    () => [...studentSourceLinks].sort((a, b) => compareStudentSources(a.id, b.id)),
    [],
  );

  const restrictedSourceStatuses = useMemo(() => {
    const map = new Map<string, RestrictedSourceStatus>();
    for (const source of sourceCatalog) {
      if (
        source.enabled &&
        (source.accessStatus === "pending" || source.accessStatus === "restricted")
      ) {
        map.set(source.id, source.accessStatus);
      }
    }
    return map;
  }, []);

  const filteredSites = useMemo(
    () =>
      allSites
        .filter((site) =>
          siteCategory === "收藏"
            ? preferences.favoriteSiteIds.includes(site.id)
            : matchFilters(site, workspacePreferences, siteCategory),
        )
        .filter((site) => !siteQuery.trim() || searchSites([site], siteQuery).length > 0)
        .filter((site) => !siteCapability || site.capabilities.includes(siteCapability)),
    [allSites, preferences.favoriteSiteIds, workspacePreferences, siteCategory, siteQuery, siteCapability],
  );

  const favoritePosts = useMemo(
    () =>
      dedupePostsById(feed.posts).filter(
        (post) => post.status === "published" && favoritePostIds.includes(post.id),
      ),
    [feed.posts, favoritePostIds],
  );
  const favoriteSites = useMemo(
    () => allSites.filter((site) => preferences.favoriteSiteIds.includes(site.id)),
    [allSites, preferences.favoriteSiteIds],
  );
  const readPosts = useMemo(
    () =>
      dedupePostsById(feed.posts)
        .filter((post) => post.status === "published" && readPostIds.includes(post.id))
        .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)),
    [feed.posts, readPostIds],
  );
  const remindedPosts = useMemo(
    () =>
      dedupePostsById(feed.posts)
        .filter(
          (post) =>
            post.status === "published" &&
            remindedPostIds.includes(post.id) &&
            post.deadlineStatus === "confirmed" &&
            post.deadlineAt,
        )
        .sort((a, b) => Date.parse(a.deadlineAt!) - Date.parse(b.deadlineAt!)),
    [feed.posts, remindedPostIds],
  );
  const missingReminderIds = useMemo(() => {
    const loaded = new Set(remindedPosts.map((post) => post.id));
    return remindedPostIds.filter((id) => !loaded.has(id));
  }, [remindedPosts, remindedPostIds]);

  const siteResults = query.trim() ? searchSites(allSites, query).slice(0, 6) : [];
  const postResults = query.trim() ? searchPosts(feed.posts, query).slice(0, 8) : [];
  const totalSearchResults = siteResults.length + postResults.length;
  const isDefaultSitesView = siteCategory === "全部" && !siteQuery.trim() && !siteCapability;

  const activeMoreFilterCount =
    (timelineCategory !== "全部" ? 1 : 0) +
    (contentFilter !== "all" ? 1 : 0) +
    (unreadOnly ? 1 : 0) +
    (currentView === "featured" ? (activeTimeRange !== "all" ? 1 : 0) : activeTimeRange !== "30" ? 1 : 0);
  const hasAnyActiveFilter =
    Boolean(query.trim()) ||
    Boolean(topicFilter) ||
    sourceFilter !== "all" ||
    selectedRange !== null ||
    activeMoreFilterCount > 0 ||
    Boolean(selectedDateKey);

  const activeFilterSummary = useMemo(() => {
    const parts: string[] = [];
    if (query.trim()) parts.push(`关键词「${query.trim()}」`);
    if (topicFilter) parts.push(topicFilter);
    if (currentSourceName) parts.push(currentSourceName);
    if (timelineCategory !== "全部") parts.push(sectionLabels[timelineCategory]);
    if (unreadOnly) parts.push("仅看未读");
    if (activeTimeRange !== "all") parts.push(`近 ${activeTimeRange} 天`);
    else if (selectedRange === "all") parts.push("全部时间");
    if (contentFilter !== "all") parts.push(contentFilter === "notice" ? "只看通知" : "只看活动");
    return parts.join(" · ");
  }, [query, topicFilter, currentSourceName, timelineCategory, unreadOnly, activeTimeRange, selectedRange, contentFilter]);

  useEffect(() => {
    function handlePopState() {
      const resolved = resolveWorkspaceRoute(window.location.pathname, window.location.search);
      if (!resolved) return;
      setCurrentView(resolved.view);
      setActiveCategory(resolved.category);
      setSelectedDateKey(null);
      if (resolved.view === "calendar") {
        setCalendarTab(resolved.calendarTab ?? "deadlines");
      }
      setDeadlinesOpen(false);
      setMoreMenuOpen(false);
      setMobileFilterOpen(false);
      setDesktopPopover(null);
      setSearchOpen(false);
      setMobileSearchOpen(false);
      setActiveSearchIndex(-1);
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    const titles: Record<WorkspaceView, string> = {
      featured: "精选",
      timeline: "全部动态",
      sections: activeCategory ? sectionLabels[activeCategory] : "分板块",
      ranking: "热点榜",
      calendar: "校园日历",
      sites: "校园网站",
      favorites: "我的收藏",
      events: "校园活动",
      me: "我的",
      feedback: "反馈",
    };
    document.title = `${titles[currentView]}｜万事屋`;
  }, [currentView, activeCategory]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (searchContainerRef.current && !searchContainerRef.current.contains(target)) {
        setSearchOpen(false);
        setActiveSearchIndex(-1);
      }
      if (filterBarRef.current && !filterBarRef.current.contains(target)) {
        setDesktopPopover(null);
      }
      if (identityMenuRef.current && !identityMenuRef.current.contains(target)) {
        setIdentityMenuOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setDesktopPopover(null);
        setIdentityMenuOpen(false);
        setMoreMenuOpen(false);
        setMobileFilterOpen(false);
        setMobileSearchOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleEscape);
    };
  }, []);

  function navigateWorkspace(nextView: WorkspaceView, href: string, nextCategory?: Category) {
    setDeadlinesOpen(false);
    setCurrentView(nextView);
    setActiveCategory(nextView === "sections" ? nextCategory : undefined);
    if (selectedRange === null && currentView === "timeline" && (nextView === "calendar" || nextView === "sections")) {
      setSelectedRange(activeTimeRange);
    }
    if (nextView === "calendar") {
      const qIndex = href.indexOf("?");
      setCalendarTab(parseCalendarTab(qIndex >= 0 ? href.slice(qIndex) : ""));
    }
    if (nextView === "sites") setSourceDirectoryExpanded(false);
    setSelectedDateKey(null);
    setMoreMenuOpen(false);
    setMobileFilterOpen(false);
    setDesktopPopover(null);
    setSearchOpen(false);
    setMobileSearchOpen(false);
    setIdentityMenuOpen(false);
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

  function viewAllUpdates(event: React.MouseEvent<HTMLAnchorElement>) {
    handleWorkspaceLink(event, "timeline", "/timeline");
  }

  function chooseAudience(audience: Audience) {
    setPreferences((current) => ({ ...current, audience, onboardingComplete: true }));
    setIdentityMenuOpen(false);
  }

  function toggleFavoriteSite(id: string) {
    setPreferences((current) => ({
      ...current,
      favoriteSiteIds: current.favoriteSiteIds.includes(id)
        ? current.favoriteSiteIds.filter((value) => value !== id)
        : [...current.favoriteSiteIds, id],
    }));
  }

  function toggleFavoritePost(id: string) {
    setPreferences((current) => {
      const list = current.favoritePostIds ?? [];
      return {
        ...current,
        favoritePostIds: list.includes(id) ? list.filter((v) => v !== id) : [...list, id],
      };
    });
  }

  function markPostRead(id: string) {
    setPreferences((current) => {
      const list = current.readPostIds ?? [];
      if (list.includes(id)) return current;
      return limitLocalHistory({ ...current, readPostIds: [...list, id] });
    });
  }

  function toggleReadPost(id: string) {
    setPreferences((current) => {
      const list = current.readPostIds ?? [];
      return limitLocalHistory({
        ...current,
        readPostIds: list.includes(id)
          ? list.filter((v) => v !== id)
          : [...list, id],
      });
    });
  }

  function clearReadPosts() {
    setPreferences((current) => ({ ...current, readPostIds: [] }));
  }

  function toggleReminderPost(id: string) {
    setPreferences((current) => {
      const list = current.remindedPostIds ?? [];
      return limitLocalHistory({
        ...current,
        remindedPostIds: list.includes(id)
          ? list.filter((v) => v !== id)
          : [...list, id],
      });
    });
  }

  useEffect(() => {
    if (!fromMobileDeadlines.current) return;
    if (currentView === "calendar") {
      document.querySelector("main")?.focus({ preventScroll: true });
      return;
    }
    fromMobileDeadlines.current = false;
    if (currentView === "featured") {
      document.querySelector<HTMLAnchorElement>(".v2-mobile-deadline-head a")?.focus();
    }
  }, [currentView]);

  function openDeadlines(event: React.MouseEvent<HTMLButtonElement>) {
    deadlineTrigger.current = event.currentTarget;
    setDeadlinesOpen(true);
  }

  function openPostDetail(post: Post, trigger: Element | null = document.activeElement) {
    detailReturnTarget.current = trigger instanceof HTMLElement ? trigger : null;
    if (unreadOnly && trigger?.matches(".detail-btn")) {
      const buttons = Array.from(document.querySelectorAll<HTMLElement>(".v2-feed-item .detail-btn"));
      const index = buttons.findIndex((button) => button === trigger);
      detailReturnTarget.current = buttons[index + 1] ?? document.querySelector<HTMLElement>("main h1[tabindex]");
    }
    markPostRead(post.id);
    setDetailPost(post);
  }

  function openPostExternal(post: Post) {
    markPostRead(post.id);
    recordPostClick(post);
  }

  function resetFilters() {
    setQuery("");
    setActiveSearchIndex(-1);
    setSearchOpen(false);
    setTopicFilter("");
    setSourceFilter("all");
    setTimelineCategory(activeSection ?? "全部");
    setContentFilter("all");
    setUnreadOnly(false);
    setSelectedDateKey(null);
    setSelectedRange(null);
  }

  function handleSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      setSearchOpen(false);
      setMobileSearchOpen(false);
      setActiveSearchIndex(-1);
      return;
    }
    if (!totalSearchResults) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveSearchIndex((prev) => (prev + 1 < totalSearchResults ? prev + 1 : 0));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveSearchIndex((prev) => (prev - 1 >= 0 ? prev - 1 : totalSearchResults - 1));
    } else if (
      event.key === "Enter" &&
      activeSearchIndex >= 0 &&
      activeSearchIndex < totalSearchResults
    ) {
      event.preventDefault();
      if (activeSearchIndex < siteResults.length) {
        const targetSite = siteResults[activeSearchIndex];
        trackEvent("search_keyboard_open_site", { site_id: targetSite.id });
        const opened = window.open(targetSite.url, "_blank", "noopener,noreferrer");
        if (opened) opened.opener = null;
      } else {
        const targetPost = postResults[activeSearchIndex - siteResults.length];
        openPostExternal(targetPost);
        const opened = window.open(targetPost.url, "_blank", "noopener,noreferrer");
        if (opened) opened.opener = null;
      }
      setSearchOpen(false);
      setMobileSearchOpen(false);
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
      setMobileSearchOpen(false);
      return;
    }
    setSearchOpen(Boolean(query.trim()));
  }

  const displaySource = feed.source === "unavailable" && feed.posts.length ? "cache" : feed.source;
  const syncStatusText =
    displaySource === "unavailable"
      ? "数据连接暂不可用"
      : displaySource === "cache"
        ? feed.lastUpdatedAt
          ? `缓存截至 ${formatDate(feed.lastUpdatedAt, true, false)} · 可筛 ${availableSources.length} 源`
          : "暂无缓存通知"
        : feed.lastUpdatedAt
          ? `更新于 ${formatDate(feed.lastUpdatedAt, true, false)} · 可筛 ${availableSources.length} 源`
          : "暂无已发布通知";

  const isFeedOfflineEmpty = feed.source === "unavailable" && feed.posts.length === 0;
  useEffect(() => {
    if (mobileSearchOpen && activeSearchIndex >= 0) {
      document.getElementById(`mobile-result-${activeSearchIndex}`)?.scrollIntoView?.({ block: "nearest" });
    }
  }, [mobileSearchOpen, activeSearchIndex]);
  const featuredSummary = `精选 ${featuredPostList.length} 条 · 14 天截止 ${upcomingDeadlines.length} 项`;
  const filterAnnouncement = selectedDateKey
    ? `${selectedDateKey} 当天已收录 ${displayedFeaturedPosts.length} 项日程`
    : `当前共有 ${featuredPostList.length} 条精选动态`;

  return (
    <div className="campus-app v2-shell">
      <VisitTracker view={currentView} />

      {/* Desktop B Left Sidebar (220px) */}
      <aside className="workspace-sidebar v2-sidebar">
        <Link
          className="workspace-brand"
          href="/"
          onClick={(e) => handleWorkspaceLink(e, "featured", "/")}
        >
          <Image src="/wanshiwu-mark.svg" alt="" width={36} height={36} priority />
          <div>
            <strong>万事屋</strong>
            <small>所有信息，一次看全</small>
          </div>
        </Link>

        <div className="sidebar-identity">
          <span>我的身份</span>
          <div role="group" aria-label="切换身份">
            <button
              type="button"
              aria-pressed={preferences.audience === "undergraduate"}
              className={preferences.audience === "undergraduate" ? "selected" : ""}
              onClick={() => chooseAudience("undergraduate")}
            >
              本科生
            </button>
            <button
              type="button"
              aria-pressed={preferences.audience === "graduate"}
              className={preferences.audience === "graduate" ? "selected" : ""}
              onClick={() => chooseAudience("graduate")}
            >
              研究生
            </button>
            <button
              type="button"
              aria-pressed={preferences.audience === "all"}
              className={preferences.audience === "all" ? "selected" : ""}
              onClick={() => chooseAudience("all")}
            >
              全部
            </button>
          </div>
        </div>

        <nav className="workspace-navigation" aria-label="主要导航">
          {desktopNavigation.map((item) => {
            const Icon = item.icon;
            const isCurrent = currentView === item.view;
            return (
              <Link
                key={item.view}
                href={item.href}
                aria-current={isCurrent ? "page" : undefined}
                onClick={(e) => handleWorkspaceLink(e, item.view, item.href)}
              >
                <Icon size={17} aria-hidden="true" />
                <span className="nav-label">{item.label}</span>
                {item.view === "featured" && (
                  <span className="nav-badge count">{featuredPostList.length}</span>
                )}
                {item.view === "sites" && (
                  <span className="nav-badge subtle">{studentSourceLinks.length} 官网</span>
                )}
                {item.view === "calendar" && (
                  <span className="nav-badge subtle" title="未来 14 天已确认截止总数">
                    {upcomingDeadlines.length}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="v2-sidebar-footer">
          <ColorThemeSwitch />
          <Link
            className={`v2-sidebar-feedback${currentView === "feedback" ? " active" : ""}`}
            href="/feedback"
            aria-current={currentView === "feedback" ? "page" : undefined}
            onClick={(e) => handleWorkspaceLink(e, "feedback", "/feedback")}
          >
            <MessageSquare size={16} aria-hidden="true" />
            <span>反馈与建议</span>
          </Link>
          <Link
            className="v2-sidebar-sync"
            href="/me"
            onClick={(e) => handleWorkspaceLink(e, "me", "/me")}
            title={`点击查看 ${availableSources.length} 个官方来源分源同步状态`}
          >
            <i
              className={`sync-dot${
                displaySource === "unavailable"
                  ? " offline"
                  : displaySource === "cache"
                    ? " cached"
                    : ""
              }`}
              aria-hidden="true"
            />
            <span>{syncStatusText}</span>
          </Link>
        </div>
      </aside>

      {/* Mobile A Lightweight Top Bar */}
      <header className="mobile-workspace-header v2-mobile-header">
        <Link
          className="workspace-brand"
          href="/"
          onClick={(e) => handleWorkspaceLink(e, "featured", "/")}
        >
          <Image src="/wanshiwu-mark.svg" alt="" width={32} height={32} priority />
          <div>
            <strong>万事屋</strong>
            <small className="sr-only">所有信息，一次看全</small>
          </div>
        </Link>

        <div className="v2-mobile-header-actions">
          <div className="v2-mobile-identity-wrap" ref={identityMenuRef}>
            <button
              type="button"
              className="v2-mobile-identity-pill"
              aria-haspopup="menu"
              aria-expanded={identityMenuOpen}
              aria-label={`当前身份：${audienceDisplayName}，点击切换`}
              onClick={() => setIdentityMenuOpen((v) => !v)}
            >
              <span>{audienceDisplayName}</span>
              <ChevronDown size={14} aria-hidden="true" />
            </button>
            {identityMenuOpen && (
              <div className="v2-identity-popover" role="menu" aria-label="快速切换身份">
                {(
                  [
                    ["undergraduate", "本科生"],
                    ["graduate", "研究生"],
                    ["all", "全部同学"],
                  ] as const
                ).map(([aud, label]) => (
                  <button
                    key={aud}
                    type="button"
                    role="menuitemradio"
                    aria-checked={preferences.audience === aud}
                    className={preferences.audience === aud ? "selected" : ""}
                    onClick={() => chooseAudience(aud)}
                  >
                    <span>{label}</span>
                    {preferences.audience === aud && <Check size={14} aria-hidden="true" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            className="v2-mobile-icon-btn"
            aria-label="打开搜索"
            onClick={() => {
              setMobileSearchOpen(true);
            }}
          >
            <Search size={19} aria-hidden="true" />
          </button>

          <ColorThemeSwitch compact />

          <button
            type="button"
            className="v2-mobile-icon-btn"
            aria-label="打开更多菜单"
            onClick={() => setMoreMenuOpen(true)}
          >
            <Menu size={20} aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="workspace-content v2-content">
        {/* Desktop B Top Search & Summary Bar */}
        <header className="global-toolbar v2-desktop-toolbar">
          <div className="global-search-container" ref={searchContainerRef}>
            <form className="global-search" onSubmit={submitSearch}>
              <Search size={16} aria-hidden="true" />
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
              {query && (
                <button
                  type="button"
                  aria-label="清空搜索"
                  onClick={() => {
                    setQuery("");
                    setSearchOpen(false);
                    setActiveSearchIndex(-1);
                    searchRef.current?.focus();
                  }}
                >
                  <X size={15} aria-hidden="true" />
                </button>
              )}
              <kbd>Enter 直达</kbd>
            </form>

            {searchOpen && Boolean(query.trim()) && (
              <div className="search-popover" role="region" aria-label="搜索结果">
                <section>
                  <h2>
                    校园网站 <span>{siteResults.length}</span>
                  </h2>
                  {siteResults.length ? (
                    siteResults.map((site, index) => (
                      <a
                        key={site.id}
                        href={site.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={activeSearchIndex === index ? "active-result" : undefined}
                      >
                        <University size={16} aria-hidden="true" />
                        <span>
                          <strong>{site.name}</strong>
                          <small>{site.description}</small>
                        </span>
                        <ExternalLink size={14} aria-hidden="true" />
                      </a>
                    ))
                  ) : (
                    <p>没有找到匹配的网站</p>
                  )}
                </section>
                <section>
                  <h2>
                    校园通知 <span>{postResults.length}</span>
                  </h2>
                  {postResults.length ? (
                    postResults.map((post, index) => (
                      <a
                        key={post.id}
                        href={post.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={
                          activeSearchIndex === siteResults.length + index
                            ? "active-result"
                            : undefined
                        }
                        onClick={() => openPostExternal(post)}
                      >
                        <BellRing size={16} aria-hidden="true" />
                        <span>
                          <strong>{post.title}</strong>
                          <small>
                            {post.source} · {formatPublishedDisplay(post)}
                          </small>
                        </span>
                        <ExternalLink size={14} aria-hidden="true" />
                      </a>
                    ))
                  ) : (
                    <p>没有找到匹配的通知</p>
                  )}
                </section>
              </div>
            )}
          </div>

          <div className="v2-toolbar-summary" aria-label="当前动态概览">
            <span>
              {audienceDisplayName}{currentView === "calendar" ? "日程" : <>精选 <strong>{featuredPostList.length}</strong> 条</>}
            </span>
            <i aria-hidden="true" />
            <span>14天截止 <strong className="accent">{upcomingDeadlines.length}</strong> 项</span>
          </div>
        </header>

        {/* Live region announcing filter count updates */}
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {currentView === "featured" && filterAnnouncement}
          {currentView === "timeline" && `当前共有 ${scopedPosts.length} 条筛选结果`}
        </div>

        <main className="workspace-main v2-main" tabIndex={-1}>
          {isFeedOfflineEmpty &&
            currentView !== "sites" &&
            currentView !== "me" &&
            currentView !== "feedback" && (
              <div className="v2-offline-banner" role="alert">
                <CircleAlert size={18} aria-hidden="true" />
                <div>
                  <strong>{feed.snapshotUnavailable ? "本地快照不可用" : "实时通知数据暂不可用"}</strong>
                  <p>
                    当前处于离线或未连接数据源状态，已内置的 37 个校园网站与 17 个官方入口仍可直接访问。
                  </p>
                </div>
                <Link
                  href="/sites"
                  className="v2-offline-cta"
                  onClick={(e) => handleWorkspaceLink(e, "sites", "/sites")}
                >
                  前往校园网站 ›
                </Link>
              </div>
            )}

          {currentView === "feedback" && (
            <FeedbackForm
              onReturnFeatured={(e) => handleWorkspaceLink(e, "featured", "/featured")}
            />
          )}

          {currentView === "calendar" && (
            <CalendarView
              posts={scopedPosts}
              filterSummary={activeFilterSummary}
              onResetFilters={resetFilters}
              remindedDeadlines={remindedPosts}
              audience={preferences.audience}
              missingReminderIds={missingReminderIds}
              onNavigateTimeline={viewAllUpdates}
              allPostsCount={feed.posts.length}
              nowMs={nowMs}
              remindedPostIds={remindedPostIds}
              initialTab={calendarTab}
              onToggleReminder={toggleReminderPost}
              onOpenPost={openPostDetail}
              onOpenExternal={openPostExternal}
              audienceLabel={audienceDisplayName}
            />
          )}

          {currentView === "me" && (
            <MeView
              audience={preferences.audience}
              onChooseAudience={chooseAudience}
              favoritePostsCount={favoritePosts.length}
              favoriteSitesCount={favoriteSites.length}
              readPosts={readPosts}
              remindedPosts={remindedPosts}
              missingReminderIds={missingReminderIds}
              sources={availableSources}
              lastUpdatedAt={feed.lastUpdatedAt}
              feedSource={displaySource}
              nowMs={nowMs}
              onClearRead={clearReadPosts}
              onToggleReminder={toggleReminderPost}
              onOpenPost={openPostDetail}
              onOpenExternal={openPostExternal}
              onNavigate={(e, targetView, href) => handleWorkspaceLink(e, targetView, href)}
            />
          )}

          {(currentView === "featured" || currentView === "timeline") && (
            <div className={currentView === "featured" ? "v2-hub-grid" : "v2-single-col"}>
              <div className="v2-hub-center">
                {currentView === "timeline" && (
                  <div className="v2-page-head compact">
                    <div>
                      <span className="v2-kicker">ALL UPDATES</span>
                      <h1 tabIndex={-1}>全部动态</h1>
                    </div>
                    <span className="v2-count-pill">{scopedPosts.length} 条筛选结果</span>
                  </div>
                )}
                {currentView === "featured" && (
                  <h1 tabIndex={-1} className="sr-only">精选</h1>
                )}

                {/* Single-row Compact Filter Bar (Desktop B Popovers + Mobile A Bottom Drawer trigger) */}
                <div
                  className="v2-filter-bar"
                  ref={filterBarRef}
                  aria-label="通知筛选"
                >
                  {/* Mobile Drawer Trigger */}
                  <button
                    type="button"
                    className={`v2-filter-trigger mobile-only${sourceFilter !== "all" || activeMoreFilterCount > 0 ? " active" : ""}`}
                    aria-expanded={mobileFilterOpen}
                    onClick={() => setMobileFilterOpen(true)}
                  >
                    <Filter size={14} aria-hidden="true" />
                    <span>
                      {currentSourceName ? currentSourceName : `筛选·${availableSources.length}源`}
                    </span>
                    {activeMoreFilterCount > 0 && (
                      <em className="v2-filter-dot">{activeMoreFilterCount}</em>
                    )}
                  </button>

                  <span className="v2-filter-sep mobile-only" aria-hidden="true" />

                  {/* High-frequency Topic Chips (shared order; >= 768px shows top 5 + 「更多主题」 popover, < 768px scrolls all) */}
                  <div className="v2-topic-scroll" role="group" aria-label="主题筛选">
                    <button
                      type="button"
                      className={`v2-topic-chip${!topicFilter ? " selected" : ""}`}
                      aria-pressed={!topicFilter}
                      onClick={() => {
                        setTopicFilter("");
                        setDesktopPopover(null);
                      }}
                    >
                      <span className="desktop-label">全部主题</span>
                      <span className="mobile-label">全部</span>
                    </button>
                    {availableTopics.map((topic, index) => (
                      <button
                        type="button"
                        key={topic}
                        className={`v2-topic-chip${topicFilter === topic ? " selected" : ""}${index >= DESKTOP_INLINE_TOPIC_LIMIT ? " v2-overflow-topic-chip" : ""}`}
                        aria-pressed={topicFilter === topic}
                        onClick={() => {
                          setTopicFilter(topicFilter === topic ? "" : topic);
                          setDesktopPopover(null);
                        }}
                      >
                        {topic}
                      </button>
                    ))}
                    {overflowTopics.length > 0 && (
                      <div className="v2-popover-anchor v2-more-topics-anchor">
                        <button
                          type="button"
                          className={`v2-filter-trigger v2-more-topics-trigger${selectedOverflowTopic ? " active" : ""}`}
                          aria-expanded={desktopPopover === "topics"}
                          aria-controls="v2-topics-popover"
                          onClick={() =>
                            setDesktopPopover((cur) => (cur === "topics" ? null : "topics"))
                          }
                        >
                          <span>
                            {selectedOverflowTopic ? `更多·${selectedOverflowTopic}` : "更多主题"}
                          </span>
                          {selectedOverflowTopic && <em className="v2-filter-dot">1</em>}
                          <ChevronDown size={14} aria-hidden="true" />
                        </button>
                        {desktopPopover === "topics" && (
                          <div
                            id="v2-topics-popover"
                            className="v2-popover-panel topics-panel"
                            role="region"
                            aria-label="更多主题筛选"
                          >
                            <header className="v2-popover-head">
                              <strong>更多主题（其余 {overflowTopics.length} 项）</strong>
                              {selectedOverflowTopic && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTopicFilter("");
                                    setDesktopPopover(null);
                                  }}
                                >
                                  清除主题
                                </button>
                              )}
                            </header>
                            <div className="v2-chip-row">
                              {overflowTopics.map((topic) => (
                                <button
                                  key={topic}
                                  type="button"
                                  className={`v2-chip-option${topicFilter === topic ? " selected" : ""}`}
                                  aria-pressed={topicFilter === topic}
                                  onClick={() => {
                                    setTopicFilter(topicFilter === topic ? "" : topic);
                                    setDesktopPopover(null);
                                  }}
                                >
                                  {topic}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Desktop Popover Triggers */}
                  <div className="v2-desktop-filter-popovers">
                    <div className="v2-popover-anchor">
                      <button
                        type="button"
                        className={`v2-filter-trigger${sourceFilter !== "all" ? " active" : ""}`}
                        aria-expanded={desktopPopover === "source"}
                        aria-controls="v2-source-popover"
                        onClick={() =>
                          setDesktopPopover((cur) => (cur === "source" ? null : "source"))
                        }
                      >
                        <span>
                          {currentSourceName ?? `来源·${availableSources.length}源`}
                        </span>
                        <ChevronDown size={14} aria-hidden="true" />
                      </button>

                      {desktopPopover === "source" && (
                        <div
                          id="v2-source-popover"
                          className="v2-popover-panel source-panel"
                          role="region"
                          aria-labelledby="v2-source-popover-title"
                        >
                          <header className="v2-popover-head">
                            <strong id="v2-source-popover-title">官方来源筛选（{availableSources.length} 个采集源）</strong>
                            {sourceFilter !== "all" && (
                              <button type="button" onClick={() => setSourceFilter("all")}>
                                全部来源
                              </button>
                            )}
                          </header>
                          <div className="v2-source-chip-grid">
                            <button
                              type="button"
                              className={`v2-chip-option${sourceFilter === "all" ? " selected" : ""}`}
                              aria-pressed={sourceFilter === "all"}
                              onClick={() => {
                                setSourceFilter("all");
                                setDesktopPopover(null);
                              }}
                            >
                              全部来源 ({availableSources.length})
                            </button>
                            {availableSources.map((source) => {
                              const { id, shortName: name } = source;
                              const health = evaluateSourceHealth(source, nowMs);
                              return (
                                <button
                                  key={id}
                                  type="button"
                                  className={`v2-chip-option${sourceFilter === id ? " selected" : ""}`}
                                  aria-pressed={sourceFilter === id}
                                  title={`${name}：${health.label}（${health.detail}）`}
                                  onClick={() => {
                                    setSourceFilter(id);
                                    setDesktopPopover(null);
                                  }}
                                >
                                  <i className={`mini-health-dot ${health.status}`} aria-hidden="true" />
                                  {name}
                                </button>
                              );
                            })}
                          </div>
                          <div className="v2-source-legend" aria-label="来源同步状态图例">
                            <span>
                              <i className="mini-health-dot ok" aria-hidden="true" />
                              正常（24h 内同步）
                            </span>
                            <span>
                              <i className="mini-health-dot stale" aria-hidden="true" />
                              超 24h 待更新
                            </span>
                            <span>
                              <i className="mini-health-dot error" aria-hidden="true" />
                              同步异常（连败）
                            </span>
                          </div>
                          <p className="v2-popover-footnote">
                            「校园网站」提供 {orderedStudentSourceLinks.length} 个官网直达入口。此处仅列出当前启用的 {availableSources.length} 个采集源。
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="v2-popover-anchor">
                      <button
                        type="button"
                        className={`v2-filter-trigger${activeMoreFilterCount > 0 ? " active" : ""}`}
                        aria-expanded={desktopPopover === "more"}
                        aria-controls="v2-more-popover"
                        onClick={() =>
                          setDesktopPopover((cur) => (cur === "more" ? null : "more"))
                        }
                      >
                        <SlidersHorizontal size={13} aria-hidden="true" />
                        <span>板块/时间</span>
                        {activeMoreFilterCount > 0 && (
                          <em className="v2-filter-dot">{activeMoreFilterCount}</em>
                        )}
                        <ChevronDown size={14} aria-hidden="true" />
                      </button>

                      {desktopPopover === "more" && (
                        <div
                          id="v2-more-popover"
                          className="v2-popover-panel more-panel"
                          role="region"
                          aria-label="板块、类型与时间筛选"
                        >
                          <div className="v2-popover-section">
                            <span className="v2-popover-label">板块分类</span>
                            <div className="v2-chip-row">
                              <button
                                type="button"
                                className={`v2-chip-option${timelineCategory === "全部" ? " selected" : ""}`}
                                onClick={() => setTimelineCategory("全部")}
                              >
                                全部板块
                              </button>
                              {sectionCategories.map((cat) => (
                                <button
                                  key={cat}
                                  type="button"
                                  className={`v2-chip-option${timelineCategory === cat ? " selected" : ""}`}
                                  onClick={() => setTimelineCategory(cat)}
                                >
                                  {sectionLabels[cat]}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="v2-popover-section">
                            <span className="v2-popover-label">内容类型</span>
                            <div className="v2-chip-row">
                              {(
                                [
                                  ["all", "通知与活动"],
                                  ["notice", "只看通知"],
                                  ["event", "只看活动"],
                                ] as const
                              ).map(([val, label]) => (
                                <button
                                  key={val}
                                  type="button"
                                  className={`v2-chip-option${contentFilter === val ? " selected" : ""}`}
                                  onClick={() => setContentFilter(val)}
                                >
                                  {label}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="v2-popover-section">
                            <span className="v2-popover-label">发布时间</span>
                            <div className="v2-chip-row">
                              {(
                                [
                                  ["7", "近 7 天"],
                                  ["30", "近 30 天"],
                                  ["90", "近 90 天"],
                                  ["all", "全部时间"],
                                ] as const
                              ).map(([val, label]) => (
                                <button
                                  key={val}
                                  type="button"
                                  className={`v2-chip-option${activeTimeRange === val ? " selected" : ""}`}
                                  onClick={() => setSelectedRange(val)}
                                >
                                  {label}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="v2-popover-section row-between">
                            <span className="v2-popover-label">阅读状态</span>
                            <button
                              type="button"
                              className={`v2-chip-option${unreadOnly ? " selected" : ""}`}
                              aria-pressed={unreadOnly}
                              onClick={() => setUnreadOnly((v) => !v)}
                            >
                              仅看未读
                            </button>
                          </div>

                          {hasAnyActiveFilter && (
                            <div className="v2-popover-footer">
                              <button
                                type="button"
                                className="v2-reset-btn"
                                onClick={() => {
                                  resetFilters();
                                  setDesktopPopover(null);
                                }}
                              >
                                <RotateCcw size={13} aria-hidden="true" />
                                重置全部筛选
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {hasAnyActiveFilter && (
                      <button
                        type="button"
                        className="v2-inline-reset-btn"
                        onClick={resetFilters}
                        title="重置筛选"
                      >
                        重置
                      </button>
                    )}
                  </div>
                </div>

                {activeFilterSummary && currentView === "featured" && (
                  <div className="v2-date-filter-banner">
                    <span>当前筛选 · {activeFilterSummary}</span>
                    <button type="button" onClick={resetFilters}>重置筛选</button>
                  </div>
                )}
                {query.trim() && currentView === "timeline" && (
                  <div className="v2-date-filter-banner">
                    <span>关键词 · {query.trim()}</span>
                    <button type="button" onClick={() => setQuery("")}>清除关键词</button>
                  </div>
                )}

                {/* Selected Date Banner (when user clicks a date in calendar) */}
                {selectedDateKey && currentView === "featured" && (
                  <div className="v2-date-filter-banner">
                    <span>
                      正在查看 <strong>{selectedDateKey}</strong> 当天已收录日程（确认截止或活动共{" "}
                      {displayedFeaturedPosts.length} 条）
                    </span>
                    <button type="button" onClick={() => setSelectedDateKey(null)}>
                      清除日期筛选
                    </button>
                  </div>
                )}

                {/* Mobile A Compact Deadline Strip */}
                {currentView === "featured" && (
                  <div className="v2-mobile-deadline-wrap">
                    <MobileDeadlineStrip
                      posts={upcomingDeadlines}
                      nowMs={nowMs}
                      activeFilterSummary={activeFilterSummary}
                      remindedPostIds={remindedPostIds}
                      onToggleReminder={toggleReminderPost}
                      onOpenExternal={openPostExternal}
                      onSelectDate={setSelectedDateKey}
                      onGoCalendar={(event) => {
                        if (isModifiedClick(event)) return;
                        fromMobileDeadlines.current = true;
                        handleWorkspaceLink(event, "calendar", "/calendar");
                      }}
                    />
                  </div>
                )}

                {/* Date-Grouped Notice Feed */}
                <GroupedFeed
                  posts={
                    currentView === "featured" ? displayedFeaturedPosts : scopedPosts
                  }
                  nowMs={nowMs}
                  favoritePostIds={favoritePostIds}
                  readPostIds={readPostIds}
                  remindedPostIds={remindedPostIds}
                  onToggleFavorite={toggleFavoritePost}
                  onToggleRead={toggleReadPost}
                  onToggleReminder={toggleReminderPost}
                  onOpenDetail={openPostDetail}
                  onOpenExternal={openPostExternal}
                  activeSourceCount={availableSources.length}
                  lastUpdatedAt={feed.lastUpdatedAt}
                  showSyncHint={currentView === "featured"}
                  emptyTitle={
                    selectedDateKey
                      ? "当前筛选下暂无已收录日程"
                      : currentView === "featured"
                        ? "暂无符合条件的精选动态"
                        : "暂时没有符合条件的通知"
                  }
                  emptyDetail={
                    selectedDateKey
                      ? `当前筛选在已加载的 ${feed.posts.length} 条通知中暂无 ${selectedDateKey} 的已收录日程（不代表当天无校内安排）。`
                      : "可调整主题、来源或时间筛选，或前往全部动态查看更多通知。"
                  }
                  emptyAction={
                    selectedDateKey ? (
                      <>
                        <button
                          type="button"
                          className="v2-empty-action-btn primary"
                          onClick={() => setSelectedDateKey(null)}
                        >
                          清除日期筛选
                        </button>
                        <Link
                          href="/timeline"
                          className="v2-empty-action-btn"
                          onClick={viewAllUpdates}
                        >
                          查看全部动态
                        </Link>
                      </>
                    ) : hasAnyActiveFilter ? (
                      <>
                        <button
                          type="button"
                          className="v2-empty-action-btn primary"
                          onClick={resetFilters}
                        >
                          重置筛选
                        </button>
                        {currentView === "featured" && (
                          <Link
                            href="/timeline"
                            className="v2-empty-action-btn"
                            onClick={viewAllUpdates}
                          >
                            查看全部动态
                          </Link>
                        )}
                      </>
                    ) : undefined
                  }
                />

                {/* Cross-view helper when filtering Featured and more results exist in Timeline */}
                {currentView === "featured" && !selectedDateKey && extraTimelineMatches.length > 0 && (
                  <aside className="v2-more-in-timeline" aria-label="全部动态中的更多匹配通知">
                    <div className="v2-more-in-timeline-head">
                      <strong>
                        全部动态中另有 {extraTimelineMatches.length} 条
                        {topicFilter ? `「${topicFilter}」` : ""}通知
                      </strong>
                      <Link href="/timeline" onClick={viewAllUpdates}>
                        全部查看 ›
                      </Link>
                    </div>
                    <ul>
                      {extraTimelineMatches.slice(0, 2).map((post) => (
                        <li key={post.id}>
                          <a
                            href={post.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => openPostExternal(post)}
                          >
                            · {post.title}
                          </a>
                          <span>{formatPublishedDisplay(post)}</span>
                        </li>
                      ))}
                    </ul>
                  </aside>
                )}
              </div>

              {/* Desktop B Right Rail: Interactive Mini Calendar + Urgency-Sorted Deadlines */}
              {currentView === "featured" && (
                <aside className="v2-right-rail" aria-label="日历与即将截止">
                  <MiniCalendar
                    posts={scopedPosts}
                    nowMs={nowMs}
                    selectedDateKey={selectedDateKey}
                    onSelectDate={setSelectedDateKey}
                    onOpenPost={openPostDetail}
                    totalLoadedCount={feed.posts.length}
                    compact
                  />
                  <DesktopDeadlineRail
                    expanded={deadlinesOpen}
                    onExpand={openDeadlines}
                    posts={upcomingDeadlines}
                    nowMs={nowMs}
                    activeFilterSummary={activeFilterSummary}
                    remindedPostIds={remindedPostIds}
                    onToggleReminder={toggleReminderPost}
                    onOpenDetail={openPostDetail}
                    onOpenExternal={openPostExternal}
                  />
                </aside>
              )}
            </div>
          )}

          {currentView === "sections" && (
            <div className={activeCategory ? "v2-single-col" : "v2-single-col v2-sections-overview"}>
              <div className="v2-page-head">
                <div>
                  <span className="v2-kicker">SECTIONS</span>
                  <h1>{activeCategory ? sectionLabels[activeCategory] : "分板块浏览"}</h1>
                </div>
                {activeCategory && (
                  <Link
                    className="back-to-board"
                    href="/sections"
                    onClick={(e) => handleWorkspaceLink(e, "sections", "/sections")}
                  >
                    返回全部板块
                  </Link>
                )}
              </div>
              {activeCategory ? (
                <>
                  <div className="v2-inline-filters" aria-label="板块内筛选">
                    <select
                      aria-label="内容类型"
                      value={contentFilter}
                      onChange={(e) => setContentFilter(e.target.value as ContentFilter)}
                    >
                      <option value="all">通知与活动</option>
                      <option value="notice">只看通知</option>
                      <option value="event">只看活动</option>
                    </select>
                    <select
                      aria-label="来源"
                      value={sourceFilter}
                      onChange={(e) => setSourceFilter(e.target.value)}
                    >
                      <option value="all">全部来源 ({availableSources.length})</option>
                      {availableSources.map(({ id, shortName }) => (
                        <option key={id} value={id}>
                          {shortName}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="发布时间"
                      value={activeTimeRange}
                      onChange={(e) => setSelectedRange(e.target.value as TimeRange)}
                    >
                      <option value="7">近 7 天</option>
                      <option value="30">近 30 天</option>
                      <option value="90">近 90 天</option>
                      <option value="all">全部时间</option>
                    </select>
                    <button
                      type="button"
                      className={`v2-chip-option${unreadOnly ? " selected" : ""}`}
                      aria-pressed={unreadOnly}
                      onClick={() => setUnreadOnly((v) => !v)}
                    >
                      仅看未读
                    </button>
                    {topicFilter && (
                      <button
                        type="button"
                        className="v2-chip-option selected"
                        aria-label={`清除主题筛选：${topicFilter}`}
                        onClick={() => setTopicFilter("")}
                      >
                        主题 · {topicFilter}
                        <X size={13} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <div className="v2-date-filter-banner">
                    <span>当前筛选 · {activeFilterSummary}（{scopedPosts.length} 条）</span>
                    <button type="button" onClick={resetFilters}>重置筛选</button>
                  </div>
                  <GroupedFeed
                    posts={scopedPosts}
                    nowMs={nowMs}
                    favoritePostIds={favoritePostIds}
                    readPostIds={readPostIds}
                    remindedPostIds={remindedPostIds}
                    onToggleFavorite={toggleFavoritePost}
                    onToggleRead={toggleReadPost}
                    onToggleReminder={toggleReminderPost}
                    onOpenDetail={openPostDetail}
                    onOpenExternal={openPostExternal}
                    activeSourceCount={availableSources.length}
                    lastUpdatedAt={feed.lastUpdatedAt}
                  />
                </>
              ) : (
                <div className="section-board">
                  {sectionOverviewCategories.map((category) => {
                    const allItems = audiencePosts.filter((post) => post.category === category);
                    const items = allItems.slice(0, 6);
                    const updatedAt = items[0]?.publishedAt;
                    return (
                      <section key={category} className="section-column">
                        <header>
                          <div>
                            <span>{sectionLabels[category]}</span>
                            <small>
                              全时段 {allItems.length} 条
                              {updatedAt ? ` · 更新 ${formatDate(updatedAt)}` : ""}
                            </small>
                          </div>
                          <Link
                            href={`/sections?category=${encodeURIComponent(category)}`}
                            onClick={(e) =>
                              handleWorkspaceLink(
                                e,
                                "sections",
                                `/sections?category=${encodeURIComponent(category)}`,
                                category,
                              )
                            }
                          >
                            查看更多
                            <ChevronRight size={14} aria-hidden="true" />
                          </Link>
                        </header>
                        {items.length ? (
                          items.map((post) => {
                            const urgency = getDeadlineUrgency(post, nowMs);
                            return (
                              <a
                                key={post.id}
                                href={post.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => openPostExternal(post)}
                              >
                                <strong>{post.title}</strong>
                                <span className="section-meta">
                                  <span>{post.source}</span>
                                  <time dateTime={post.publishedAt}>{formatPublishedDisplay(post)}</time>
                                  {urgency && urgency.tier !== "expired" && (
                                    <span className={`v2-inline-deadline tier-${urgency.tier}`}>
                                      {urgency.symbol} {urgency.label}
                                    </span>
                                  )}
                                </span>
                              </a>
                            );
                          })
                        ) : (
                          <p className="section-empty">暂无近期更新</p>
                        )}
                      </section>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {currentView === "ranking" && (
            <div className="v2-single-col">
              <div className="v2-page-head">
                <div>
                  <span className="v2-kicker">HOT TOPICS</span>
                  <h1>热点榜</h1>
                </div>
                <span className="v2-count-pill">{audienceDisplayName}模式 · 近 7 天官网浏览量</span>
              </div>
              <div className="ranking-filter" aria-label="排行分类筛选">
                {(["全部", ...sectionCategories] as const).map((category) => (
                  <button
                    type="button"
                    key={category}
                    className={rankingCategory === category ? "selected" : ""}
                    onClick={() => setRankingCategory(category)}
                  >
                    {category === "全部" ? "全部" : sectionLabels[category]}
                  </button>
                ))}
              </div>
              <section className="v2-date-group-card">
                {!feed.rankingAvailable || !rankedPosts.length ? (
                  <div className="v2-empty-card">
                    <CircleAlert size={24} aria-hidden="true" />
                    <strong>暂无可排行的官网浏览量</strong>
                    <p>只有官网公开浏览次数的近期通知才会进入排行；缺失计数不会按 0 补位。</p>
                  </div>
                ) : (
                  rankedPosts.map((post, index) => (
                    <PostRowItem
                      key={post.id}
                      post={post}
                      nowMs={nowMs}
                      rank={index + 1}
                      isFavorite={favoritePostIds.includes(post.id)}
                      isRead={readPostIds.includes(post.id)}
                      isReminded={remindedPostIds.includes(post.id)}
                      onToggleFavorite={() => toggleFavoritePost(post.id)}
                      onToggleRead={() => toggleReadPost(post.id)}
                      onToggleReminder={() => toggleReminderPost(post.id)}
                      onOpenDetail={() => openPostDetail(post)}
                      onOpenExternal={() => openPostExternal(post)}
                    />
                  ))
                )}
              </section>
            </div>
          )}

          {currentView === "events" && (
            <div className="v2-single-col">
              <div className="v2-page-head">
                <div>
                  <span className="v2-kicker">CAMPUS EVENTS</span>
                  <h1>校园活动</h1>
                </div>
                <Link
                  className="back-to-board"
                  href="/calendar"
                  onClick={(e) => handleWorkspaceLink(e, "calendar", "/calendar")}
                >
                  打开完整月历 ›
                </Link>
              </div>
              <section className="v2-date-group-card">
                {allMonthlyEvents.length ? (
                  allMonthlyEvents.map((post) => (
                    <PostRowItem
                      key={post.id}
                      post={post}
                      nowMs={nowMs}
                      isFavorite={favoritePostIds.includes(post.id)}
                      isRead={readPostIds.includes(post.id)}
                      isReminded={remindedPostIds.includes(post.id)}
                      onToggleFavorite={() => toggleFavoritePost(post.id)}
                      onToggleRead={() => toggleReadPost(post.id)}
                      onToggleReminder={() => toggleReminderPost(post.id)}
                      onOpenDetail={() => openPostDetail(post)}
                      onOpenExternal={() => openPostExternal(post)}
                    />
                  ))
                ) : (
                  <div className="v2-empty-card">
                    <CalendarDays size={24} aria-hidden="true" />
                    <strong>本月暂无可展示的活动</strong>
                    <p>仅展示带有明确活动开始时间的校园活动，普通讲座类通知可在全部动态中查看。</p>
                  </div>
                )}
              </section>
            </div>
          )}

          {currentView === "sites" && (
            <div className="v2-single-col">
              <div className="v2-page-head">
                <div>
                  <span className="v2-kicker">CAMPUS SITES</span>
                  <h1>校园网站导航</h1>
                </div>
                <span className="v2-count-pill">{filteredSites.length} 个入口</span>
              </div>
              <div className="site-search-row">
                <Search size={17} aria-hidden="true" />
                <input
                  aria-label="搜索校园网站"
                  placeholder="按网站名称或用途搜索"
                  value={siteQuery}
                  onChange={(event) => setSiteQuery(event.target.value)}
                />
                {siteCapability && (
                  <button type="button" onClick={() => setSiteCapability("")}>
                    用途：{siteCapability}
                    <X size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
              <div className="site-filter-row">
                <button
                  type="button"
                  className={siteCategory === "全部" ? "selected" : ""}
                  onClick={() => setSiteCategory("全部")}
                >
                  全部
                </button>
                <button
                  type="button"
                  className={siteCategory === "收藏" ? "selected" : ""}
                  onClick={() => setSiteCategory("收藏")}
                >
                  <Star
                    size={13}
                    fill={siteCategory === "收藏" ? "currentColor" : "none"}
                    aria-hidden="true"
                  />
                  我的收藏
                  {preferences.favoriteSiteIds.length > 0
                    ? ` (${preferences.favoriteSiteIds.length})`
                    : ""}
                </button>
                {sectionCategories.map((category) => (
                  <button
                    type="button"
                    key={category}
                    className={siteCategory === category ? "selected" : ""}
                    onClick={() => setSiteCategory(category)}
                  >
                    {sectionLabels[category]}
                  </button>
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
              {filteredSites.length ? (
                <div className="site-directory-grid">
                  {[...filteredSites]
                    .sort(
                      (a, b) =>
                        Number(preferences.favoriteSiteIds.includes(b.id)) -
                          Number(preferences.favoriteSiteIds.includes(a.id)) ||
                        Number(b.isHot) - Number(a.isHot),
                    )
                    .map((site) => (
                      <SiteCard
                        key={site.id}
                        site={site}
                        favorite={preferences.favoriteSiteIds.includes(site.id)}
                        onFavorite={() => toggleFavoriteSite(site.id)}
                        onReport={() => setReportSite(site)}
                        onCapability={(value) => setSiteCapability(value)}
                      />
                    ))}
                </div>
              ) : (
                <div className="v2-empty-card">
                  <CircleAlert size={24} aria-hidden="true" />
                  <strong>
                    {siteCategory === "收藏" ? "还没有收藏的校园网站" : "没有匹配的校园网站"}
                  </strong>
                  <p>
                    {siteCategory === "收藏"
                      ? "在常用网站卡片右上角点击星标，即可把常用入口集中到这里。"
                      : "请更换名称、用途或类别筛选。"}
                  </p>
                </div>
              )}
            </div>
          )}

          {currentView === "favorites" && (
            <div className="v2-single-col">
              <div className="v2-page-head">
                <div>
                  <span className="v2-kicker">FAVORITES</span>
                  <h1>我的收藏</h1>
                </div>
                <span className="v2-count-pill">
                  {favoritePosts.length + favoriteSites.length} 项收藏
                </span>
              </div>
              <div className="favorites-tabs" role="tablist" aria-label="收藏类型">
                <button
                  type="button"
                  id="favorite-posts-tab"
                  role="tab"
                  aria-selected={favoriteTab === "posts"}
                  aria-controls="favorite-posts-panel"
                  tabIndex={favoriteTab === "posts" ? 0 : -1}
                  onClick={() => setFavoriteTab("posts")}
                  onKeyDown={(event) => {
                    if (["ArrowLeft", "ArrowRight", "End"].includes(event.key)) {
                      event.preventDefault();
                      setFavoriteTab("sites");
                      document.getElementById("favorite-sites-tab")?.focus();
                    } else if (event.key === "Home") {
                      event.preventDefault();
                      setFavoriteTab("posts");
                      document.getElementById("favorite-posts-tab")?.focus();
                    }
                  }}
                >
                  通知 <span>{favoritePosts.length}</span>
                </button>
                <button
                  type="button"
                  id="favorite-sites-tab"
                  role="tab"
                  aria-selected={favoriteTab === "sites"}
                  aria-controls="favorite-sites-panel"
                  tabIndex={favoriteTab === "sites" ? 0 : -1}
                  onClick={() => setFavoriteTab("sites")}
                  onKeyDown={(event) => {
                    if (["ArrowLeft", "ArrowRight", "Home"].includes(event.key)) {
                      event.preventDefault();
                      setFavoriteTab("posts");
                      document.getElementById("favorite-posts-tab")?.focus();
                    } else if (event.key === "End") {
                      event.preventDefault();
                      setFavoriteTab("sites");
                      document.getElementById("favorite-sites-tab")?.focus();
                    }
                  }}
                >
                  校园网站 <span>{favoriteSites.length}</span>
                </button>
              </div>
              {favoriteTab === "posts" ? (
                <section id="favorite-posts-panel" role="tabpanel" aria-labelledby="favorite-posts-tab">
                  <GroupedFeed
                    posts={favoritePosts}
                    nowMs={nowMs}
                    favoritePostIds={favoritePostIds}
                    readPostIds={readPostIds}
                    remindedPostIds={remindedPostIds}
                    onToggleFavorite={toggleFavoritePost}
                    onToggleRead={toggleReadPost}
                    onToggleReminder={toggleReminderPost}
                    onOpenDetail={openPostDetail}
                    onOpenExternal={openPostExternal}
                    activeSourceCount={availableSources.length}
                    lastUpdatedAt={feed.lastUpdatedAt}
                    emptyTitle="暂无收藏的通知"
                    emptyDetail="点击通知右侧的星标，就能在这里集中查看。"
                  />
                </section>
              ) : (
                <section id="favorite-sites-panel" role="tabpanel" aria-labelledby="favorite-sites-tab">
                  {favoriteSites.length ? (
                    <div className="site-directory-grid">
                      {favoriteSites.map((site) => (
                        <SiteCard
                          key={site.id}
                          site={site}
                          favorite
                          onFavorite={() => toggleFavoriteSite(site.id)}
                          onReport={() => setReportSite(site)}
                          onCapability={(value) => {
                            setSiteCapability(value);
                            setSiteQuery("");
                            setSiteCategory("全部");
                            navigateWorkspace("sites", "/sites");
                          }}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="v2-empty-card">
                      <Star size={24} aria-hidden="true" />
                      <strong>暂无收藏的校园网站</strong>
                      <p>点击校园网站卡片右上角的星标，即可保存常用入口。</p>
                    </div>
                  )}
                </section>
              )}
            </div>
          )}
        </main>

        <footer className="workspace-footer">
          <span>万事屋 2.0 · 四川大学公开信息聚合</span>
          <span>请以官方原网站为准 · 偏好与已读仅保存在当前设备</span>
        </footer>
      </div>

      {/* Mobile A Strictly 4-Item Bottom Navigation Bar */}
      <nav className="mobile-bottom-nav v2-bottom-nav" aria-label="手机端底部导航">
        {mobileBottomNavigation.map((item) => {
          const Icon = item.icon;
          const isCurrent =
            item.view === "featured"
              ? currentView === "featured"
              : currentView === item.view;
          return (
            <Link
              key={item.view}
              href={item.href}
              aria-current={isCurrent ? "page" : undefined}
              onClick={(e) => handleWorkspaceLink(e, item.view, item.href)}
            >
              <Icon size={20} aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Mobile Search Overlay */}
      {mobileSearchOpen && (
        <div
          className="v2-sheet-layer"
          role="dialog"
          aria-modal="true"
          aria-label="站内搜索"
        >
          <button
            type="button"
            tabIndex={-1}
            className="v2-sheet-backdrop"
            aria-label="关闭搜索"
            onClick={() => setMobileSearchOpen(false)}
          />
          <section ref={searchSheet} className="v2-mobile-search-sheet">
            <form className="global-search" onSubmit={submitSearch}>
              <Search size={16} aria-hidden="true" />
              <input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveSearchIndex(-1);
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder="搜索校园网站或动态，精确网站名可直达"
                aria-label="移动端搜索"
                role="combobox"
                aria-expanded={Boolean(query.trim())}
                aria-controls="mobile-search-results"
                aria-activedescendant={activeSearchIndex >= 0 ? `mobile-result-${activeSearchIndex}` : undefined}
              />
              {query && (
                <button type="button" aria-label="清空搜索词" onClick={() => {
                  setQuery("");
                  setActiveSearchIndex(-1);
                  searchSheet.current?.querySelector("input")?.focus();
                }}>
                  <X size={16} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                className="v2-sheet-cancel"
                onClick={() => setMobileSearchOpen(false)}
              >
                取消
              </button>
            </form>
            {query.trim() ? (
              <div className="v2-mobile-search-results" role="listbox" id="mobile-search-results" aria-label="搜索结果">
                <section>
                  <h3>校园网站 ({siteResults.length})</h3>
                  {siteResults.length ? (
                    siteResults.map((site, index) => (
                      <a
                        key={site.id}
                        href={site.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={activeSearchIndex === index ? "active-result" : undefined}
                        role="option"
                        id={`mobile-result-${index}`}
                        aria-selected={activeSearchIndex === index}
                      >
                        <strong>{site.name}</strong>
                        <small>{site.description}</small>
                      </a>
                    ))
                  ) : (
                    <p className="v2-me-empty">无匹配网站</p>
                  )}
                </section>
                <section>
                  <h3>校园通知 ({postResults.length})</h3>
                  {postResults.length ? (
                    postResults.map((post, index) => (
                      <a
                        key={post.id}
                        href={post.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={
                          activeSearchIndex === siteResults.length + index
                            ? "active-result"
                            : undefined
                        }
                        role="option"
                        id={`mobile-result-${siteResults.length + index}`}
                        aria-selected={activeSearchIndex === siteResults.length + index}
                        onClick={() => openPostExternal(post)}
                      >
                        <strong>{post.title}</strong>
                        <small>
                          {post.source} · {formatPublishedDisplay(post)}
                        </small>
                      </a>
                    ))
                  ) : (
                    <p className="v2-me-empty">无匹配通知</p>
                  )}
                </section>
              </div>
            ) : (
              <p className="v2-mobile-search-hint">
                输入精确网站名（如「图书馆」「教务处」）按 Enter 可直接打开官网。
              </p>
            )}
          </section>
        </div>
      )}

      {/* Mobile Bottom Filter Drawer */}
      {mobileFilterOpen && (
        <div
          className="v2-sheet-layer bottom"
          role="dialog"
          aria-modal="true"
          aria-labelledby="v2-mobile-filter-title"
        >
          <button
            type="button"
            tabIndex={-1}
            className="v2-sheet-backdrop"
            aria-label="关闭筛选抽屉"
            onClick={() => setMobileFilterOpen(false)}
          />
          <section ref={filterSheet} className="v2-bottom-sheet">
            <header className="v2-bottom-sheet-head">
              <h2 id="v2-mobile-filter-title">筛选通知（保留全部 {availableSources.length} 个官方来源）</h2>
              <button
                type="button"
                className="v2-icon-btn"
                aria-label="关闭筛选"
                onClick={() => setMobileFilterOpen(false)}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </header>

            <div className="v2-bottom-sheet-body">
              {availableTopics.length > 0 && (
                <div className="v2-popover-section">
                  <span className="v2-popover-label">主题（{availableTopics.length} 项）</span>
                  <div className="v2-chip-row">
                    <button
                      type="button"
                      className={`v2-chip-option${!topicFilter ? " selected" : ""}`}
                      onClick={() => setTopicFilter("")}
                    >
                      全部主题
                    </button>
                    {availableTopics.map((topic) => (
                      <button
                        key={topic}
                        type="button"
                        className={`v2-chip-option${topicFilter === topic ? " selected" : ""}`}
                        onClick={() => setTopicFilter(topicFilter === topic ? "" : topic)}
                      >
                        {topic}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="v2-popover-section">
                <span className="v2-popover-label" id="v2-mobile-source-title">官方来源（{availableSources.length} 源）</span>
                <div className="v2-source-chip-grid" role="group" aria-labelledby="v2-mobile-source-title">
                  <button
                    type="button"
                    className={`v2-chip-option${sourceFilter === "all" ? " selected" : ""}`}
                    aria-pressed={sourceFilter === "all"}
                    onClick={() => setSourceFilter("all")}
                  >
                    全部来源 ({availableSources.length})
                  </button>
                  {availableSources.map((source) => {
                    const { id, shortName: name } = source;
                    const health = evaluateSourceHealth(source, nowMs);
                    return (
                      <button
                        key={id}
                        type="button"
                        className={`v2-chip-option${sourceFilter === id ? " selected" : ""}`}
                        aria-pressed={sourceFilter === id}
                        title={`${name}：${health.label}（${health.detail}）`}
                        onClick={() => setSourceFilter(id)}
                      >
                        <i className={`mini-health-dot ${health.status}`} aria-hidden="true" />
                        {name}
                      </button>
                    );
                  })}
                </div>
                <div className="v2-source-legend" aria-label="来源同步状态图例">
                  <span>
                    <i className="mini-health-dot ok" aria-hidden="true" />
                    正常（24h 内同步）
                  </span>
                  <span>
                    <i className="mini-health-dot stale" aria-hidden="true" />
                    超 24h 待更新
                  </span>
                  <span>
                    <i className="mini-health-dot error" aria-hidden="true" />
                    同步异常（连败）
                  </span>
                </div>
              </div>

              <div className="v2-popover-section">
                <span className="v2-popover-label">板块与内容类型</span>
                <div className="v2-chip-row">
                  {(
                    [
                      ["all", "通知与活动"],
                      ["notice", "只看通知"],
                      ["event", "只看活动"],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`v2-chip-option${contentFilter === val ? " selected" : ""}`}
                      onClick={() => setContentFilter(val)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="v2-chip-row" style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className={`v2-chip-option${timelineCategory === "全部" ? " selected" : ""}`}
                    onClick={() => setTimelineCategory("全部")}
                  >
                    全部板块
                  </button>
                  {sectionCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`v2-chip-option${timelineCategory === cat ? " selected" : ""}`}
                      onClick={() => setTimelineCategory(cat)}
                    >
                      {sectionLabels[cat]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="v2-popover-section">
                <span className="v2-popover-label">发布时间与阅读状态</span>
                <div className="v2-chip-row">
                  {(
                    [
                      ["7", "近 7 天"],
                      ["30", "近 30 天"],
                      ["90", "近 90 天"],
                      ["all", "全部时间"],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`v2-chip-option${activeTimeRange === val ? " selected" : ""}`}
                      onClick={() => setSelectedRange(val)}
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`v2-chip-option${unreadOnly ? " selected" : ""}`}
                    aria-pressed={unreadOnly}
                    onClick={() => setUnreadOnly((v) => !v)}
                  >
                    仅看未读
                  </button>
                </div>
              </div>
            </div>

            <footer className="v2-bottom-sheet-foot">
              <button type="button" className="v2-secondary-btn" onClick={resetFilters}>
                重置
              </button>
              <button
                type="button"
                className="primary-button"
                aria-label={currentView === "featured" ? `查看结果（${featuredSummary}）` : undefined}
                onClick={() => setMobileFilterOpen(false)}
              >
                {currentView === "featured" ? (
                  <>
                    查看结果
                    <small>{featuredSummary}</small>
                  </>
                ) : `查看结果（${scopedPosts.length} 条）`}
              </button>
            </footer>
          </section>
        </div>
      )}

      {/* Mobile More Menu Drawer (direct access to all routes) */}
      {moreMenuOpen && (
        <div
          className="v2-sheet-layer bottom"
          role="dialog"
          aria-modal="true"
          aria-labelledby="v2-more-menu-title"
        >
          <button
            type="button"
            tabIndex={-1}
            className="v2-sheet-backdrop"
            aria-label="关闭菜单"
            onClick={() => setMoreMenuOpen(false)}
          />
          <section ref={menuSheet} className="v2-bottom-sheet">
            <header className="v2-bottom-sheet-head">
              <h2 id="v2-more-menu-title">更多栏目</h2>
              <button
                type="button"
                className="v2-icon-btn"
                aria-label="关闭菜单"
                onClick={() => setMoreMenuOpen(false)}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </header>
            <nav className="v2-more-menu-links" aria-label="更多页面入口">
              <Link
                href="/timeline"
                onClick={(e) => handleWorkspaceLink(e, "timeline", "/timeline")}
              >
                <LayoutList size={18} aria-hidden="true" />
                <span>全部动态</span>
                <ChevronRight size={16} aria-hidden="true" />
              </Link>
              <Link
                href="/sections"
                onClick={(e) => handleWorkspaceLink(e, "sections", "/sections")}
              >
                <FolderKanban size={18} aria-hidden="true" />
                <span>分板块浏览</span>
                <ChevronRight size={16} aria-hidden="true" />
              </Link>
              <Link
                href="/ranking"
                onClick={(e) => handleWorkspaceLink(e, "ranking", "/ranking")}
              >
                <Trophy size={18} aria-hidden="true" />
                <span>热点榜</span>
                <ChevronRight size={16} aria-hidden="true" />
              </Link>
              <Link
                href="/favorites"
                onClick={(e) => handleWorkspaceLink(e, "favorites", "/favorites")}
              >
                <Star size={18} aria-hidden="true" />
                <span>我的收藏</span>
                <ChevronRight size={16} aria-hidden="true" />
              </Link>
              <Link
                href="/events"
                onClick={(e) => handleWorkspaceLink(e, "events", "/events")}
              >
                <CalendarDays size={18} aria-hidden="true" />
                <span>校园活动</span>
                <ChevronRight size={16} aria-hidden="true" />
              </Link>
              <Link
                href="/feedback"
                onClick={(e) => handleWorkspaceLink(e, "feedback", "/feedback")}
              >
                <MessageSquare size={18} aria-hidden="true" />
                <span>反馈与建议</span>
                <ChevronRight size={16} aria-hidden="true" />
              </Link>
            </nav>
            <p className="v2-more-menu-note">
              同步状态：{syncStatusText}
            </p>
          </section>
        </div>
      )}

      {deadlinesOpen && (
        <div className="v2-sheet-layer v2-deadline-overview" inert={Boolean(detailPost)}>
          <button
            type="button"
            className="v2-sheet-backdrop"
            tabIndex={-1}
            aria-hidden="true"
            onClick={() => setDeadlinesOpen(false)}
          />
          <section
            className="v2-deadline-panel"
            ref={deadlinePanel}
            role="dialog"
            aria-modal="true"
            aria-labelledby="deadline-overview-title"
          >
            <header className="v2-rail-deadlines-head">
              <h2 id="deadline-overview-title">即将截止</h2>
              <small>未来 14 天 · 共 {upcomingDeadlines.length} 条</small>
              <button
                type="button"
                className="v2-icon-btn"
                aria-label="关闭截止总览"
                onClick={() => setDeadlinesOpen(false)}
              >
                <X size={20} aria-hidden="true" />
              </button>
              <Link href="/calendar" onClick={(e) => handleWorkspaceLink(e, "calendar", "/calendar")}>
                前往日历页查看完整日程
              </Link>
            </header>
            <DeadlineList
              posts={upcomingDeadlines}
              nowMs={nowMs}
              remindedPostIds={remindedPostIds}
              onToggleReminder={toggleReminderPost}
              onOpenDetail={openPostDetail}
              onOpenExternal={openPostExternal}
            />
          </section>
        </div>
      )}

      {/* Notice Reading / Detail Drawer */}
      <PostDetailDrawer
        returnTarget={detailReturnTarget}
        post={detailPost}
        nowMs={nowMs}
        isFavorite={detailPost ? favoritePostIds.includes(detailPost.id) : false}
        isRead={detailPost ? readPostIds.includes(detailPost.id) : false}
        isReminded={detailPost ? remindedPostIds.includes(detailPost.id) : false}
        onToggleFavorite={toggleFavoritePost}
        onToggleRead={toggleReadPost}
        onToggleReminder={toggleReminderPost}
        onOpenExternal={openPostExternal}
        onClose={() => setDetailPost(null)}
      />

      {ready && !preferences.onboardingComplete && <IdentityGate choose={chooseAudience} />}
      {reportSite && <LinkReportDialog site={reportSite} onClose={() => setReportSite(null)} />}
    </div>
  );
}
