"use client";

import { useMemo, useState, type KeyboardEvent, type MouseEvent } from "react";
import Link from "next/link";
import {
  Bell,
  BellRing,
  CalendarClock,
  CalendarDays,
  CheckCheck,
  ChevronRight,
  CircleAlert,
  ExternalLink,
  FolderKanban,
  LayoutList,
  MapPin,
  MessageSquare,
  RefreshCw,
  Star,
  Trash2,
  Trophy,
  University,
} from "lucide-react";
import type { Audience, Post, PublicSource } from "@/types";
import { ColorThemeSwitch } from "./color-theme-switch";
import { MiniCalendar } from "./mini-calendar";
import {
  analyzeDeadline,
  evaluateSourceHealth,
  eventIntersectsShanghaiDate,
  formatAudienceLabel,
  formatEventSchedule,
  formatPublishedDisplay,
  formatRelativeTimeSafe,
  getDeadlineUrgency,
  isEventOngoingOrUpcoming,
  selectConfirmedDeadlines,
} from "@/lib/schedule";

export type CalendarTab = "deadlines" | "events" | "reminders";

const CALENDAR_TAB_ORDER: readonly CalendarTab[] = ["deadlines", "events", "reminders"];

function UnavailableReminders({ ids, remove }: { ids: string[]; remove: (id: string) => void }) {
  if (!ids.length) return null;
  return (
    <ul className="v2-me-item-list" aria-label="暂未加载的本地提醒">
      {ids.map((id) => (
        <li key={id}>
          <div className="v2-me-item-copy">
            <strong>暂未加载这条提醒的截止信息</strong>
            <small>通知编号 {id}</small>
          </div>
          <button type="button" className="v2-text-action danger" onClick={() => remove(id)}>移除</button>
        </li>
      ))}
    </ul>
  );
}

export function CalendarView({
  posts,
  remindedDeadlines,
  missingReminderIds,
  audience,
  filterSummary,
  onResetFilters,
  onNavigateTimeline,
  allPostsCount,
  nowMs,
  remindedPostIds,
  initialTab = "deadlines",
  onToggleReminder,
  onOpenPost,
  onOpenExternal,
  audienceLabel,
}: {
  posts: Post[];
  remindedDeadlines: Post[];
  missingReminderIds: string[];
  audience: Audience;
  filterSummary: string;
  onResetFilters: () => void;
  onNavigateTimeline: (event: MouseEvent<HTMLAnchorElement>) => void;
  allPostsCount: number;
  nowMs: number;
  remindedPostIds: string[];
  initialTab?: CalendarTab;
  onToggleReminder: (id: string) => void;
  onOpenPost: (post: Post) => void;
  onOpenExternal: (post: Post) => void;
  audienceLabel: string;
}) {
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<CalendarTab>(initialTab);
  const [syncedInitialTab, setSyncedInitialTab] = useState<CalendarTab>(initialTab);
  if (syncedInitialTab !== initialTab) {
    setSyncedInitialTab(initialTab);
    setActiveTab(initialTab);
  }

  function handleCalendarTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, current: CalendarTab) {
    const idx = CALENDAR_TAB_ORDER.indexOf(current);
    let next: CalendarTab | null = null;
    if (event.key === "ArrowRight") next = CALENDAR_TAB_ORDER[(idx + 1) % CALENDAR_TAB_ORDER.length];
    else if (event.key === "ArrowLeft") next = CALENDAR_TAB_ORDER[(idx - 1 + CALENDAR_TAB_ORDER.length) % CALENDAR_TAB_ORDER.length];
    else if (event.key === "Home") next = CALENDAR_TAB_ORDER[0];
    else if (event.key === "End") next = CALENDAR_TAB_ORDER[CALENDAR_TAB_ORDER.length - 1];
    if (!next) return;
    event.preventDefault();
    setActiveTab(next);
    document.getElementById(`calendar-${next}-tab`)?.focus();
  }

  const allConfirmedDeadlines = useMemo(
    () => selectConfirmedDeadlines(posts, nowMs, 0),
    [posts, nowMs],
  );
  const upcoming14Deadlines = useMemo(
    () => selectConfirmedDeadlines(posts, nowMs, 14),
    [posts, nowMs],
  );
  // Strictly contentKind === "event" with valid eventStartAt
  const allEvents = useMemo(
    () =>
      posts
        .filter((p) => p.status === "published" && p.contentKind === "event" && p.eventStartAt && Number.isFinite(Date.parse(p.eventStartAt)))
        .sort((a, b) => Date.parse(a.eventStartAt!) - Date.parse(b.eventStartAt!)),
    [posts],
  );

  const upcomingEvents = useMemo(
    () => allEvents.filter((p) => isEventOngoingOrUpcoming(p, nowMs)),
    [allEvents, nowMs],
  );

  const selectedDayDeadlines = useMemo(() => {
    if (!selectedDateKey) return [];
    return posts
      .filter((p) => {
        const a = analyzeDeadline(p);
        return a?.calendarDateKey === selectedDateKey;
      })
      .sort((a, b) => Date.parse(a.deadlineAt!) - Date.parse(b.deadlineAt!));
  }, [posts, selectedDateKey]);

  const selectedDayEvents = useMemo(() => {
    if (!selectedDateKey) return [];
    return allEvents.filter((p) => eventIntersectsShanghaiDate(p, selectedDateKey));
  }, [allEvents, selectedDateKey]);

  const displayedDeadlines = selectedDateKey ? selectedDayDeadlines : allConfirmedDeadlines;
  const displayedEvents = selectedDateKey ? selectedDayEvents : upcomingEvents;
  const otherTab = activeTab === "deadlines" ? "events" : "deadlines";
  const otherCount = otherTab === "events" ? displayedEvents.length : displayedDeadlines.length;
  const otherLabel = otherTab === "events" ? "校园活动" : "截止事项";
  const currentLabel = activeTab === "events" ? "校园活动" : "截止事项";
  const emptySchedule = (
    <div className="v2-empty-card" role="status">
      <CircleAlert size={22} aria-hidden="true" />
      {selectedDateKey && otherCount > 0 ? (
        <>
          <strong>{selectedDateKey.slice(5).replace("-", "/")} 暂无{currentLabel}，当天另有 {otherCount} 项{otherLabel}</strong>
          <button type="button" className="v2-empty-action-btn primary" onClick={() => {
            setActiveTab(otherTab);
            document.getElementById(`calendar-${otherTab}-tab`)?.focus();
          }}>查看{otherLabel}</button>
        </>
      ) : (
        <>
          <strong>{selectedDateKey ? "当前筛选下暂无已收录日程" : `当前筛选下暂无近期${currentLabel}`}</strong>
          <p>仅显示当前已加载的 {allPostsCount} 条通知中的日程，未标示不代表当天无校内安排</p>
          <div className="v2-empty-actions">
            {selectedDateKey && (
              <button type="button" className="v2-empty-action-btn primary" onClick={() => setSelectedDateKey(null)}>清除日期筛选</button>
            )}
            <Link href="/timeline" className="v2-empty-action-btn" onClick={onNavigateTimeline}>查看全部动态</Link>
          </div>
        </>
      )}
    </div>
  );

  return (
    <div className="v2-calendar-page">
      <div className="v2-page-head">
        <div>
          <span className="v2-kicker">CALENDAR &amp; DEADLINES</span>
          <h1>校园日历</h1>
          <p className="v2-page-sub">
            {audienceLabel}视角 · 报名资格请以官网原文为准。
          </p>
        </div>
        <div className="v2-stat-pills">
          <span>
            <CalendarClock size={14} aria-hidden="true" />
            14天截止 <strong>{upcoming14Deadlines.length}</strong>
          </span>
          <span>
            <CalendarDays size={14} aria-hidden="true" />
            近期活动 <strong>{upcomingEvents.length}</strong>
          </span>
          <span>
            <BellRing size={14} aria-hidden="true" />
            已设提醒 <strong>{remindedPostIds.length}</strong>
          </span>
        </div>
      </div>

      {filterSummary && (
        <div className="v2-date-filter-banner">
          <span>当前筛选 · {filterSummary}</span>
          <button type="button" onClick={onResetFilters}>重置筛选</button>
        </div>
      )}
      <div className="v2-calendar-layout">
        <div className="v2-calendar-left">
          <MiniCalendar
            posts={posts}
            nowMs={nowMs}
            selectedDateKey={selectedDateKey}
            onSelectDate={setSelectedDateKey}
            onOpenPost={onOpenPost}
            totalLoadedCount={allPostsCount}
            compact={false}
          />
        </div>

        <div className="v2-calendar-right">
          <div className="v2-tabs" role="tablist" aria-label="日历事项分类">
            <button
              id="calendar-deadlines-tab"
              type="button"
              role="tab"
              aria-selected={activeTab === "deadlines"}
              tabIndex={activeTab === "deadlines" ? 0 : -1}
              className={activeTab === "deadlines" ? "active" : ""}
              onClick={() => setActiveTab("deadlines")}
              onKeyDown={(e) => handleCalendarTabKeyDown(e, "deadlines")}
            >
              <CalendarClock size={15} aria-hidden="true" />
              截止事项
              <span className="v2-tab-count">{displayedDeadlines.length}</span>
            </button>
            <button
              id="calendar-events-tab"
              type="button"
              role="tab"
              aria-selected={activeTab === "events"}
              tabIndex={activeTab === "events" ? 0 : -1}
              className={activeTab === "events" ? "active" : ""}
              onClick={() => setActiveTab("events")}
              onKeyDown={(e) => handleCalendarTabKeyDown(e, "events")}
            >
              <CalendarDays size={15} aria-hidden="true" />
              校园活动
              <span className="v2-tab-count">{displayedEvents.length}</span>
            </button>
            <button
              id="calendar-reminders-tab"
              type="button"
              role="tab"
              aria-selected={activeTab === "reminders"}
              tabIndex={activeTab === "reminders" ? 0 : -1}
              className={activeTab === "reminders" ? "active" : ""}
              onClick={() => setActiveTab("reminders")}
              onKeyDown={(e) => handleCalendarTabKeyDown(e, "reminders")}
            >
              <BellRing size={15} aria-hidden="true" />
              本地提醒
              <span className="v2-tab-count">{remindedPostIds.length}</span>
            </button>
          </div>

          {!selectedDateKey && activeTab === "deadlines" && (
            <p className="v2-page-sub">全部未截止 {allConfirmedDeadlines.length} 项 · 其中 14 天内 {upcoming14Deadlines.length} 项</p>
          )}
          {selectedDateKey && activeTab !== "reminders" && (
            <div className="v2-date-filter-banner" role="status" aria-live="polite">
              <span>
                正在查看 <strong>{selectedDateKey}</strong> 当天的
                {activeTab === "deadlines" ? "截止事项" : "校园活动"}
              </span>
              <button type="button" onClick={() => setSelectedDateKey(null)}>
                查看全部日程
              </button>
            </div>
          )}

          {activeTab === "deadlines" && (
            <section className="v2-schedule-list" aria-label="已确认截止事项">
              {displayedDeadlines.length > 0 ? (
                displayedDeadlines.map((post) => {
                  const urgency = getDeadlineUrgency(post, nowMs);
                  if (!urgency) return null;
                  const reminded = remindedPostIds.includes(post.id);
                  return (
                    <article
                      key={post.id}
                      className={`v2-deadline-card tier-${urgency.tier}`}
                    >
                      <div className="v2-deadline-card-top">
                        <span className={`v2-urgency-badge tier-${urgency.tier}`}>
                          {urgency.symbol} {urgency.label}
                        </span>
                        <span className="v2-deadline-exact">
                          {urgency.analyzed.displayWithSuffix}
                        </span>
                      </div>
                      <div className="v2-deadline-card-title-row">
                        <a
                          href={post.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => onOpenExternal(post)}
                        >
                          <h3>{post.title}</h3>
                        </a>
                      </div>
                      <div className="v2-deadline-card-foot">
                        <span className="v2-deadline-source">
                          {post.source} · {formatAudienceLabel(post.audience)}
                        </span>
                        <div className="v2-deadline-card-btns">
                          <button
                            type="button"
                            className="v2-text-action"
                            onClick={() => onOpenPost(post)}
                          >
                            详情
                          </button>
                          {urgency.tier !== "expired" && (
                            <button
                              type="button"
                              className={`v2-bell-btn${reminded ? " active" : ""}`}
                              aria-label={reminded ? `取消提醒：${post.title}` : `开启截止提醒：${post.title}`}
                              aria-pressed={reminded}
                              onClick={() => onToggleReminder(post.id)}
                            >
                              {reminded ? <BellRing size={15} aria-hidden="true" /> : <Bell size={15} aria-hidden="true" />}
                              <span>{reminded ? "已提醒" : "提醒"}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })
              ) : (
                emptySchedule
              )}
            </section>
          )}

          {activeTab === "events" && (
            <section className="v2-schedule-list" aria-label="校园活动日程">
              {displayedEvents.length > 0 ? (
                displayedEvents.map((post) => (
                  <article key={post.id} className="v2-event-card">
                    <div className="v2-event-card-top">
                      <span className="v2-event-time-badge">
                        <CalendarDays size={13} aria-hidden="true" />
                        {formatEventSchedule(post, nowMs)}
                      </span>
                      <span className="v2-audience-chip">{formatAudienceLabel(post.audience)}</span>
                    </div>
                    <a
                      href={post.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onOpenExternal(post)}
                    >
                      <h3>{post.title}</h3>
                    </a>
                    <div className="v2-event-card-foot">
                      <span>
                        {post.eventLocation ? (
                          <>
                            <MapPin size={13} aria-hidden="true" /> {post.eventLocation} ·{" "}
                          </>
                        ) : null}
                        {post.source}
                      </span>
                      <button type="button" className="v2-text-action" onClick={() => onOpenPost(post)}>
                        详情
                      </button>
                    </div>
                  </article>
                ))
              ) : (
                emptySchedule
              )}
            </section>
          )}

          {activeTab === "reminders" && (
            <section className="v2-schedule-list" aria-label="我的本地截止提醒">
              {remindedPostIds.length > 0 ? (
                remindedDeadlines.map((post) => {
                  const urgency = getDeadlineUrgency(post, nowMs);
                  const isCrossAudience = audience !== "all" && !post.audience.includes("all") && !post.audience.includes(audience);
                  return (
                    <article
                      key={post.id}
                      className={`v2-deadline-card tier-${urgency?.tier ?? "normal"}`}
                    >
                      <div className="v2-deadline-card-top">
                        <span className={`v2-urgency-badge tier-${urgency?.tier ?? "normal"}`}>
                          {urgency ? `${urgency.symbol} ${urgency.label}` : "截止提醒"}
                        </span>
                        <span className="v2-deadline-exact">
                          {urgency?.analyzed.displayWithSuffix}
                        </span>
                      </div>
                      <a
                        href={post.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => onOpenExternal(post)}
                      >
                        <h3>{post.title}</h3>
                      </a>
                      <div className="v2-deadline-card-foot">
                        <span className="v2-deadline-source">
                          {post.source} · {formatAudienceLabel(post.audience)}
                          {isCrossAudience ? " · 跨身份保留" : ""}
                        </span>
                        <div className="v2-deadline-card-btns">
                          <button
                            type="button"
                            className="v2-text-action"
                            onClick={() => onOpenPost(post)}
                          >
                            详情
                          </button>
                          <button
                            type="button"
                            className="v2-bell-btn active"
                            aria-pressed={true}
                            onClick={() => onToggleReminder(post.id)}
                          >
                            <BellRing size={14} aria-hidden="true" />
                            <span>取消提醒</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })
              ) : (
                <div className="v2-empty-card">
                  <Bell size={22} aria-hidden="true" />
                  <strong>还没有开启本地截止提醒</strong>
                  <p>在截止卡片、日历或通知详情中点击「提醒」按钮，即可在本设备集中跟踪倒计时（纯本地存储，不上传数据）。</p>
                </div>
              )}
              <UnavailableReminders ids={missingReminderIds} remove={onToggleReminder} />
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

export function MeView({
  audience,
  onChooseAudience,
  favoritePostsCount,
  favoriteSitesCount,
  readPosts,
  remindedPosts,
  missingReminderIds,
  sources,
  lastUpdatedAt,
  feedSource,
  nowMs,
  onClearRead,
  onToggleReminder,
  onOpenPost,
  onOpenExternal,
  onNavigate,
}: {
  audience: Audience;
  onChooseAudience: (aud: Audience) => void;
  favoritePostsCount: number;
  favoriteSitesCount: number;
  readPosts: Post[];
  remindedPosts: Post[];
  missingReminderIds: string[];
  sources: PublicSource[];
  lastUpdatedAt: string;
  feedSource: string;
  nowMs: number;
  onClearRead: () => void;
  onToggleReminder: (id: string) => void;
  onOpenPost: (post: Post) => void;
  onOpenExternal: (post: Post) => void;
  onNavigate: (
    event: MouseEvent<HTMLAnchorElement>,
    view: "timeline" | "sections" | "ranking" | "favorites" | "events" | "calendar" | "sites" | "feedback",
    href: string,
  ) => void;
}) {
  return (
    <div className="v2-me-page">
      <div className="v2-page-head">
        <div>
          <span className="v2-kicker">MY WORKSPACE</span>
          <h1>我的与设置</h1>
          <p className="v2-page-sub">
            所有身份、收藏、已读状态与截止提醒均仅保存在当前设备，零账号、零上传。
          </p>
        </div>
      </div>

      <div className="v2-me-stats">
        <Link
          href="/favorites"
          className="v2-me-stat-card"
          onClick={(e) => onNavigate(e, "favorites", "/favorites")}
        >
          <Star size={18} aria-hidden="true" />
          <strong>{favoritePostsCount + favoriteSitesCount}</strong>
          <span>我的收藏（通知 {favoritePostsCount} · 网站 {favoriteSitesCount}）</span>
        </Link>
        <Link
          href="/calendar?tab=reminders"
          className="v2-me-stat-card"
          onClick={(e) => onNavigate(e, "calendar", "/calendar?tab=reminders")}
        >
          <BellRing size={18} aria-hidden="true" />
          <strong>{remindedPosts.length + missingReminderIds.length}</strong>
          <span>本地截止提醒</span>
        </Link>
        <div className="v2-me-stat-card static">
          <CheckCheck size={18} aria-hidden="true" />
          <strong>{readPosts.length}</strong>
          <span>已读通知记录</span>
        </div>
      </div>

      <div className="v2-me-grid">
        <section className="v2-me-card" aria-label="身份与显示偏好">
          <h2>身份与外观</h2>
          <div className="v2-me-setting-row">
            <div>
              <strong>我的身份视角</strong>
              <small>按确切适用标签筛选通知，未知/未注明适用性的通知仅在「全部」中保留</small>
            </div>
            <div className="v2-segmented-3" role="group" aria-label="选择身份视角">
              {(
                [
                  ["undergraduate", "本科生"],
                  ["graduate", "研究生"],
                  ["all", "全部"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={audience === value}
                  className={audience === value ? "selected" : ""}
                  onClick={() => onChooseAudience(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="v2-me-setting-row">
            <div>
              <strong>浅色 / 深色模式</strong>
              <small>均已按 WCAG AA 对比度调优，夜间阅读更护眼</small>
            </div>
            <ColorThemeSwitch />
          </div>
        </section>

        <section className="v2-me-card" aria-label="全部栏目入口">
          <h2>全站栏目直达</h2>
          <nav className="v2-me-links" aria-label="更多栏目导航">
            <Link href="/timeline" onClick={(e) => onNavigate(e, "timeline", "/timeline")}>
              <LayoutList size={17} aria-hidden="true" />
              <span>全部动态</span>
              <ChevronRight size={15} aria-hidden="true" />
            </Link>
            <Link href="/sections" onClick={(e) => onNavigate(e, "sections", "/sections")}>
              <FolderKanban size={17} aria-hidden="true" />
              <span>分板块浏览</span>
              <ChevronRight size={15} aria-hidden="true" />
            </Link>
            <Link href="/ranking" onClick={(e) => onNavigate(e, "ranking", "/ranking")}>
              <Trophy size={17} aria-hidden="true" />
              <span>热点榜</span>
              <ChevronRight size={15} aria-hidden="true" />
            </Link>
            <Link href="/favorites" onClick={(e) => onNavigate(e, "favorites", "/favorites")}>
              <Star size={17} aria-hidden="true" />
              <span>我的收藏</span>
              <ChevronRight size={15} aria-hidden="true" />
            </Link>
            <Link href="/events" onClick={(e) => onNavigate(e, "events", "/events")}>
              <CalendarDays size={17} aria-hidden="true" />
              <span>校园活动</span>
              <ChevronRight size={15} aria-hidden="true" />
            </Link>
            <Link href="/sites" onClick={(e) => onNavigate(e, "sites", "/sites")}>
              <University size={17} aria-hidden="true" />
              <span>校园网站（17 官网）</span>
              <ChevronRight size={15} aria-hidden="true" />
            </Link>
            <Link href="/feedback" onClick={(e) => onNavigate(e, "feedback", "/feedback")}>
              <MessageSquare size={17} aria-hidden="true" />
              <span>反馈与建议</span>
              <ChevronRight size={15} aria-hidden="true" />
            </Link>
          </nav>
        </section>

        <section className="v2-me-card" aria-label="本地截止提醒列表">
          <div className="v2-me-card-head">
            <h2>我的本地截止提醒</h2>
            <Link href="/calendar?tab=reminders" onClick={(e) => onNavigate(e, "calendar", "/calendar?tab=reminders")}>
              前往日历 ›
            </Link>
          </div>
          {remindedPosts.length > 0 ? (
            <ul className="v2-me-item-list">
              {remindedPosts.map((post) => {
                const urgency = getDeadlineUrgency(post, nowMs);
                return (
                  <li key={post.id}>
                    <div className="v2-me-item-copy">
                      <button type="button" className="v2-me-item-title" onClick={() => onOpenPost(post)}>
                        {post.title}
                      </button>
                      <small>
                        {urgency ? `${urgency.symbol} ${urgency.label} · ${urgency.analyzed.displayWithSuffix}` : post.source}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="v2-text-action danger"
                      onClick={() => onToggleReminder(post.id)}
                    >
                      移除
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : missingReminderIds.length === 0 && (
            <p className="v2-me-empty">暂未设置截止提醒。在任意截止卡片上点击铃铛即可添加。</p>
          )}
          <UnavailableReminders ids={missingReminderIds} remove={onToggleReminder} />
        </section>

        <section className="v2-me-card" aria-label="已读记录管理">
          <div className="v2-me-card-head">
            <h2>已读记录（{readPosts.length}）</h2>
            {readPosts.length > 0 && (
              <button type="button" className="v2-text-action danger" onClick={onClearRead}>
                <Trash2 size={14} aria-hidden="true" />
                清空已读记录
              </button>
            )}
          </div>
          {readPosts.length > 0 ? (
            <ul className="v2-me-item-list">
              {readPosts.slice(0, 8).map((post) => (
                <li key={post.id}>
                  <div className="v2-me-item-copy">
                    <a
                      href={post.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onOpenExternal(post)}
                    >
                      {post.title}
                    </a>
                    <small>
                      {post.source} · {formatPublishedDisplay(post)}
                    </small>
                  </div>
                  <ExternalLink size={14} aria-hidden="true" className="muted" />
                </li>
              ))}
            </ul>
          ) : (
            <p className="v2-me-empty">打开或阅读通知后会自动标记为已读，方便在列表中筛选「仅看未读」。</p>
          )}
        </section>
      </div>

      <section className="v2-me-card v2-source-health-card" aria-labelledby="v2-source-health-title">
        <div className="v2-me-card-head">
          <div>
            <h2 id="v2-source-health-title">
              <RefreshCw size={16} aria-hidden="true" /> {sources.length} 个官方来源同步状态
            </h2>
            <small>
              {feedSource === "cache" ? "缓存截至 " : "全局最近同步："}
              {feedSource === "unavailable"
                ? "当前数据连接暂不可用"
                : lastUpdatedAt
                  ? `${formatRelativeTimeSafe(lastUpdatedAt, nowMs)}（全局时间不代表各分源均最新）`
                  : "暂无记录"}
            </small>
          </div>
        </div>
        {sources.length > 0 ? (
          <div className="v2-source-health-grid">
            {sources.map((src) => {
              const health = evaluateSourceHealth(src, nowMs);
              return (
                <div key={src.id} className={`v2-source-health-item status-${health.status}`}>
                  <div className="v2-source-health-name">
                    <i className={`health-dot ${health.status}`} aria-hidden="true" />
                    <strong>{src.name}</strong>
                  </div>
                  <span>{health.label}</span>
                  <small>{health.detail}</small>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="v2-me-empty">当前离线或未返回分源健康数据。</p>
        )}
      </section>
    </div>
  );
}
