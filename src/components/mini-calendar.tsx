"use client";

import { useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";
import type { Post } from "@/types";
import {
  buildShanghaiMonthGrid,
  eventIntersectsShanghaiDate,
  formatEventSchedule,
  getDeadlineUrgency,
  getShanghaiParts,
  isDeadlineWithinWindow,
  selectConfirmedDeadlines,
  shanghaiDateKey,
} from "@/lib/schedule";

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"] as const;

export function MiniCalendar({
  posts,
  nowMs,
  selectedDateKey,
  onSelectDate,
  onOpenPost,
  totalLoadedCount,
  compact = true,
}: {
  posts: Post[];
  nowMs: number;
  selectedDateKey: string | null;
  onSelectDate: (dateKey: string | null) => void;
  onOpenPost?: (post: Post) => void;
  totalLoadedCount: number;
  compact?: boolean;
}) {
  const initialParts = getShanghaiParts(nowMs) ?? { year: 2026, month: 12, day: 15, hour: 0, minute: 0, second: 0, weekday: 2 };
  const [viewYear, setViewYear] = useState(initialParts.year);
  const [viewMonth, setViewMonth] = useState(initialParts.month);

  const todayKey = shanghaiDateKey(nowMs);
  const cells = useMemo(
    () => buildShanghaiMonthGrid(viewYear, viewMonth, posts, nowMs),
    [viewYear, viewMonth, posts, nowMs],
  );

  // Derive 14-day confirmed deadline & urgent counts from the exact same `posts` plotted on this calendar
  const computedUpcoming14 = useMemo(
    () => selectConfirmedDeadlines(posts, nowMs, 14),
    [posts, nowMs],
  );
  const effectiveUpcomingCount = computedUpcoming14.length;
  const effectiveUrgentCount = useMemo(() => {
    return computedUpcoming14.filter((p) => getDeadlineUrgency(p, nowMs)?.tier === "urgent").length;
  }, [computedUpcoming14, nowMs]);

  const todayEvents = useMemo(
    () =>
      posts
        .filter((p) => p.status === "published" && eventIntersectsShanghaiDate(p, todayKey))
        .sort((a, b) => Date.parse(a.eventStartAt!) - Date.parse(b.eventStartAt!)),
    [posts, todayKey],
  );

  const monthEventCount = useMemo(() => {
    const ids = new Set<string>();
    for (const cell of cells) {
      if (!cell.inMonth) continue;
      for (const ev of cell.events) ids.add(ev.id);
    }
    return ids.size;
  }, [cells]);

  const monthScheduleCount = useMemo(() => {
    let count = 0;
    for (const cell of cells) {
      if (!cell.inMonth) continue;
      count += cell.deadlines.length + cell.events.length;
    }
    return count;
  }, [cells]);

  const selectedCell = useMemo(
    () => (selectedDateKey ? cells.find((c) => c.dateKey === selectedDateKey) ?? null : null),
    [cells, selectedDateKey],
  );
  const selectedDayEmpty = Boolean(
    selectedDateKey && (!selectedCell || (selectedCell.deadlines.length === 0 && selectedCell.events.length === 0)),
  );

  function stepMonth(delta: number) {
    let nextMonth = viewMonth + delta;
    let nextYear = viewYear;
    if (nextMonth < 1) {
      nextMonth = 12;
      nextYear -= 1;
    } else if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }
    setViewYear(nextYear);
    setViewMonth(nextMonth);
    onSelectDate(null);
  }

  const isViewingCurrentMonth = viewYear === initialParts.year && viewMonth === initialParts.month;

  return (
    <section
      className={`v2-calendar-card${compact ? " compact" : " expanded"}`}
      aria-label="校园日程月历"
    >
      <header className="v2-calendar-head">
        <div className="v2-calendar-title">
          <CalendarDays size={16} aria-hidden="true" />
          <h2>
            {viewYear} 年 {viewMonth} 月
          </h2>
        </div>
        <div className="v2-calendar-controls">
          {!isViewingCurrentMonth && (
            <button
              type="button"
              className="v2-cal-today-btn"
              onClick={() => {
                setViewYear(initialParts.year);
                setViewMonth(initialParts.month);
                onSelectDate(null);
              }}
            >
              本月
            </button>
          )}
          <button
            type="button"
            className="v2-cal-nav-btn"
            aria-label="上一个月"
            onClick={() => stepMonth(-1)}
          >
            <ChevronLeft size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="v2-cal-nav-btn"
            aria-label="下一个月"
            onClick={() => stepMonth(1)}
          >
            <ChevronRight size={15} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="v2-calendar-subrow">
        {selectedDateKey ? (
          <button
            type="button"
            className="v2-cal-clear-chip"
            onClick={() => onSelectDate(null)}
          >
            已选 {selectedDateKey.slice(5).replace("-", "/")} · 清除日期筛选
            <X size={12} aria-hidden="true" />
          </button>
        ) : (
          <span className="v2-cal-hint">点日期筛当天事项</span>
        )}
      </div>
      <p className="v2-cal-scope-note">
        仅显示当前已加载的 {totalLoadedCount} 条通知中的日程，未标示不代表当天无校内安排
      </p>

      <div className="v2-cal-weekdays" aria-hidden="true">
        {WEEKDAYS.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>

      <div className="v2-cal-grid" role="grid" aria-label={`${viewYear}年${viewMonth}月日历`}>
        {cells.map((cell) => {
          const isSelected = selectedDateKey === cell.dateKey;
          const within14Deadlines = cell.deadlines.filter((p) => isDeadlineWithinWindow(p, nowMs, 14));
          const hasUrgent = within14Deadlines.some((p) => {
            const u = getDeadlineUrgency(p, nowMs);
            return u?.tier === "urgent";
          });
          const hasWithin14 = within14Deadlines.length > 0;
          const hasLaterActive = cell.deadlines.some(
            (p) => Date.parse(p.deadlineAt!) > nowMs && !isDeadlineWithinWindow(p, nowMs, 14),
          );
          const hasDeadline = cell.deadlines.length > 0;
          const hasEvent = cell.events.length > 0;
          const labelParts = [`${cell.dateKey}`];
          if (cell.isToday) labelParts.push("今天");
          if (cell.deadlines.length > 0) labelParts.push(`${cell.deadlines.length} 项截止`);
          if (cell.events.length > 0) labelParts.push(`${cell.events.length} 场活动`);

          return (
            <button
              key={cell.dateKey}
              type="button"
              className={[
                "v2-cal-cell",
                cell.inMonth ? "in-month" : "out-month",
                cell.isToday ? "is-today" : "",
                isSelected ? "is-selected" : "",
                hasUrgent ? "has-urgent" : "",
                hasDeadline ? "has-deadline" : "",
                hasEvent ? "has-event" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              aria-label={labelParts.join("，")}
              aria-pressed={isSelected}
              onClick={() => onSelectDate(isSelected ? null : cell.dateKey)}
            >
              <span className="v2-cal-day-num">{cell.day}</span>
              {(hasDeadline || hasEvent) && (
                <span className="v2-cal-dots" aria-hidden="true">
                  {hasDeadline && (
                    <i
                      className={
                        hasUrgent
                          ? "dot-urgent"
                          : hasWithin14
                            ? "dot-deadline"
                            : hasLaterActive
                              ? "dot-later"
                              : "dot-past"
                      }
                    />
                  )}
                  {hasEvent && <i className="dot-event" />}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {(selectedDayEmpty || monthScheduleCount === 0) && (
        <div className="v2-cal-empty-note" role="status">
          <p>
            {selectedDayEmpty && selectedDateKey
              ? `当前筛选下暂无已收录日程：${selectedDateKey.slice(5).replace("-", "/")} 在已加载的 ${totalLoadedCount} 条通知中暂无匹配日程（不代表当天无校内安排）`
              : `当前筛选下暂无已收录日程：已加载的 ${totalLoadedCount} 条通知中当月暂无匹配日程（不代表当月无校内安排）`}
          </p>
          {selectedDateKey && (
            <button
              type="button"
              className="v2-cal-empty-clear-btn"
              onClick={() => onSelectDate(null)}
            >
              清除日期筛选
            </button>
          )}
        </div>
      )}

      {isViewingCurrentMonth && (!selectedDateKey || selectedDateKey === todayKey) && todayEvents.length > 0 && (
        <div className="v2-cal-today-event">
          <button
            type="button"
            className="v2-cal-event-banner"
            onClick={() => {
              if (onOpenPost) onOpenPost(todayEvents[0]);
              else onSelectDate(todayKey);
            }}
          >
            <span className="v2-cal-event-copy">
              <strong>{formatEventSchedule(todayEvents[0], nowMs)}</strong>
              <span>
                {todayEvents[0].eventLocation
                  ? ` · ${todayEvents[0].eventLocation}`
                  : ` · ${todayEvents[0].title}`}
              </span>
            </span>
            <span className="v2-cal-event-cta">查看 ›</span>
          </button>
        </div>
      )}

      <footer className="v2-cal-legend" aria-label="日历图例">
        <span>
          <i className="dot-urgent" aria-hidden="true" />
          临近截止({effectiveUrgentCount})
        </span>
        <span title="含临近截止，按北京时间从今天起计 14 个自然日">
          <i className="dot-urgent" aria-hidden="true" />
          <i className="dot-deadline" aria-hidden="true" />
          14天内截止({effectiveUpcomingCount})
        </span>
        {cells.some((cell) => cell.deadlines.some((post) => Date.parse(post.deadlineAt!) > nowMs && !isDeadlineWithinWindow(post, nowMs))) && (
          <span><i className="dot-later" aria-hidden="true" />更晚截止</span>
        )}
        <span>
          <i className="dot-event" aria-hidden="true" />
          本月活动({monthEventCount})
        </span>
      </footer>
    </section>
  );
}
