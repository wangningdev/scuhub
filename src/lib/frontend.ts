import {
  audiences,
  campuses,
  categories,
  type Audience,
  type Campus,
  type Category,
  type Post,
  type Site,
} from "@/types";
import { analyzeDeadline, diffShanghaiCalendarDays, formatCalendarDaysLabel, shanghaiDateKey } from "@/lib/schedule";

export interface Preferences {
  favoriteSiteIds: string[];
  favoritePostIds?: string[];
  readPostIds?: string[];
  remindedPostIds?: string[];
  audience: Audience;
  campus: Campus;
  followedCategories: Category[];
  dismissedDeadlineIds: string[];
  onboardingComplete: boolean;
}
export const defaultPreferences: Preferences = {
  favoriteSiteIds: [],
  favoritePostIds: [],
  readPostIds: [],
  remindedPostIds: [],
  audience: "all",
  campus: "all",
  followedCategories: [],
  dismissedDeadlineIds: [],
  onboardingComplete: false,
};
export function limitLocalHistory(prefs: Preferences): Preferences {
  return {
    ...prefs,
    readPostIds: prefs.readPostIds?.slice(-1000) ?? [],
    remindedPostIds: prefs.remindedPostIds?.slice(-500) ?? [],
  };
}

export function parsePreferences(raw: string | null): Preferences {
  try {
    const v = JSON.parse(raw ?? "{}");
    if (!v || typeof v !== "object") return defaultPreferences;
    const strings = (a: unknown): string[] =>
      Array.isArray(a)
        ? [
            ...new Set(a.filter((x): x is string => typeof x === "string")),
          ]
        : [];
    const audience = audiences.includes(v.audience) ? v.audience : "all";
    return limitLocalHistory({
      favoriteSiteIds: strings(v.favoriteSiteIds).slice(-1000),
      favoritePostIds: strings(v.favoritePostIds).slice(-1000),
      readPostIds: strings(v.readPostIds),
      remindedPostIds: strings(v.remindedPostIds),
      audience,
      campus: campuses.includes(v.campus) ? v.campus : "all",
      followedCategories: strings(v.followedCategories).filter(
        (x): x is Category => categories.slice(1).includes(x as Category),
      ),
      dismissedDeadlineIds: strings(v.dismissedDeadlineIds).slice(-1000),
      onboardingComplete:
        typeof v.onboardingComplete === "boolean"
          ? v.onboardingComplete
          : audience === "undergraduate" || audience === "graduate",
    });
  } catch {
    return defaultPreferences;
  }
}
export function normalizeSearchTerm(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s·—_\-（）()]+/g, "")
    .replace(/(?:官方网站|官网|网站|系统|平台)$/g, "")
    .trim();
}
export function exactSiteMatches(items: Site[], query: string) {
  const normalized = normalizeSearchTerm(query);
  if (!normalized) return [];
  return items.filter((site) =>
    [site.name, ...(site.alias ?? [])].some(
      (name) => normalizeSearchTerm(name) === normalized,
    ),
  );
}
export function matchFilters(
  item: Site | Post,
  prefs: Preferences,
  category = "全部",
) {
  return (
    (category === "全部" || item.category === category) &&
    (prefs.audience === "all" ||
      item.audience.includes("all") ||
      item.audience.includes(prefs.audience)) &&
    (prefs.campus === "all" ||
      item.campus.includes("all") ||
      item.campus.includes(prefs.campus))
  );
}
export function searchSites(items: Site[], query: string) {
  const q = query.trim().toLowerCase();
  return items.filter((s) =>
    [s.name, ...(s.alias ?? []), s.description, ...s.keywords]
      .join(" ")
      .toLowerCase()
      .includes(q),
  );
}
export function searchPosts(items: Post[], query: string) {
  const q = query.trim().toLowerCase();
  return items
    .filter(
      (p) =>
        p.status === "published" &&
        [p.title, p.source, p.summary, p.category, ...p.topics, p.eventLocation, p.eventOrganizer]
          .join(" ")
          .toLowerCase()
          .includes(q),
    )
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}
export function isTodayPost(p: Post, now: number) {
  if (p.publishedPrecision === "date") return false;
  const age = now - Date.parse(p.publishedAt);
  return age >= 0 && age <= 86400000;
}
export function upcomingPosts(posts: Post[], now: number) {
  return posts
    .filter(
      (p) =>
        p.status === "published" &&
        p.deadlineStatus === "confirmed" &&
        p.deadlineAt &&
        Date.parse(p.deadlineAt) > now &&
        Date.parse(p.deadlineAt) <= now + 30 * 86400000,
    )
    .sort((a, b) => Date.parse(a.deadlineAt!) - Date.parse(b.deadlineAt!));
}
export function formatDate(value: string | number, detailed = false, includeYear = true) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "时间待更新";
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "2-digit",
    day: "2-digit",
    ...(detailed
      ? ({
          ...(includeYear ? { year: "numeric" } : {}),
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        } as const)
      : {}),
  }).format(date);
}
type DeadlineInput = Pick<Post, "deadlineAt" | "deadlineText"> & Partial<Pick<Post, "title">>;

function deadlineDetails(post: DeadlineInput) {
  return analyzeDeadline({ ...post, title: post.title ?? "", deadlineStatus: "confirmed" });
}

export function daysUntil(value: string | DeadlineInput, now: number) {
  const date = typeof value === "string" ? shanghaiDateKey(value) : deadlineDetails(value)?.calendarDateKey;
  return date ? diffShanghaiCalendarDays(date, now) : NaN;
}
export function formatDeadline(post: DeadlineInput, includeYear = true) {
  const info = deadlineDetails(post);
  if (!info) return "时间待更新";
  return includeYear ? `${info.calendarDateKey.slice(0, 4)}/${info.displayDateTime}` : info.displayDateTime;
}
export function deadlineLabel(value: string | DeadlineInput, now: number) {
  const instant = typeof value === "string" ? value : value.deadlineAt;
  if (!instant || Date.parse(instant) <= now) return "已截止";
  return formatCalendarDaysLabel(daysUntil(value, now));
}
