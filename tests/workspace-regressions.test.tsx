// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { CampusWorkspace, type WorkspaceView } from "@/components/campus-workspace";
import { PreferencesProvider } from "@/components/preferences";
import { VisitTracker } from "@/components/visit-tracker";
import { posts } from "./fixtures/posts";
import { sites } from "@/data/sites";
import { currentSourceStatuses, excludedPublicSourceId, sources } from "@/data/sources";
import { parsePreferences } from "@/lib/frontend";
import { filterPostsUnified, selectConfirmedDeadlines, selectWindowEvents } from "@/lib/schedule";
import type { Audience, Category, Post, PublicFeed } from "@/types";

vi.mock("next/navigation", () => ({ usePathname: () => null }));
const preferenceKey = "scu24h.preferences.v2";
const nowIso = "2026-12-15T01:24:00+08:00";
const snapshot = process.env.VERIFY_PUBLIC_SNAPSHOT ?? "过程文件/v2-verify/public-snapshot.json";
const notice: Post = {
  ...posts[0], id: "due", sourceId: "jwc", title: "关于本科生选课报名的通知", audience: ["all"],
  publishedAt: "2026-12-14T14:00:00+08:00", contentKind: "notice", deadlineStatus: "confirmed",
  deadlineAt: "2026-12-16T18:00:00+08:00",
};
const event: Post = {
  ...notice, id: "event", title: "校园开放日", deadlineAt: undefined, deadlineStatus: null,
  contentKind: "event", eventStartAt: "2026-12-15T20:00:00+08:00", eventEndAt: undefined,
};
const feed: PublicFeed = {
  posts: [notice, event], nowIso, fixedClock: true, source: "supabase",
  sources: sources.filter((source) => source.enabled).map(({ id, name, consecutiveFailures }) => ({
    id, name, consecutiveFailures, lastSuccessAt: nowIso,
  })),
  lastUpdatedAt: notice.publishedAt, rankingAvailable: false,
};
const researchDeadlines: Post[] = ["公开竞争", "揭榜挂帅"].map((kind) => ({
  ...notice, id: kind, title: `关于组织申报国家重点研发计划${kind}项目的通知`, summary: "",
  source: "科研院", sourceId: "kyy", category: "科研竞赛", topics: ["科研项目"],
  audience: ["graduate"], deadlineAt: "2026-12-18T23:59:59+08:00",
}));

beforeEach(() => {
  localStorage.setItem(preferenceKey, JSON.stringify({ audience: "all", onboardingComplete: true }));
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(Error("offline")));
  window.scrollTo = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
  window.history.replaceState({}, "", "/");
});

async function mount(view: WorkspaceView, data = feed, path = `/${view}`) {
  window.history.replaceState({}, "", path);
  const category = new URL(path, "http://localhost").searchParams.get("category") as Category | null;
  const result = render(
    <PreferencesProvider><CampusWorkspace view={view} initialFeed={data} allSites={sites} initialCategory={category ?? undefined} /></PreferencesProvider>,
  );
  await act(async () => {});
  return result;
}

function counts(total: number) {
  expect(document.querySelector(".v2-toolbar-summary .accent")?.textContent).toBe(String(total));
  expect(document.querySelector('.workspace-navigation a[href="/calendar"] .nav-badge')?.textContent).toBe(String(total));
  expect(document.querySelector(".v2-cal-legend")?.textContent).toContain(`14天内截止(${total})`);
  const rail = document.querySelector(".v2-rail-deadlines-head");
  if (rail) expect(rail.textContent).toContain(`共 ${total} 条`);
  else expect(document.querySelector(".v2-stat-pills strong")?.textContent).toBe(String(total));
}

function snapshotFeed(): PublicFeed {
  const raw = JSON.parse(readFileSync(snapshot, "utf8")) as PublicFeed;
  expect(raw.posts).toHaveLength(200);
  return {
    ...raw, nowIso, fixedClock: true,
    sources: currentSourceStatuses(raw.sources),
    posts: raw.posts.filter(({ sourceId }) => sourceId !== excludedPublicSourceId),
  };
}

function undergraduateFeed() {
  localStorage.setItem(preferenceKey, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  return snapshotFeed();
}

function navigate(path: string) {
  fireEvent.click(document.querySelector(`.workspace-navigation a[href="${path}"]`)!);
  expect(window.location.pathname).toBe(path);
}

async function traverse(direction: "back" | "forward") {
  await act(async () => {
    const popped = new Promise<void>((resolve) => {
      window.addEventListener("popstate", () => resolve(), { once: true });
    });
    window.history[direction]();
    await popped;
  });
}

function openSection(category: Category) {
  navigate("/sections");
  const link = screen.getByText(category).closest(".section-column")!.querySelector("header a");
  fireEvent.click(link!);
  expect(document.querySelector("main h1")?.textContent).toBe(category);
}

function feedTitles() {
  return Array.from(document.querySelectorAll(".v2-feed-item h3"), (title) => title.textContent);
}

function filterSummary() {
  return document.querySelector(".v2-date-filter-banner span")?.textContent;
}

const ranges = [
  { timeRange: "7", label: "近 7 天", count: 7, pending: 2 },
  { timeRange: "30", label: "近 30 天", count: 12, pending: 3 },
  { timeRange: "90", label: "近 90 天", count: 23, pending: 3 },
  { timeRange: "all", label: "全部时间", count: 23, pending: 3 },
] as const;

function teachingChecks(data: PublicFeed, range: typeof ranges[number]) {
  const { timeRange, label, count, pending } = range;
  const nowMs = Date.parse(nowIso);
  const expected = filterPostsUnified(data.posts, { audience: "undergraduate", category: "教务学习", timeRange, nowMs });
  expect(expected).toHaveLength(count);
  const titles = expected.map((post) => post.title);
  return {
    section() {
      expect(screen.getByLabelText<HTMLSelectElement>("发布时间").value).toBe(timeRange);
      expect(filterSummary()).toContain(`教务学习 · ${label}（${count} 条）`);
      expect(feedTitles()).toEqual(titles);
    },
    timeline() {
      expect(document.querySelector("main h1")?.textContent).toBe("全部动态");
      expect(screen.getByText(`当前共有 ${count} 条筛选结果`)).toBeTruthy();
      fireEvent.click(document.querySelector('[aria-controls="v2-more-popover"]')!);
      const selected = Array.from(document.querySelectorAll("#v2-more-popover .selected"), (chip) => chip.textContent);
      expect(selected).toEqual(expect.arrayContaining(["教务学习", label]));
      fireEvent.keyDown(window, { key: "Escape" });
      expect(feedTitles()).toEqual(titles);
    },
    calendar() {
      expect(filterSummary()).toContain(`教务学习 · ${label}`);
      expect(document.querySelector(".v2-stat-pills strong")?.textContent).toBe("1");
      expect(document.querySelector(".v2-calendar-right .v2-page-sub")?.textContent).toContain(`全部未截止 ${pending} 项`);
      const deadlines = Array.from(document.querySelectorAll(".v2-schedule-list h3"), (title) => title.textContent);
      expect(deadlines).toEqual(selectConfirmedDeadlines(expected, nowMs, 0).map((post) => post.title));
      return deadlines;
    },
  };
}

test.runIf(existsSync(snapshot)).each(ranges)("section range $label survives timeline, calendar, back and forward", async (range) => {
  const data = undergraduateFeed();
  await mount("featured", data);
  fireEvent.click(screen.getByRole("button", { name: "学科竞赛" }));
  openSection("教务学习");
  teachingChecks(data, ranges[1]).section();
  const check = teachingChecks(data, range);
  fireEvent.change(screen.getByLabelText("发布时间"), { target: { value: range.timeRange } });
  check.section();
  navigate("/calendar");
  const direct = check.calendar();
  await traverse("back");
  check.section();
  navigate("/timeline");
  check.timeline();
  navigate("/calendar");
  expect(check.calendar()).toEqual(direct);
  await traverse("back");
  check.timeline();
  await traverse("back");
  check.section();
  await traverse("forward");
  check.timeline();
  await traverse("forward");
  expect(check.calendar()).toEqual(direct);
});

test.runIf(existsSync(snapshot)).each(ranges)("timeline drawer range $label overrides earlier section history until reset", async (range) => {
  const data = undergraduateFeed();
  await mount("sections", data, "/sections?category=教务学习");
  const defaults = teachingChecks(data, ranges[1]);
  defaults.section();
  fireEvent.change(screen.getByLabelText("发布时间"), { target: { value: "90" } });
  navigate("/timeline");
  fireEvent.click(document.querySelector(".v2-filter-trigger.mobile-only")!);
  const drawer = within(screen.getByRole("dialog"));
  fireEvent.click(drawer.getByText(range.label));
  fireEvent.click(drawer.getByText(`查看结果（${range.count} 条）`));
  const check = teachingChecks(data, range);
  check.timeline();
  await traverse("back");
  check.section();
  await traverse("forward");
  openSection("教务学习");
  check.section();
  navigate("/calendar");
  check.calendar();
  await traverse("back");
  check.section();
  await traverse("back");
  expect(screen.getByText("分板块浏览")).toBeTruthy();
  await traverse("back");
  check.timeline();
  await traverse("back");
  fireEvent.click(screen.getByRole("button", { name: "重置筛选" }));
  defaults.section();
  await traverse("forward");
  defaults.timeline();
});

test.runIf(existsSync(snapshot))("featured explicit all survives navigation and calendar reset restores page defaults", async () => {
  const data = undergraduateFeed();
  await mount("featured", data);
  expect(feedTitles()).toHaveLength(18);
  fireEvent.click(document.querySelector('[aria-controls="v2-more-popover"]')!);
  fireEvent.click(screen.getByText("全部时间"));
  navigate("/timeline");
  expect(feedTitles()).toHaveLength(115);
  openSection("教务学习");
  const check = teachingChecks(data, ranges[3]);
  check.section();
  navigate("/calendar");
  check.calendar();
  fireEvent.click(screen.getByRole("button", { name: "重置筛选" }));
  expect(filterSummary()).toBeUndefined();
  navigate("/featured");
  expect(feedTitles()).toHaveLength(18);
  openSection("教务学习");
  teachingChecks(data, ranges[1]).section();
});

test.runIf(existsSync(snapshot))("compatible competition topic survives calendar history and can be cleared separately", async () => {
  await mount("featured", undergraduateFeed());
  fireEvent.click(screen.getByRole("button", { name: "学科竞赛" }));
  openSection("科研竞赛");
  const before = feedTitles();
  expect(before).toHaveLength(5);
  navigate("/calendar");
  expect(filterSummary()).toContain("学科竞赛 · 科研竞赛 · 近 30 天");
  await traverse("back");
  expect(feedTitles()).toEqual(before);
  fireEvent.click(screen.getByLabelText("清除主题筛选：学科竞赛"));
  expect(feedTitles()).toHaveLength(6);
});

test.runIf(existsSync(snapshot))("empty teaching filters survive timeline and calendar links until a drawer reset", async () => {
  const data = undergraduateFeed();
  await mount("featured", data);
  fireEvent.click(screen.getByRole("button", { name: "学科竞赛" }));
  fireEvent.click(document.querySelector(".v2-filter-trigger.mobile-only")!);
  const drawer = within(screen.getByRole("dialog"));
  for (const label of ["科研院", "仅看未读", "近 7 天", "只看活动"]) fireEvent.click(drawer.getByText(label));
  fireEvent.click(drawer.getByRole("button", { name: /查看结果/ }));
  openSection("教务学习");
  const filters = "当前筛选 · 科研院 · 教务学习 · 仅看未读 · 近 7 天 · 只看活动";
  expect(filterSummary()).toBe(`${filters}（0 条）`);
  navigate("/timeline");
  expect(feedTitles()).toHaveLength(0);
  navigate("/calendar");
  expect(filterSummary()).toBe(filters);
  fireEvent.click(screen.getByRole("link", { name: "查看全部动态" }));
  expect(feedTitles()).toHaveLength(0);
  await traverse("back");
  expect(filterSummary()).toBe(filters);
  await traverse("back");
  expect(feedTitles()).toHaveLength(0);
  await traverse("back");
  expect(filterSummary()).toBe(`${filters}（0 条）`);
  navigate("/timeline");
  fireEvent.click(document.querySelector(".v2-filter-trigger.mobile-only")!);
  fireEvent.click(within(screen.getByRole("dialog")).getByText("重置"));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /查看结果/ }));
  navigate("/featured");
  expect(filterSummary()).toBeUndefined();
  expect(feedTitles()).toHaveLength(18);
});

test.runIf(existsSync(snapshot))("200-post reference feed agrees across the home rail, sidebar, calendar and KYY filters", async () => {
  const data = snapshotFeed();
  expect(data.sources).toHaveLength(10);
  expect(data.sources.map(({ id }) => id)).not.toContain("campus-events");
  expect(data.posts.map(({ sourceId }) => sourceId)).not.toContain("campus-events");
  await mount("featured", data);
  const nav = within(screen.getByRole("navigation", { name: "主要导航" }));
  for (const [id, label, size, total] of [
    ["all", "全部", 178, 9], ["undergraduate", "本科生", 115, 7], ["graduate", "研究生", 131, 5],
  ] as const) {
    const nowMs = Date.parse(nowIso);
    const filtered = filterPostsUnified(data.posts, { audience: id, nowMs });
    expect(filtered).toHaveLength(size);
    expect(selectWindowEvents(filtered, nowMs)).toHaveLength(0);
    fireEvent.click(within(screen.getByRole("group", { name: "切换身份" })).getByText(label));
    counts(total);
    fireEvent.click(nav.getByRole("link", { name: /日历/ }));
    counts(total);
    expect(document.querySelector(".v2-stat-pills")?.textContent).toContain("近期活动 0");
    fireEvent.click(nav.getByRole("link", { name: /精选首页/ }));
  }
  fireEvent.click(screen.getByRole("button", { name: "来源·10源" }));
  const panel = screen.getByRole("region", { name: "官方来源筛选（10 个采集源）" });
  expect(panel.textContent).not.toContain("体育学院");
  fireEvent.click(within(panel).getByText("科研院"));
  counts(2);
  fireEvent.click(screen.getByRole("button", { name: /2026-12-18，2 项截止/ }));
  expect(document.querySelectorAll(".v2-feed-item")).toHaveLength(2);
  expect(document.querySelector(".sr-only[aria-live]")?.textContent).toBe("2026-12-18 当天已收录 2 项日程");
  fireEvent.click(nav.getByRole("link", { name: /日历/ }));
  counts(2);
});

test("graduate KYY filter announces Dec 18 schedules and restores the featured count on clearing", async () => {
  await mount("featured", { ...feed, posts: [notice, ...researchDeadlines] });
  fireEvent.click(within(screen.getByRole("group", { name: "切换身份" })).getByText("研究生"));
  fireEvent.click(screen.getByRole("button", { name: `来源·${feed.sources.length}源` }));
  fireEvent.click(within(screen.getByRole("region", { name: /官方来源筛选/ })).getByText("科研院"));
  const announcement = screen.getByText("当前共有 0 条精选动态");
  expect(announcement.getAttribute("aria-live")).toBe("polite");
  fireEvent.click(screen.getByRole("button", { name: /2026-12-18，2 项截止/ }));
  expect(announcement.textContent).toBe("2026-12-18 当天已收录 2 项日程");
  fireEvent.click(screen.getByRole("button", { name: "清除日期筛选" }));
  expect(announcement.textContent).toBe("当前共有 0 条精选动态");
});

test("mobile featured preview keeps featured and upcoming deadline counts separate through filters and identity changes", async () => {
  await mount("featured", { ...feed, posts: [notice, ...researchDeadlines] });
  const identity = within(screen.getByRole("group", { name: "切换身份" }));
  fireEvent.click(identity.getByText("研究生"));
  fireEvent.click(screen.getByRole("button", { name: "筛选·10源" }));
  const drawer = within(screen.getByRole("dialog"));
  fireEvent.click(drawer.getByText("科研院"));
  function preview(total: number) {
    const summary = `精选 0 条 · 14 天截止 ${total} 项`;
    const apply = screen.getByRole("button", { name: `查看结果（${summary}）` });
    expect(apply.textContent).toContain(summary);
    return apply;
  }
  preview(2);
  fireEvent.click(drawer.getByText("只看活动"));
  preview(0);
  fireEvent.click(drawer.getByText("通知与活动"));
  fireEvent.click(preview(2));
  for (const [label, total] of [["本科生", 0], ["全部", 2], ["研究生", 2]] as const) {
    fireEvent.click(identity.getByText(label));
    fireEvent.click(document.querySelector(".v2-filter-trigger.mobile-only")!);
    fireEvent.click(preview(total));
  }
  fireEvent.click(within(screen.getByRole("navigation", { name: "手机端底部导航" })).getByText("日历"));
  counts(2);
});

test("timeline drawer previews its list count", async () => {
  await mount("timeline");
  fireEvent.click(screen.getByRole("button", { name: `筛选·${feed.sources.length}源` }));
  const drawer = within(screen.getByRole("dialog"));
  expect(drawer.getByRole("button", { name: "查看结果（2 条）" })).toBeTruthy();
  fireEvent.click(drawer.getByText("只看活动"));
  expect(drawer.getByRole("button", { name: "查看结果（1 条）" })).toBeTruthy();
});

test("a feed refresh clears a removed source and updates all source selectors", async () => {
  await mount("timeline");
  fireEvent.click(screen.getByRole("button", { name: "来源·10源" }));
  const panel = screen.getByRole("region", { name: /官方来源筛选/ });
  fireEvent.click(within(panel).getByRole("button", { name: "科研院" }));
  expect(feedTitles()).toEqual([]);

  const sources = feed.sources.filter(({ id }) => id === "jwc" || id === "gs");
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ ...feed, sources }));
  await act(async () => { window.dispatchEvent(new Event("online")); });
  expect(screen.getByRole("button", { name: "来源·2源" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "筛选·2源" })).toBeTruthy();
  expect(feedTitles()).toHaveLength(2);
  openSection("教务学习");
  const select = screen.getByRole("combobox", { name: "来源" });
  expect(within(select).getAllByRole("option").map((option) => option.textContent))
    .toEqual(["全部来源 (2)", "教务处", "研究生院"]);
});

test.runIf(existsSync(snapshot))("section navigation clears incompatible topics and preserves compatible topics across calendar", async () => {
  const data = undergraduateFeed();
  const home = await mount("featured", data);
  fireEvent.click(screen.getByRole("button", { name: "学科竞赛" }));
  expect(screen.getAllByRole("button", { name: "学科竞赛" }).some((button) => button.getAttribute("aria-pressed") === "true")).toBe(true);

  const navigation = within(screen.getByRole("navigation", { name: "主要导航" }));
  fireEvent.click(navigation.getByRole("link", { name: "分板块" }));
  const teachingBoard = [...document.querySelectorAll<HTMLElement>(".section-column")].find(
    (board) => board.textContent?.includes("教务学习"),
  );
  expect(teachingBoard?.textContent).toContain("全时段 23 条");
  const more = teachingBoard?.querySelector<HTMLAnchorElement>("header a");
  expect(more).toBeTruthy();
  fireEvent.click(more!);
  expect(screen.getByRole("heading", { name: "教务学习" })).toBeTruthy();
  expect(document.querySelectorAll(".v2-feed-item")).toHaveLength(12);
  expect(screen.queryByRole("button", { name: /清除主题筛选/ })).toBeNull();

  const titles = () => [...document.querySelectorAll(".v2-feed-item h3")].map((item) => item.textContent);
  const expected = titles();
  const summary = () => document.querySelector(".v2-date-filter-banner")?.textContent;
  expect(summary()).toContain("教务学习 · 近 30 天（12 条）");
  fireEvent.click(navigation.getByRole("link", { name: /日历/ }));
  expect(summary()).toContain("教务学习 · 近 30 天");
  fireEvent.click(navigation.getByRole("link", { name: /精选首页/ }));
  expect(summary()).toContain("教务学习 · 近 30 天");
  expect(summary()).not.toContain("学科竞赛");
  for (const path of ["/calendar", "/sections?category=教务学习", "/calendar", "/featured"]) {
    window.history.replaceState({}, "", path);
    fireEvent(window, new PopStateEvent("popstate"));
    expect(summary()).toContain("教务学习 · 近 30 天");
    if (path.startsWith("/sections")) expect(titles()).toEqual(expected);
  }
  fireEvent.click(document.querySelector(".v2-date-filter-banner button")!);
  expect(summary()).toBeUndefined();
  expect(screen.getByRole("button", { name: "学科竞赛" }).getAttribute("aria-pressed")).toBe("false");
  home.unmount();
  await mount("sections", data, "/sections?category=教务学习");
  expect(titles()).toEqual(expected);
  expect(document.querySelectorAll(".v2-feed-item")).toHaveLength(12);

  cleanup();
  localStorage.setItem(preferenceKey, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  await mount("featured", data);
  fireEvent.click(screen.getByRole("button", { name: "学科竞赛" }));
  fireEvent.click(within(screen.getByRole("navigation", { name: "主要导航" })).getByRole("link", { name: /日历/ }));
  expect(document.querySelector(".v2-stat-pills")?.textContent).toContain("14天截止 2");
  expect(document.querySelector(".v2-calendar-right .v2-page-sub")?.textContent).toContain("全部未截止 3");
  expect(document.querySelector(".v2-date-filter-banner")?.textContent).toContain("学科竞赛");
});

test("section route props and history preserve compatible filters and genuine empty results", async () => {
  const competition = { ...notice, category: "科研竞赛" as const, topics: ["学科竞赛"] };
  const data = { ...feed, posts: [competition, event] };
  const page = await mount("featured", data);
  fireEvent.click(screen.getByRole("button", { name: "学科竞赛" }));
  fireEvent.click(screen.getByRole("button", { name: `筛选·${data.sources.length}源` }));
  const drawer = within(screen.getByRole("dialog"));
  for (const label of ["科研院", "近 7 天", "只看活动", "仅看未读"]) {
    fireEvent.click(drawer.getByText(label));
  }
  fireEvent.click(drawer.getByRole("button", { name: /查看结果/ }));
  const section = (category: Category) => page.rerender(
    <PreferencesProvider>
      <CampusWorkspace view="sections" initialCategory={category} initialFeed={data} allSites={sites} />
    </PreferencesProvider>,
  );
  section("科研竞赛");
  expect(screen.getByRole("button", { name: "清除主题筛选：学科竞赛" })).toBeTruthy();
  const summary = () => document.querySelector(".v2-date-filter-banner")?.textContent;
  expect(summary()).toContain("学科竞赛 · 科研院 · 科研竞赛 · 仅看未读 · 近 7 天 · 只看活动（0 条）");
  section("教务学习");
  expect(summary()).toContain("科研院 · 教务学习 · 仅看未读 · 近 7 天 · 只看活动（0 条）");
  expect(summary()).not.toContain("学科竞赛");
  window.history.replaceState({}, "", "/sections?category=科研竞赛");
  fireEvent(window, new PopStateEvent("popstate"));
  expect(summary()).not.toContain("学科竞赛");
  expect(document.querySelectorAll(".v2-feed-item")).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "重置筛选" }));
  expect(summary()).toContain("科研竞赛 · 近 30 天");
  expect(document.querySelectorAll(".v2-feed-item").length).toBeGreaterThan(0);
});

test("mobile deadline dates select the day and restore the featured announcement on clearing", async () => {
  await mount("featured", { ...feed, posts: researchDeadlines });
  fireEvent.click(screen.getAllByRole("button", { name: /查看 2026-12-18 当天日程/ })[0]);
  expect(screen.getByText("2026-12-18 当天已收录 2 项日程")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "清除日期筛选" }));
  expect(screen.getByText("当前共有 0 条精选动态")).toBeTruthy();
});

test("selected dates intersect publication window, omit publication-only hits, and clear on month change", async () => {
  const old = { ...notice, id: "old", title: "访学申请", deadlineAt: "2026-12-17T16:00:00Z", deadlineText: "12月17日24:00", publishedAt: "2026-11-30T08:00:00+08:00" };
  await mount("featured", { ...feed, posts: [notice, old] });
  fireEvent.click(screen.getByRole("button", { name: /板块\/时间/ }));
  fireEvent.click(screen.getByText("近 7 天"));
  counts(1);
  for (const day of ["17", "14"]) {
    fireEvent.click(screen.getByRole("button", { name: `2026-12-${day}` }));
    expect(document.querySelectorAll(".v2-feed-item")).toHaveLength(0);
    expect(screen.getByRole("link", { name: "查看全部动态" })).toBeTruthy();
  }
  fireEvent.click(screen.getByLabelText("下一个月"));
  expect(document.querySelector(".v2-cal-clear-chip")).toBeNull();
  expect(document.querySelectorAll(".v2-feed-item")).toHaveLength(1);
  fireEvent.click(screen.getByLabelText("上一个月"));
  fireEvent.change(screen.getByLabelText("全局搜索"), { target: { value: "访学" } });
  expect(document.querySelector(".v2-toolbar-summary .accent")?.textContent).toBe("0");
});

test("a date with a single class of schedule offers a direct switch and keeps the selected day", async () => {
  await mount("calendar");
  fireEvent.click(screen.getByLabelText(/2026-12-15/));
  expect(screen.getByText(/12\/15 暂无截止事项，当天另有 1 项校园活动/)).toBeTruthy();
  fireEvent.click(screen.getByText("查看校园活动"));
  expect(screen.getByRole("heading", { name: event.title })).toBeTruthy();
  fireEvent.click(screen.getByLabelText(/2026-12-16/));
  expect(screen.getByText(/12\/16 暂无校园活动，当天另有 1 项截止事项/)).toBeTruthy();
  fireEvent.click(screen.getByText("查看截止事项"));
  expect(screen.getByRole("heading", { name: notice.title })).toBeTruthy();
  fireEvent.click(screen.getByLabelText("上一个月"));
  expect(document.querySelector(".v2-cal-clear-chip")).toBeNull();
  expect(screen.getByText(/全部未截止 1 项/)).toBeTruthy();
});

test("start-only events leave the recent list on the following Shanghai date", async () => {
  await mount("calendar", { ...feed, nowIso: "2026-12-16T09:00:00+08:00" });
  fireEvent.click(screen.getByRole("tab", { name: /校园活动/ }));
  expect(screen.queryByRole("heading", { name: event.title })).toBeNull();
  expect(screen.getByLabelText(/2026-12-15，1 场活动/)).toBeTruthy();
});

test.each(["/saved", "/favorites"])("%s supports roving focus and selection", async (path) => {
  await mount("favorites", feed, path);
  const user = userEvent.setup();
  const tabs = screen.getAllByRole("tab");
  tabs[0].focus();
  for (const [key, index] of [["ArrowRight", 1], ["ArrowLeft", 0], ["End", 1], ["Home", 0], ["ArrowLeft", 1]] as const) {
    await user.keyboard(`{${key}}`);
    expect(document.activeElement).toBe(tabs[index]);
    expect(tabs[index].getAttribute("aria-selected")).toBe("true");
    expect(tabs[index].tabIndex).toBe(0);
    expect(tabs[1 - index].tabIndex).toBe(-1);
  }
});

test("onboarding, filters, more, and details cycle keyboard focus and restore the opener", async () => {
  localStorage.clear();
  await mount("featured");
  const user = userEvent.setup();
  async function cycle() {
    const dialog = screen.getByRole("dialog");
    const first = document.activeElement;
    expect(dialog.contains(first)).toBe(true);
    await user.tab({ shift: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(first);
    await user.tab();
    expect(document.activeElement).toBe(first);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  }
  await cycle();
  for (const label of [`筛选·${feed.sources.length}源`, /打开更多菜单/, /阅读详情：关于本科生/]) {
    const trigger = screen.getByRole("button", { name: label });
    await user.click(trigger);
    await cycle();
    expect(document.activeElement).toBe(trigger);
  }
});

test("unread-only removal restores the next detail button and then the list heading", async () => {
  const user = userEvent.setup();
  await mount("timeline");
  await user.click(screen.getByRole("button", { name: /板块\/时间/ }));
  await user.click(screen.getByText("仅看未读"));
  const buttons = screen.getAllByRole("button", { name: /阅读详情：/ });
  for (const button of buttons) {
    await user.click(button);
    expect(button.isConnected).toBe(false);
    await user.keyboard("{Escape}");
    expect(document.activeElement).toBe(button === buttons[0] ? buttons[1] : screen.getByRole("heading", { name: "全部动态" }));
  }
});

test("reminders survive audience changes, remount, the Me deep link and direct calendar reload", async () => {
  const graduate = { ...notice, audience: ["graduate"] as Audience[] };
  const data = { ...feed, posts: [graduate] };
  const first = await mount("calendar", data);
  fireEvent.click(screen.getByLabelText(/开启截止提醒/));
  fireEvent.click(screen.getByRole("button", { name: "本科生" }));
  first.unmount();
  const second = await mount("me", data);
  const link = screen.getByRole("link", { name: /本地截止提醒/ });
  expect(link.textContent).toContain("1");
  fireEvent.click(link);
  expect(location.search).toBe("?tab=reminders");
  expect(screen.getByText(/研究生 · 跨身份保留/)).toBeTruthy();
  second.unmount();
  await mount("calendar", data, "/calendar?tab=reminders");
  expect(screen.getByRole("tab", { name: /本地提醒\s*1/ }).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByText(/研究生 · 跨身份保留/)).toBeTruthy();
});

test("writing and reloading read #1001 keeps the new read and an independent reminder list", async () => {
  const ids = Array.from({ length: 1000 }, (_, index) => `old-${index}`);
  localStorage.setItem(preferenceKey, JSON.stringify({ onboardingComplete: true, readPostIds: ids, remindedPostIds: ids.slice(0, 500) }));
  const first = await mount("timeline");
  fireEvent.click(screen.getByLabelText(`标记为已读：${notice.title}`));
  fireEvent.click(screen.getByLabelText(`设截止提醒：${notice.title}`));
  first.unmount();
  await mount("timeline");
  const restored = parsePreferences(localStorage.getItem(preferenceKey));
  expect(restored.readPostIds).toEqual([...ids.slice(1), notice.id]);
  expect(restored.remindedPostIds).toEqual([...ids.slice(1, 500), notice.id]);
  expect(screen.getByLabelText(`标记为未读：${notice.title}`)).toBeTruthy();
});

test("reminders beyond the loaded feed still count in Me and can be removed from the calendar", async () => {
  localStorage.setItem(preferenceKey, JSON.stringify({ onboardingComplete: true, remindedPostIds: ["older-id"] }));
  await mount("me");
  const link = screen.getByRole("link", { name: /本地截止提醒/ });
  expect(link.textContent).toContain("1");
  fireEvent.click(link);
  expect(screen.getByText(/通知编号 older-id/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "移除" }));
  expect(screen.getByText("还没有开启本地截止提醒")).toBeTruthy();
  expect(parsePreferences(localStorage.getItem(preferenceKey)).remindedPostIds).toEqual([]);
});

test.each([false, true])("offline refresh retains cache, advances to the deadline unless replay is fixed (%s), and recovers", async (fixedClock) => {
  vi.useFakeTimers();
  const data = { ...feed, fixedClock, nowIso: "2026-12-16T17:59:57+08:00" };
  await mount("featured", data);
  expect(document.querySelector(".v2-sidebar-sync")?.textContent).toContain("缓存截至");
  await act(async () => { await vi.advanceTimersByTimeAsync(2999); });
  expect(document.querySelectorAll(".v2-rail-deadline-item")).toHaveLength(1);
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(document.querySelectorAll(".v2-rail-deadline-item")).toHaveLength(fixedClock ? 1 : 0);
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ ...data, nowIso: fixedClock ? data.nowIso : notice.deadlineAt }));
  await act(async () => { fireEvent(window, new Event("online")); });
  expect(document.querySelector(".v2-sidebar-sync")?.textContent).toContain("更新于");
});

test("escape dismisses empty search and mobile arrows track a highlighted selected option", async () => {
  await mount("featured");
  const desktop = screen.getByLabelText("全局搜索");
  fireEvent.change(desktop, { target: { value: "ZZZ404EMPTYSEARCH" } });
  expect(screen.getByText("没有找到匹配的通知")).toBeTruthy();
  fireEvent.keyDown(desktop, { key: "Escape" });
  expect(screen.queryByLabelText("搜索结果")).toBeNull();
  fireEvent.click(screen.getByLabelText("打开搜索"));
  const mobile = screen.getByLabelText("移动端搜索");
  fireEvent.change(mobile, { target: { value: "教务" } });
  fireEvent.keyDown(mobile, { key: "ArrowDown" });
  const selected = screen.getByRole("option", { selected: true });
  expect(selected.classList.contains("active-result")).toBe(true);
  expect(mobile.getAttribute("aria-activedescendant")).toBe(selected.id);
});

test.each([["/saved", "/favorites"], ["/trending", "/ranking"], ["/me", "/favorites"], ["/calendar", "/events"]])("tracker reports %s under %s", (path, canonical) => {
  window.history.replaceState({}, "", path);
  render(<VisitTracker view={path} />);
  expect(fetch).toHaveBeenCalledWith("/api/visits", expect.objectContaining({ body: expect.stringContaining(`"path":"${canonical}"`) }));
});

test.runIf(existsSync(snapshot))("deadline precision, reminders and focus survive nested notice details", async () => {
  await mount("featured", undergraduateFeed());
  const trigger = screen.getByRole("button", { name: /展开全部 7 条截止事项/ });
  fireEvent.click(trigger);
  const panel = within(screen.getByRole("dialog", { name: "即将截止" }));
  for (const label of ["12/16 18:00 截止", "12/16 截止", "12/17 24:00 截止"]) {
    expect(panel.getByText(label)).toBeTruthy();
  }
  const bell = panel.getAllByRole("button", { name: /^开启提醒/ })[0];
  fireEvent.click(bell);
  expect(bell.getAttribute("aria-pressed")).toBe("true");
  expect(document.querySelector(".v2-right-rail .v2-rail-bell-btn")?.getAttribute("aria-pressed")).toBe("true");
  const detail = panel.getAllByRole("button", { name: /^查看截止详情/ })[0];
  fireEvent.click(detail);
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "关闭通知详情" }));
  fireEvent.keyDown(window, { key: "Escape" });
  expect(document.activeElement).toBe(detail);
  fireEvent.keyDown(window, { key: "Escape" });
  expect(document.activeElement).toBe(trigger);
  const strip = within(screen.getByRole("region", { name: "移动端近期截止摘要" }));
  fireEvent.click(strip.getByRole("link", { name: /全部 7 条/ }));
  expect(window.location.pathname).toBe("/calendar");
  expect(document.querySelector(".v2-stat-pills strong")?.textContent).toBe("7");
  expect(document.activeElement).toBe(document.querySelector("main"));
  await traverse("back");
  expect(document.activeElement).toBe(document.querySelector(".v2-mobile-deadline-head a"));
});

test("section titles precede separate source, timestamp and deadline metadata", async () => {
  await mount("sections");
  const row = screen.getByText(notice.title).closest("a")!;
  const columns = document.querySelectorAll(".section-board > .section-column");
  expect(columns).toHaveLength(4);
  expect(Array.from(columns, (column) => column.querySelector("header span")?.textContent)).toEqual([
    "教务学习",
    "奖助办事",
    "科研竞赛",
    "校园生活",
  ]);
  expect(document.querySelector(".v2-single-col.v2-sections-overview")).toBeTruthy();
  expect(row.firstElementChild?.tagName).toBe("STRONG");
  const meta = row.querySelector(".section-meta")!;
  expect(meta.firstElementChild?.textContent).toBe(notice.source);
  expect(meta.querySelector("time")?.dateTime).toBe(notice.publishedAt);
  expect(meta.querySelector(".v2-inline-deadline")?.textContent).toContain("明天截止");
});

test("sections overview omits career board while preserving career deep links and other page filters", async () => {
  const careerNotice = {
    ...notice,
    id: "career-post-1",
    category: "就业实习" as const,
    sourceId: "career",
    source: "四川大学就业指导中心",
    title: "2026 届毕业生春季双选会与就业指导公告",
    deadlineAt: undefined,
    deadlineStatus: null,
  };
  const data = { ...feed, posts: [notice, careerNotice] };

  await mount("sections", data, "/sections");
  const titles = Array.from(
    document.querySelectorAll(".section-board > .section-column > header span"),
    (node) => node.textContent,
  );
  expect(titles).toEqual(["教务学习", "奖助办事", "科研竞赛", "校园生活"]);
  expect(titles).not.toContain("就业发展");

  // Direct deep links using either display label or internal category stay functional
  window.history.replaceState({}, "", `/sections?category=${encodeURIComponent("就业发展")}`);
  fireEvent(window, new PopStateEvent("popstate"));
  expect(screen.getByRole("heading", { name: "就业发展" })).toBeTruthy();
  expect(screen.getByText(careerNotice.title)).toBeTruthy();
  expect(document.querySelector(".v2-sections-overview")).toBeNull();

  // Timeline and featured keep career notices and category filter
  fireEvent.click(within(screen.getByRole("navigation", { name: "主要导航" })).getByRole("link", { name: "全部动态" }));
  expect(screen.getByText(careerNotice.title)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /筛选/ }));
  expect(screen.getAllByRole("button", { name: "就业发展" }).length).toBeGreaterThan(0);

  fireEvent.click(within(screen.getByRole("navigation", { name: "主要导航" })).getByRole("link", { name: /^精选首页/ }));
  expect(screen.getByText(careerNotice.title)).toBeTruthy();
});

test.each(["/ranking", "/trending"])("ranking filters and results share one page column on %s", async (path) => {
  await mount("ranking", feed, path);
  const column = screen.getByRole("heading", { name: "热点榜" }).closest(".v2-single-col")!;
  expect(Array.from(column.querySelectorAll(".ranking-filter button"), (item) => item.textContent))
    .toEqual(["全部", "教务学习", "奖助办事", "科研竞赛", "校园生活", "就业发展"]);
  expect(column.querySelector(".v2-date-group-card")).toBeTruthy();
});

test("site categories share the page column and audience changes preserve all official entries", async () => {
  await mount("sites");
  const column = screen.getByRole("heading", { name: "校园网站导航" }).closest(".v2-single-col")!;
  expect(column.querySelector(".site-search-row input")).toBeTruthy();
  expect(column.querySelectorAll(".site-filter-row button")).toHaveLength(7);
  expect(column.querySelectorAll(".directory-card")).toHaveLength(37);
  fireEvent.click(screen.getByRole("button", { name: "展开其余 12 个入口" }));
  fireEvent.click(within(screen.getByRole("group", { name: "切换身份" })).getByRole("button", { name: "本科生" }));
  expect(column.querySelectorAll(".directory-card")).toHaveLength(31);
  expect(column.querySelectorAll(".source-directory-item")).toHaveLength(17);
  expect(column.querySelector(".source-directory-list")?.textContent).toContain("体育学院");
});
