import type { Audience, Category, ContentKind, Post, PublicSource } from "@/types";

export const SHANGHAI_OFFSET_MS = 8 * 3_600_000;
export const DAY_MS = 86_400_000;

export interface ShanghaiDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
  second: number; // 0..59
  weekday: number; // 0=Sun..6=Sat
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Parse timestamp into Asia/Shanghai (+08:00) calendar components without string slicing. */
export function getShanghaiParts(value: string | number): ShanghaiDateParts | null {
  const ms = typeof value === "number" ? value : Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  const shifted = new Date(ms + SHANGHAI_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
    weekday: shifted.getUTCDay(),
  };
}

/** Return YYYY-MM-DD in Asia/Shanghai (+08:00), or "" if invalid. */
export function shanghaiDateKey(value: string | number): string {
  const p = getShanghaiParts(value);
  if (!p) return "";
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

/** Start of a Shanghai calendar day (YYYY-MM-DD 00:00:00+08:00) in epoch ms. */
export function shanghaiDayStartMs(dateKey: string): number {
  return Date.parse(`${dateKey}T00:00:00+08:00`);
}

/** Shift a Shanghai YYYY-MM-DD date key by delta calendar days. */
export function shiftShanghaiDateKey(dateKey: string, deltaDays: number): string {
  const start = shanghaiDayStartMs(dateKey);
  if (!Number.isFinite(start)) return "";
  return shanghaiDateKey(start + deltaDays * DAY_MS);
}

const WEEKDAY_ZH = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"] as const;

export function formatShanghaiDateHeading(dateKey: string, nowMs: number): {
  primary: string;
  secondary: string;
  full: string;
} {
  const todayKey = shanghaiDateKey(nowMs);
  const yesterdayKey = shiftShanghaiDateKey(todayKey, -1);
  const start = shanghaiDayStartMs(dateKey);
  const parts = getShanghaiParts(start);
  if (!parts) return { primary: dateKey, secondary: "", full: dateKey };
  const dateDesc = `${parts.month}月${parts.day}日 ${WEEKDAY_ZH[parts.weekday]}`;
  if (dateKey === todayKey) {
    return { primary: "今天", secondary: dateDesc, full: `今天 · ${dateDesc}` };
  }
  if (dateKey === yesterdayKey) {
    return { primary: "昨天", secondary: dateDesc, full: `昨天 · ${dateDesc}` };
  }
  const nowParts = getShanghaiParts(nowMs);
  const yearPrefix = nowParts && parts.year !== nowParts.year ? `${parts.year}年` : "";
  return {
    primary: `${yearPrefix}${parts.month}月${parts.day}日`,
    secondary: WEEKDAY_ZH[parts.weekday],
    full: `${yearPrefix}${dateDesc}`,
  };
}

/**
 * Format publishedAt strictly respecting publishedPrecision.
 * When publishedPrecision === "date", never display hour/minute even if ISO carries non-zero time.
 */
export function formatPublishedDisplay(
  post: Pick<Post, "publishedAt" | "publishedPrecision">,
  options: { compact?: boolean; includeYear?: boolean } = {},
): string {
  const parts = getShanghaiParts(post.publishedAt);
  if (!parts) return "时间待更新";
  const datePart = options.includeYear
    ? `${parts.year}/${pad2(parts.month)}/${pad2(parts.day)}`
    : `${pad2(parts.month)}/${pad2(parts.day)}`;
  if (post.publishedPrecision === "date") {
    return datePart;
  }
  const timePart = `${pad2(parts.hour)}:${pad2(parts.minute)}`;
  return options.compact ? timePart : `${datePart} ${timePart}`;
}

/**
 * Clock-skew safe relative time formatter.
 * Clamps negative differences (e.g. nowIso earlier than lastUpdatedAt) to 0 so negative times never appear.
 */
export function formatRelativeTimeSafe(iso: string, nowMs: number): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts) || !Number.isFinite(nowMs)) return "时间待更新";
  const diffMs = Math.max(0, nowMs - ts);
  const diffMinutes = Math.floor(diffMs / 60_000);
  if (diffMinutes < 1) return "刚刚";
  if (diffMinutes < 60) return `${diffMinutes} 分钟前`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} 小时前`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays} 天前`;
  const parts = getShanghaiParts(ts);
  return parts ? `${parts.year}/${pad2(parts.month)}/${pad2(parts.day)}` : "时间待更新";
}

export type DeadlinePrecisionKind =
  | "exact_time"
  | "date_only"
  | "midnight_24"
  | "midnight_00"
  | "ambiguous_midnight";

export interface AnalyzedDeadline {
  deadlineMs: number;
  calendarDateKey: string; // Shanghai date where the deadline belongs on the calendar
  precision: DeadlinePrecisionKind;
  displayDateTime: string; // e.g. "12/16 18:00" | "12/16" | "12/17 24:00" | "12/22 00:00"
  displayWithSuffix: string; // e.g. "12/16 18:00 截止" | "12/16 截止" (NEVER "全天截止")
  displayFull: string; // includes year
  needsVerification: boolean;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchesPrevDay24(text: string, prevParts: ShanghaiDateParts): boolean {
  const m = prevParts.month;
  const d = prevParts.day;
  const m2 = pad2(m);
  const d2 = pad2(d);
  // Match e.g. "12月17日24:00", "12月17日 24点", "17日24:00", "12/17 24:00", "12-17 24:00"
  const datePattern = `(?:${m}[月./\\-]0?${d}日?|${m2}[月./\\-]${d2}日?|(?<!\\d)0?${d}日)`;
  const re = new RegExp(`${datePattern}\\s*(?:24[:：时点]0?0|24[时点])`);
  return re.test(text);
}

function matchesSameDay00(text: string, parts: ShanghaiDateParts): boolean {
  const m = parts.month;
  const d = parts.day;
  const m2 = pad2(m);
  const d2 = pad2(d);
  const datePattern = `(?:${m}[月./\\-]0?${d}日?|${m2}[月./\\-]${d2}日?|(?<!\\d)0?${d}日)`;
  const re = new RegExp(`${datePattern}\\s*(?:0?0[:：]00(?:[:：]00)?|零[时点]|0[时点])`);
  return re.test(text);
}

/**
 * Analyze a confirmed deadline strictly obeying Asia/Shanghai timezone and two-midnight rules:
 * - Never outputs "全天截止" or fabricated time.
 * - Never displays raw deadlineText verbatim.
 * - Distinguishes 12月17日24:00 (belongs to 17日, expires 18日 00:00) vs 12月22日00:00 (belongs to 22日).
 * - Conservative date-only display with needsVerification when midnight evidence is insufficient.
 */
export function analyzeDeadline(
  post: Pick<Post, "deadlineAt" | "deadlineStatus" | "deadlineText" | "title">,
): AnalyzedDeadline | null {
  if (post.deadlineStatus !== "confirmed" || !post.deadlineAt) return null;
  const ms = Date.parse(post.deadlineAt);
  if (!Number.isFinite(ms)) return null;
  const parts = getShanghaiParts(ms);
  if (!parts) return null;

  const dayKey = `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
  const rawEvidence = `${post.deadlineText ?? ""} ${post.title ?? ""}`;

  // Case 1: 23:59:59 placeholder
  const isDayEndPlaceholder = parts.hour === 23 && parts.minute === 59 && parts.second === 59;
  if (isDayEndPlaceholder) {
    const hasExplicitSeconds = /(?:23[:：时点]59(?:[:：分]59)|T23:59:59)/.test(post.deadlineText ?? "");
    if (!hasExplicitSeconds) {
      const shortDate = `${pad2(parts.month)}/${pad2(parts.day)}`;
      const fullDate = `${parts.year}/${shortDate}`;
      return {
        deadlineMs: ms,
        calendarDateKey: dayKey,
        precision: "date_only",
        displayDateTime: shortDate,
        displayWithSuffix: `${shortDate} 截止`,
        displayFull: `${fullDate} 截止`,
        needsVerification: false,
      };
    }
  }

  // Case 2: 00:00:00 Shanghai midnight — distinguish 24:00 of previous day vs 00:00 of same day
  const isShanghaiMidnight = parts.hour === 0 && parts.minute === 0 && parts.second === 0;
  if (isShanghaiMidnight) {
    const prevKey = shiftShanghaiDateKey(dayKey, -1);
    const prevParts = getShanghaiParts(shanghaiDayStartMs(prevKey));
    if (prevParts && matchesPrevDay24(rawEvidence, prevParts)) {
      const shortStr = `${pad2(prevParts.month)}/${pad2(prevParts.day)} 24:00`;
      const fullStr = `${prevParts.year}/${shortStr}`;
      return {
        deadlineMs: ms,
        calendarDateKey: prevKey,
        precision: "midnight_24",
        displayDateTime: shortStr,
        displayWithSuffix: `${shortStr} 截止`,
        displayFull: `${fullStr} 截止`,
        needsVerification: false,
      };
    }
    if (matchesSameDay00(rawEvidence, parts)) {
      const shortStr = `${pad2(parts.month)}/${pad2(parts.day)} 00:00`;
      const fullStr = `${parts.year}/${shortStr}`;
      return {
        deadlineMs: ms,
        calendarDateKey: dayKey,
        precision: "midnight_00",
        displayDateTime: shortStr,
        displayWithSuffix: `${shortStr} 截止`,
        displayFull: `${fullStr} 截止`,
        needsVerification: false,
      };
    }
    // Insufficient evidence: conservative date on Shanghai calendar day, no fabricated time
    const shortDate = `${pad2(parts.month)}/${pad2(parts.day)}`;
    const fullDate = `${parts.year}/${shortDate}`;
    return {
      deadlineMs: ms,
      calendarDateKey: dayKey,
      precision: "ambiguous_midnight",
      displayDateTime: shortDate,
      displayWithSuffix: `${shortDate} 截止`,
      displayFull: `${fullDate} 截止（请核对原文时刻）`,
      needsVerification: true,
    };
  }

  // Case 3: explicit non-placeholder time
  const shortStr = `${pad2(parts.month)}/${pad2(parts.day)} ${pad2(parts.hour)}:${pad2(parts.minute)}`;
  const fullStr = `${parts.year}/${shortStr}`;
  return {
    deadlineMs: ms,
    calendarDateKey: dayKey,
    precision: "exact_time",
    displayDateTime: shortStr,
    displayWithSuffix: `${shortStr} 截止`,
    displayFull: `${fullStr} 截止`,
    needsVerification: false,
  };
}

export type UrgencyTier = "urgent" | "soon" | "normal" | "expired";

export interface DeadlineUrgencyMeta {
  tier: UrgencyTier;
  symbol: "▲" | "◷" | "○" | "×";
  label: string; // e.g. "今天截止", "明天截止", "还剩 3 天"
  daysRemaining: number;
  analyzed: AnalyzedDeadline;
}

/** Difference in Asia/Shanghai natural calendar days: targetDateKey - today(nowMs). */
export function diffShanghaiCalendarDays(targetDateKey: string, nowMs: number): number {
  const targetStart = shanghaiDayStartMs(targetDateKey);
  const todayKey = shanghaiDateKey(nowMs);
  const todayStart = shanghaiDayStartMs(todayKey);
  if (!Number.isFinite(targetStart) || !Number.isFinite(todayStart)) return NaN;
  return Math.round((targetStart - todayStart) / DAY_MS);
}

/** Format calendar-day remaining label (assuming absolute deadlineMs > nowMs has already been verified). */
export function formatCalendarDaysLabel(daysRemaining: number): string {
  if (!Number.isFinite(daysRemaining) || daysRemaining < 0) return "已截止";
  if (daysRemaining === 0) return "今天截止";
  if (daysRemaining === 1) return "明天截止";
  return `还剩 ${daysRemaining} 天`;
}

/**
 * Ternary non-color urgency coding: symbol + explicit remaining days + visual tier.
 * Uses exact absolute timestamp (deadlineMs <= nowMs) for expiration, and
 * Asia/Shanghai calendarDateKey (so 12/17 24:00 belongs to 12/17) for countdown & urgency.
 */
export function getDeadlineUrgency(
  post: Pick<Post, "deadlineAt" | "deadlineStatus" | "deadlineText" | "title">,
  nowMs: number,
): DeadlineUrgencyMeta | null {
  const analyzed = analyzeDeadline(post);
  if (!analyzed) return null;
  if (analyzed.deadlineMs <= nowMs) {
    return {
      tier: "expired",
      symbol: "×",
      label: "已截止",
      daysRemaining: -1,
      analyzed,
    };
  }
  const rawDays = diffShanghaiCalendarDays(analyzed.calendarDateKey, nowMs);
  const days = Number.isFinite(rawDays) ? Math.max(0, rawDays) : 0;
  const label = formatCalendarDaysLabel(days);
  if (days <= 1) {
    return { tier: "urgent", symbol: "▲", label, daysRemaining: days, analyzed };
  }
  if (days <= 5) {
    return { tier: "soon", symbol: "◷", label, daysRemaining: days, analyzed };
  }
  return { tier: "normal", symbol: "○", label, daysRemaining: days, analyzed };
}

/**
 * Check whether a post has a confirmed, unexpired deadline within inclusive Beijing natural days.
 * E.g. windowDays = 14 from 2026-12-15 covers 2026-12-15 through 2026-12-28 (14 natural days inclusive).
 */
export function isDeadlineWithinWindow(
  post: Pick<Post, "status" | "deadlineAt" | "deadlineStatus" | "deadlineText" | "title">,
  nowMs: number,
  windowDays = 14,
): boolean {
  if (post.status !== "published") return false;
  const analyzed = analyzeDeadline(post);
  if (!analyzed || analyzed.deadlineMs <= nowMs) return false;
  if (windowDays <= 0) return true;
  const todayKey = shanghaiDateKey(nowMs);
  if (!todayKey) return false;
  const endDateKey = shiftShanghaiDateKey(todayKey, windowDays - 1);
  return analyzed.calendarDateKey <= endDateKey;
}

/**
 * Select all confirmed deadlines strictly after nowMs within windowDays (inclusive of Shanghai calendar days).
 * E.g. windowDays = 14 from 2026-12-15 covers 2026-12-15 through 2026-12-28 (including 12/28 24:00, excluding 12/29 00:00+).
 */
export function selectConfirmedDeadlines(posts: Post[], nowMs: number, windowDays = 14): Post[] {
  const todayKey = shanghaiDateKey(nowMs);
  if (!todayKey) return [];
  return dedupePostsById(posts)
    .filter((post) => isDeadlineWithinWindow(post, nowMs, windowDays))
    .sort((a, b) => Date.parse(a.deadlineAt!) - Date.parse(b.deadlineAt!) || Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

/**
 * Check whether a campus event is ongoing or upcoming under Asia/Shanghai calendar rules:
 * - Events with valid eventEndAt > eventStartAt stay active until exact eventEndAt (endMs > nowMs).
 * - Start-only events without eventEndAt never invent a 24h duration; they stay active on their
 *   start Shanghai calendar day and future Shanghai calendar days (startDateKey >= todayKey).
 */
export function isEventOngoingOrUpcoming(
  post: Pick<Post, "status" | "contentKind" | "eventStartAt" | "eventEndAt">,
  nowMs: number,
): boolean {
  if (post.status !== "published" || post.contentKind !== "event" || !post.eventStartAt) return false;
  const startMs = Date.parse(post.eventStartAt);
  if (!Number.isFinite(startMs)) return false;
  const endMs = post.eventEndAt ? Date.parse(post.eventEndAt) : NaN;
  if (Number.isFinite(endMs) && endMs > startMs) {
    return endMs > nowMs;
  }
  const todayKey = shanghaiDateKey(nowMs);
  const startKey = shanghaiDateKey(startMs);
  return Boolean(todayKey && startKey && startKey >= todayKey);
}

/**
 * Strict event interval check on a Shanghai calendar day using half-open [start, end).
 * - Only contentKind === "event" with valid eventStartAt.
 * - If eventEndAt is missing/invalid/<=start, occupies only start day and never invents a duration.
 * - If eventEndAt is at 00:00:00+08:00 of next day, [start, end) does NOT spill into that next day.
 */
export function eventIntersectsShanghaiDate(
  post: Pick<Post, "contentKind" | "eventStartAt" | "eventEndAt">,
  dateKey: string,
): boolean {
  if (post.contentKind !== "event" || !post.eventStartAt) return false;
  const startMs = Date.parse(post.eventStartAt);
  if (!Number.isFinite(startMs)) return false;
  const dayStart = shanghaiDayStartMs(dateKey);
  if (!Number.isFinite(dayStart)) return false;
  const dayEnd = dayStart + DAY_MS;

  const endMs = post.eventEndAt ? Date.parse(post.eventEndAt) : NaN;
  if (Number.isFinite(endMs) && endMs > startMs) {
    return startMs < dayEnd && endMs > dayStart;
  }
  return shanghaiDateKey(startMs) === dateKey;
}

/**
 * Select campus events strictly separated from notices, intersecting [startDateKey, endDateKey] in Asia/Shanghai.
 */
export function selectWindowEvents(posts: Post[], nowMs: number, windowDays = 14): Post[] {
  const todayKey = shanghaiDateKey(nowMs);
  if (!todayKey) return [];
  const windowStart = shanghaiDayStartMs(todayKey);
  const windowEnd = windowStart + windowDays * DAY_MS;
  return dedupePostsById(posts)
    .filter((post) => {
      if (post.status !== "published" || post.contentKind !== "event" || !post.eventStartAt) return false;
      const startMs = Date.parse(post.eventStartAt);
      if (!Number.isFinite(startMs)) return false;
      const endMs = post.eventEndAt ? Date.parse(post.eventEndAt) : NaN;
      if (Number.isFinite(endMs) && endMs > startMs) {
        return startMs < windowEnd && endMs > windowStart;
      }
      return startMs >= windowStart && startMs < windowEnd;
    })
    .sort((a, b) => Date.parse(a.eventStartAt!) - Date.parse(b.eventStartAt!));
}

export function formatEventSchedule(
  post: Pick<Post, "eventStartAt" | "eventEndAt">,
  nowMs?: number,
): string {
  if (!post.eventStartAt) return "";
  const startParts = getShanghaiParts(post.eventStartAt);
  if (!startParts) return "";
  const startKey = `${startParts.year}-${pad2(startParts.month)}-${pad2(startParts.day)}`;
  const todayKey = nowMs != null ? shanghaiDateKey(nowMs) : "";
  const datePrefix =
    todayKey && startKey === todayKey
      ? `今日 ${pad2(startParts.month)}/${pad2(startParts.day)}`
      : `${pad2(startParts.month)}/${pad2(startParts.day)}`;
  const startTime = `${pad2(startParts.hour)}:${pad2(startParts.minute)}`;

  const startMs = Date.parse(post.eventStartAt);
  const endMs = post.eventEndAt ? Date.parse(post.eventEndAt) : NaN;
  if (!Number.isFinite(endMs) || endMs <= startMs) {
    return `${datePrefix} ${startTime}`;
  }
  const endParts = getShanghaiParts(endMs);
  if (!endParts) return `${datePrefix} ${startTime}`;
  const endKey = `${endParts.year}-${pad2(endParts.month)}-${pad2(endParts.day)}`;
  const endTime = `${pad2(endParts.hour)}:${pad2(endParts.minute)}`;
  if (endKey === startKey) {
    return `${datePrefix} ${startTime}–${endTime}`;
  }
  return `${datePrefix} ${startTime} 至 ${pad2(endParts.month)}/${pad2(endParts.day)} ${endTime}`;
}

export function dedupePostsById(posts: Post[]): Post[] {
  const seen = new Set<string>();
  const result: Post[] = [];
  for (const post of posts) {
    if (!seen.has(post.id)) {
      seen.add(post.id);
      result.push(post);
    }
  }
  return result;
}

export function formatAudienceLabel(audience: Audience[] | undefined): string {
  if (!audience || audience.length === 0) return "未注明";
  if (audience.includes("all")) return "全体同学";
  const hasUg = audience.includes("undergraduate");
  const hasGrad = audience.includes("graduate");
  if (hasUg && hasGrad) return "本研通用";
  if (hasUg) return "本科生";
  if (hasGrad) return "研究生";
  return "未注明";
}

export interface UnifiedPostFilters {
  audience: Audience;
  category?: Category | "全部";
  contentKind?: "all" | ContentKind;
  sourceId?: string;
  topic?: string;
  timeRange?: "7" | "30" | "90" | "all";
  unreadOnly?: boolean;
  readPostIds?: readonly string[];
  query?: string;
  nowMs: number;
}

/**
 * Shared filter pipeline used by both Desktop B and Mobile A (filter first, then group/slice).
 */
export function filterPostsUnified(posts: Post[], filters: UnifiedPostFilters): Post[] {
  const readSet = filters.unreadOnly ? new Set(filters.readPostIds ?? []) : null;
  const q = filters.query?.trim().toLowerCase() ?? "";
  const timeDays =
    filters.timeRange && filters.timeRange !== "all" ? Number(filters.timeRange) : null;

  return dedupePostsById(posts)
    .filter((post) => {
      if (post.status !== "published") return false;
      // Audience rule: "all" keeps all including empty/unknown; UG/Grad uses includes + "all"
      if (filters.audience !== "all") {
        if (!post.audience.includes("all") && !post.audience.includes(filters.audience)) {
          return false;
        }
      }
      if (filters.category && filters.category !== "全部" && post.category !== filters.category) {
        return false;
      }
      if (filters.contentKind && filters.contentKind !== "all" && post.contentKind !== filters.contentKind) {
        return false;
      }
      if (filters.sourceId && filters.sourceId !== "all" && post.sourceId !== filters.sourceId) {
        return false;
      }
      if (filters.topic && !post.topics.includes(filters.topic)) {
        return false;
      }
      if (timeDays != null && Number.isFinite(timeDays)) {
        const pubMs = Date.parse(post.publishedAt);
        if (!Number.isFinite(pubMs) || pubMs < filters.nowMs - timeDays * DAY_MS) {
          return false;
        }
      }
      if (readSet && readSet.has(post.id)) {
        return false;
      }
      if (q) {
        const haystack = [
          post.title,
          post.source,
          post.summary,
          post.category,
          ...post.topics,
          post.eventLocation,
          post.eventOrganizer,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt) || a.id.localeCompare(b.id));
}

export interface CalendarDayCell {
  dateKey: string;
  day: number;
  inMonth: boolean;
  isToday: boolean;
  deadlines: Post[];
  events: Post[];
}

/**
 * Build a Monday-first 6-row (or 5-row) Asia/Shanghai calendar grid for (year, month 1..12).
 * Only confirmed deadlines and valid contentKind==="event" items are plotted; never fills publishedAt as schedule.
 */
export function buildShanghaiMonthGrid(
  year: number,
  month: number,
  posts: Post[],
  nowMs: number,
): CalendarDayCell[] {
  const todayKey = shanghaiDateKey(nowMs);
  const firstDayKey = `${year}-${pad2(month)}-01`;
  const firstDayParts = getShanghaiParts(shanghaiDayStartMs(firstDayKey))!;
  // Convert Sun=0..Sat=6 to Mon=0..Sun=6
  const leadingBlanks = (firstDayParts.weekday + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const totalCells = Math.ceil((leadingBlanks + daysInMonth) / 7) * 7;

  const published = dedupePostsById(posts).filter((p) => p.status === "published");
  const deadlinesByDay = new Map<string, Post[]>();
  for (const post of published) {
    const analyzed = analyzeDeadline(post);
    if (!analyzed) continue;
    const list = deadlinesByDay.get(analyzed.calendarDateKey);
    if (list) list.push(post);
    else deadlinesByDay.set(analyzed.calendarDateKey, [post]);
  }
  const eventPosts = published.filter((p) => p.contentKind === "event" && p.eventStartAt);

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const offset = i - leadingBlanks;
    const dateKey = shiftShanghaiDateKey(firstDayKey, offset);
    const parts = getShanghaiParts(shanghaiDayStartMs(dateKey))!;
    const dayDeadlines = (deadlinesByDay.get(dateKey) ?? []).sort(
      (a, b) => Date.parse(a.deadlineAt!) - Date.parse(b.deadlineAt!),
    );
    const dayEvents = eventPosts
      .filter((p) => eventIntersectsShanghaiDate(p, dateKey))
      .sort((a, b) => Date.parse(a.eventStartAt!) - Date.parse(b.eventStartAt!));
    cells.push({
      dateKey,
      day: parts.day,
      inMonth: parts.year === year && parts.month === month,
      isToday: dateKey === todayKey,
      deadlines: dayDeadlines,
      events: dayEvents,
    });
  }
  return cells;
}

export interface SourceHealthInfo {
  status: "ok" | "stale" | "error" | "never";
  label: string;
  detail: string;
}

/**
 * Per-source sync status combining both consecutiveFailures and lastSuccessAt (Rule 5).
 */
export function evaluateSourceHealth(source: PublicSource, nowMs: number): SourceHealthInfo {
  if (!source.lastSuccessAt) {
    return {
      status: source.consecutiveFailures >= 3 ? "error" : "never",
      label: source.consecutiveFailures >= 3 ? `连续失败 ${source.consecutiveFailures} 次` : "暂无成功记录",
      detail: "尚未记录到自动同步成功",
    };
  }
  const ts = Date.parse(source.lastSuccessAt);
  const ageMs = Number.isFinite(ts) ? Math.max(0, nowMs - ts) : Infinity;
  const parts = getShanghaiParts(source.lastSuccessAt);
  const dateLabel = parts ? `${pad2(parts.month)}/${pad2(parts.day)} ${pad2(parts.hour)}:${pad2(parts.minute)}` : "时间未知";
  if (source.consecutiveFailures >= 3) {
    return {
      status: "error",
      label: `更新受阻（连败 ${source.consecutiveFailures} 次）`,
      detail: `上次成功 ${dateLabel}`,
    };
  }
  if (ageMs > DAY_MS) {
    return {
      status: "stale",
      label: `上次成功 ${parts ? `${pad2(parts.month)}/${pad2(parts.day)}` : "较早"}`,
      detail: `距今超过 24 小时（${dateLabel}）`,
    };
  }
  return {
    status: "ok",
    label: formatRelativeTimeSafe(source.lastSuccessAt, nowMs),
    detail: `最近成功 ${dateLabel}`,
  };
}

export { escapeRegex };
