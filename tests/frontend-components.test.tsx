// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from "@testing-library/react";
import { PreferencesProvider, usePreferences } from "@/components/preferences";
import { ColorThemeSwitch } from "@/components/color-theme-switch";
import { restoreColorTheme } from "@/lib/color-theme";
import { LinkReportDialog } from "@/components/link-report-dialog";
import { sites } from "@/data/sites";
import { StrictMode } from "react";
import { DeadlineList, SourceNote } from "@/components/workspace-ui";
import { posts } from "@/data/posts";
import { studentSourceLinks } from "@/lib/source-priority";
import { CampusWorkspace } from "@/components/campus-workspace";
import { sources as collectionSources } from "@/data/sources";
const pathnameState = vi.hoisted(() => ({ current: null as string | null }));
vi.mock("next/navigation", () => ({
  usePathname: () => pathnameState.current,
}));
const key = "scu24h.preferences.v2";
const legacyKey = "scu24h.preferences.v1";
beforeEach(() => {
  pathnameState.current = null;
  localStorage.clear();
  window.scrollTo = vi.fn();
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    queueMicrotask(() => this.dispatchEvent(new Event('close')));
  };
});
test('Strict Mode cleanup does not close a reopened feedback dialog', async () => {
  const onClose = vi.fn();
  render(<StrictMode><LinkReportDialog site={sites[0]} onClose={onClose} /></StrictMode>);
  await waitFor(() => expect((screen.getByRole('dialog') as HTMLDialogElement).open).toBe(true));
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', {name: '关闭反馈'}));
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
});
test('reading reminders preserves original deadline items', async () => {
  const upcoming = posts.filter(p => p.deadlineStatus === 'confirmed');
  render(<PreferencesProvider><DeadlineList posts={upcoming} now={Date.parse('2026-09-14T10:00:00+08:00')} /></PreferencesProvider>);
  await waitFor(() => expect(screen.getByText('全部已读')).toBeTruthy());
  fireEvent.click(screen.getByText('全部已读'));
  await waitFor(() => expect(screen.queryByText('全部已读')).toBeNull());
  expect(screen.getAllByRole('article').length).toBe(upcoming.length);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.theme;
  window.history.replaceState({}, "", "/");
});
test("restores the original appearance preference and keeps both theme controls in sync", () => {
  localStorage.setItem("scu24h.theme", "dark");
  window.eval(restoreColorTheme);
  expect(document.documentElement.dataset.theme).toBe("dark");

  render(<><ColorThemeSwitch /><ColorThemeSwitch compact /></>);
  const desktop = within(screen.getByRole("group", { name: "显示模式" }));
  expect(desktop.getByRole("button", { name: "深色" }).getAttribute("aria-pressed")).toBe("true");

  fireEvent.click(screen.getByRole("button", { name: "切换至浅色模式" }));
  expect(desktop.getByRole("button", { name: "浅色" }).getAttribute("aria-pressed")).toBe("true");
  expect(localStorage.getItem("scu24h.theme")).toBe("light");

  fireEvent.click(desktop.getByRole("button", { name: "深色" }));
  expect(screen.getByRole("button", { name: "切换至浅色模式" })).toBeTruthy();
  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(localStorage.getItem("scu24h.theme")).toBe("dark");
});
function Probe() {
  const { prefs, setPrefs } = usePreferences();
  return (
    <button
      onClick={() =>
        setPrefs((p) => ({
          ...p,
          favoriteSiteIds: [...p.favoriteSiteIds, "jwc"],
        }))
      }
    >
      {prefs.favoriteSiteIds.join(",") || "empty"}
    </button>
  );
}
test("loads existing favorites before writing, and retains edits after remount", async () => {
  localStorage.setItem(legacyKey, JSON.stringify({ favoriteSiteIds: ["library"] }));
  const first = render(
    <PreferencesProvider>
      <Probe />
    </PreferencesProvider>,
  );
  await screen.findByText("library");
  fireEvent.click(screen.getByText("library"));
  await waitFor(() =>
    expect(JSON.parse(localStorage.getItem(key)!).favoriteSiteIds).toEqual([
      "library",
      "jwc",
    ]),
  );
  first.unmount();
  render(
    <PreferencesProvider>
      <Probe />
    </PreferencesProvider>,
  );
  await screen.findByText("library,jwc");
});
test("corrupt or unavailable storage does not stop session interaction", async () => {
  localStorage.setItem(key, "{bad");
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw Error("unavailable");
  });
  render(
    <PreferencesProvider>
      <Probe />
    </PreferencesProvider>,
  );
  await waitFor(() => expect(screen.getByText("empty")).toBeTruthy());
  fireEvent.click(screen.getByText("empty"));
  await screen.findByText("jwc");
});
test.each([429, 503])(
  "feedback %i preserves text and permits retry",
  async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status }));
    render(<LinkReportDialog site={sites[0]} onClose={() => {}} />);
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "打不开的链接" },
    });
    fireEvent.click(screen.getByRole("button", { name: "提交反馈" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(
      status === 429 ? "明天再试" : "暂不可用",
    );
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe(
      "打不开的链接",
    );
    expect(
      (screen.getByRole("button", { name: "提交反馈" }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  },
);
test("successful feedback displays receipt", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 201 }));
  render(<LinkReportDialog site={sites[0]} onClose={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "提交反馈" }));
  await screen.findByText("反馈已收到");
});

test("first visit requires an identity and exposes all six navigation modes", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  render(<PreferencesProvider><CampusWorkspace view="timeline" allSites={sites} initialFeed={{ posts, sources: [], lastUpdatedAt: "2026-09-08T08:00:00+08:00", source: "cache", rankingAvailable: false, nowIso: "2026-09-08T10:00:00+08:00" }} /></PreferencesProvider>);
  expect(await screen.findByRole("dialog", { name: "先选择你的身份" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /我是本科生/ }));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "先选择你的身份" })).toBeNull());
  expect(JSON.parse(localStorage.getItem(key)!).onboardingComplete).toBe(true);
  for (const label of ["精选", "全部动态", "分板块", "热点榜", "校园网站", "我的收藏"]) expect(screen.getAllByRole("link", { name: label })).toHaveLength(2);
  for (const link of screen.getAllByRole("link", { name: "全部动态" })) expect(link.getAttribute("href")).toBe("/timeline");
});

test("an empty successful feed renders without invalid date errors", () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  render(<PreferencesProvider><CampusWorkspace view="timeline" allSites={sites} initialFeed={{ posts: [], sources: [], lastUpdatedAt: "", source: "supabase", rankingAvailable: false, nowIso: "2026-10-14T10:00:00+08:00" }} /></PreferencesProvider>);
  expect(screen.getByText("暂无已发布通知")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "全部动态" })).toBeTruthy();
  const sourceSelector = screen.getByRole("combobox", { name: "来源" }) as HTMLSelectElement;
  expect([...sourceSelector.options].map(option => option.value)).toEqual(expect.arrayContaining(["gs", "tuanwei"]));
});

test("clearing global search closes the results while returning focus to the input", () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  const { container } = render(<PreferencesProvider><CampusWorkspace view="timeline" allSites={sites} initialFeed={{ posts, sources: [], lastUpdatedAt: posts[0].updatedAt, source: "supabase", rankingAvailable: false, nowIso: "2026-10-14T10:00:00+08:00" }} /></PreferencesProvider>);
  const input = screen.getByRole("textbox", { name: "全局搜索" });
  fireEvent.change(input, { target: { value: "电子图像" } });
  expect(container.querySelector(".search-popover")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "清空搜索" }));
  expect((input as HTMLInputElement).value).toBe("");
  expect(document.activeElement).toBe(input);
  expect(container.querySelector(".search-popover")).toBeNull();
});

test("timeline sorts an unsorted feed by the official publication instant", async () => {
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", campus: "all", onboardingComplete: true }));
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  const older = { ...posts[0], id: "older", title: "较早发布的通知", publishedAt: "2026-09-08T08:00:00+08:00", publishedPrecision: "datetime" as const };
  const newer = { ...posts[0], id: "newer", title: "较晚发布的通知", publishedAt: "2026-09-08T10:00:00+08:00", publishedPrecision: "datetime" as const };
  render(<PreferencesProvider><CampusWorkspace view="timeline" allSites={sites} initialFeed={{ posts: [older, newer], sources: [], lastUpdatedAt: newer.publishedAt, source: "cache", rankingAvailable: false, nowIso: "2026-09-08T12:00:00+08:00" }} /></PreferencesProvider>);
  const newerLink = await screen.findByRole("link", { name: "较晚发布的通知" });
  const olderLink = screen.getByRole("link", { name: "较早发布的通知" });
  expect(newerLink.compareDocumentPosition(olderLink) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test("topic chips have a stable order and changing category clears a stale topic", async () => {
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", campus: "all", onboardingComplete: true }));
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  const base = { ...posts[0], publishedAt: "2026-09-08T10:00:00+08:00" };
  const items = [
    { ...base, id: "contest", title: "外语能力竞赛通知", category: "科研竞赛" as const, topics: ["学科竞赛"] },
    { ...base, id: "course", title: "小语种课程报名通知", category: "教务学习" as const, topics: ["课程培养"] },
  ];
  render(<PreferencesProvider><CampusWorkspace view="timeline" allSites={sites} initialFeed={{ posts: items, sources: [], lastUpdatedAt: base.publishedAt, source: "cache", rankingAvailable: false, nowIso: "2026-09-08T12:00:00+08:00" }} /></PreferencesProvider>);
  const course = await screen.findByRole("button", { name: "课程培养" });
  const contest = screen.getByRole("button", { name: "学科竞赛" });
  expect(course.compareDocumentPosition(contest) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.click(contest);
  expect(screen.queryByRole("link", { name: "小语种课程报名通知" })).toBeNull();
  fireEvent.change(screen.getByRole("combobox", { name: "类别" }), { target: { value: "教务学习" } });
  expect(screen.getByRole("link", { name: "小语种课程报名通知" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "学科竞赛" })).toBeNull();
});

test("workspace navigation reuses the feed and follows history and category links", async () => {
  const fetchMock = vi.fn().mockRejectedValue(new Error("offline"));
  vi.stubGlobal("fetch", fetchMock);
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  render(<PreferencesProvider><CampusWorkspace view="timeline" allSites={sites} initialFeed={{ posts, sources: [], lastUpdatedAt: posts[0].updatedAt, source: "cache", rankingAvailable: false, nowIso: "2026-09-08T12:00:00+08:00" }} /></PreferencesProvider>);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const feedRequests = () => fetchMock.mock.calls.filter(([url]) => url === "/api/posts").length;
  const initialRequests = feedRequests();
  fireEvent.click(screen.getAllByRole("link", { name: "分板块" })[0]);
  expect(screen.getByRole("heading", { name: "分板块浏览" })).toBeTruthy();
  expect(window.location.pathname).toBe("/sections");
  fireEvent.click(screen.getAllByRole("link", { name: "查看更多" })[0]);
  expect(screen.getByRole("heading", { name: "教务学习" })).toBeTruthy();
  expect(new URLSearchParams(window.location.search).get("category")).toBe("教务学习");
  fireEvent.click(screen.getByRole("link", { name: "返回全部板块" }));
  expect(screen.getByRole("heading", { name: "分板块浏览" })).toBeTruthy();
  fireEvent.click(screen.getAllByRole("link", { name: "校园网站" })[0]);
  expect(screen.getByRole("heading", { name: "校园网站导航" })).toBeTruthy();
  fireEvent.click(screen.getAllByRole("link", { name: "热点榜" })[0]);
  expect(screen.getByRole("heading", { name: "热点榜" })).toBeTruthy();
  window.history.replaceState({}, "", "/sections?category=" + encodeURIComponent("生活服务"));
  fireEvent(window, new PopStateEvent("popstate"));
  expect(screen.getByRole("heading", { name: "校园生活" })).toBeTruthy();
  window.history.replaceState({}, "", "/timeline");
  fireEvent(window, new PopStateEvent("popstate"));
  expect(screen.getByRole("heading", { name: "全部动态" })).toBeTruthy();
  expect(feedRequests()).toBe(initialRequests);
});

test("favorites collect notices and sites, persist across reloads and ignore browsing filters", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", campus: "wangjiang", onboardingComplete: true }));
  const savedPost = { ...posts[0], id: "saved-post", title: "江安校区收藏测试通知", audience: ["all"] as typeof posts[0]["audience"], campus: ["jiangan"] as typeof posts[0]["campus"], publishedAt: "2026-09-08T08:00:00+08:00" };
  const initialFeed = { posts: [savedPost], sources: [], lastUpdatedAt: savedPost.updatedAt, source: "cache" as const, rankingAvailable: false, nowIso: "2026-09-08T12:00:00+08:00" };
  const first = render(<PreferencesProvider><CampusWorkspace view="timeline" allSites={sites} initialFeed={initialFeed} /></PreferencesProvider>);
  const save = await screen.findByRole("button", { name: `收藏通知：${savedPost.title}` });
  expect(screen.queryByRole("combobox", { name: /校区/ })).toBeNull();
  expect(screen.queryByRole("button", { name: "有截止日期" })).toBeNull();
  expect(screen.queryByRole("button", { name: "只看收藏通知" })).toBeNull();
  expect(screen.queryByRole("heading", { name: "近期截止" })).toBeNull();
  fireEvent.click(save);
  fireEvent.click(screen.getAllByRole("link", { name: "校园网站" })[0]);
  fireEvent.click(screen.getByRole("button", { name: "收藏教务处" }));
  await waitFor(() => expect(JSON.parse(localStorage.getItem(key)!).favoritePostIds).toContain(savedPost.id));
  fireEvent.click(screen.getAllByRole("link", { name: "我的收藏" })[0]);
  expect(window.location.pathname).toBe("/favorites");
  expect(screen.getByRole("link", { name: savedPost.title })).toBeTruthy();
  fireEvent.click(screen.getByRole("tab", { name: /校园网站/ }));
  expect(screen.getByRole("button", { name: "取消收藏教务处" })).toBeTruthy();
  first.unmount();
  render(<PreferencesProvider><CampusWorkspace view="favorites" allSites={sites} initialFeed={{ ...initialFeed, nowIso: "2026-10-14T12:00:00+08:00" }} /></PreferencesProvider>);
  await screen.findByRole("button", { name: `取消收藏：${savedPost.title}` });
  expect(screen.getByRole("link", { name: savedPost.title })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: `取消收藏：${savedPost.title}` }));
  expect(screen.getByText("暂无收藏的通知")).toBeTruthy();
});

test("only confirmed valid deadlines appear beside notice titles", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  const base = { ...posts[0], audience: ["all"] as typeof posts[0]["audience"], publishedAt: "2026-09-08T08:00:00+08:00" };
  const items = [
    { ...base, id: "confirmed", title: "已确认截止的通知", deadlineStatus: "confirmed" as const, deadlineAt: "2026-09-11T23:59:00+08:00" },
    { ...base, id: "pending", title: "尚待确认的通知", deadlineStatus: "pending" as const, deadlineAt: "2026-09-11T23:59:00+08:00" },
    { ...base, id: "missing", title: "未注明截止的通知", deadlineStatus: null, deadlineAt: undefined },
    { ...base, id: "invalid", title: "截止日期无效的通知", deadlineStatus: "confirmed" as const, deadlineAt: "invalid" },
  ];
  render(<PreferencesProvider><CampusWorkspace view="timeline" allSites={sites} initialFeed={{ posts: items, sources: [], lastUpdatedAt: base.updatedAt, source: "cache", rankingAvailable: false, nowIso: "2026-09-08T12:00:00+08:00" }} /></PreferencesProvider>);
  const confirmedTitle = await screen.findByRole("link", { name: /已确认截止的通知/ });
  expect(within(confirmedTitle).getByText("还剩 3 天")).toBeTruthy();
  for (const title of ["尚待确认的通知", "未注明截止的通知", "截止日期无效的通知"]) {
    expect(screen.getByRole("link", { name: title }).querySelector(".post-deadline")).toBeNull();
  }
  expect(screen.getAllByText("还剩 3 天")).toHaveLength(1);
});

test("featured, all updates and monthly events share navigation, history and favorites", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  const base = { ...posts[0], publishedAt: "2026-10-14T09:00:00+08:00", deadlineAt: undefined, deadlineStatus: null, audience: ["all"] as typeof posts[0]["audience"] };
  const items = [{ ...base, id: "selected", title: "本科生选课安排通知" }, { ...base, id: "general", title: "学院工作总结会议" }, { ...base, id: "event", title: "校园艺术作品展", contentKind: "event" as const, eventStartAt: "2026-09-18T09:00:00+08:00", eventEndAt: "2026-10-31T17:00:00+08:00", eventLocation: "望江校区博物馆" }];
  render(<PreferencesProvider><CampusWorkspace view="featured" allSites={sites} initialFeed={{ posts: items, sources: [], lastUpdatedAt: base.publishedAt, source: "cache", rankingAvailable: false, nowIso: "2026-10-15T12:00:00+08:00" }} /></PreferencesProvider>);
  expect(await screen.findByRole("heading", { name: "精选" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "学院工作总结会议" })).toBeNull();
  fireEvent.click(screen.getAllByRole("link", { name: "全部动态" })[0]);
  expect(screen.getByRole("link", { name: "学院工作总结会议" })).toBeTruthy();
  expect(document.title).toBe("全部动态｜万事屋");
  fireEvent.click(screen.getByRole("link", { name: "查看全部" }));
  expect(window.location.pathname).toBe("/events");
  expect(screen.getByRole("heading", { name: "校园活动" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "校园艺术作品展" })).toBeTruthy();
  window.history.replaceState({}, "", "/");
  fireEvent(window, new PopStateEvent("popstate"));
  expect(screen.getByRole("heading", { name: "精选" })).toBeTruthy();
});

test("featured is a publication timeline with a separate deadline panel for student actions", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  const base = { ...posts[0], audience: ["all"] as typeof posts[0]["audience"], contentKind: "notice" as const, deadlineStatus: "confirmed" as const };
  const items = [
    { ...base, id: "old-soon", title: "医保缴费通知", publishedAt: "2026-08-01T08:00:00+08:00", deadlineAt: "2026-10-16T18:00:00+08:00" },
    { ...base, id: "new", title: "最美课堂笔记大赛", publishedAt: "2026-10-15T09:00:00+08:00", deadlineAt: "2026-10-29T18:00:00+08:00" },
    { ...base, id: "older", title: "助学金学生申请通知", publishedAt: "2026-10-12T08:00:00+08:00", deadlineAt: "2026-10-18T18:00:00+08:00" },
  ];
  render(<PreferencesProvider><CampusWorkspace view="featured" allSites={sites} initialFeed={{ posts: items, sources: [], lastUpdatedAt: items[1].publishedAt, source: "cache", rankingAvailable: false, nowIso: "2026-10-15T12:00:00+08:00" }} /></PreferencesProvider>);
  const panel = await screen.findByRole("region", { name: "即将截止的学生事项" });
  const reminders = within(panel).getAllByRole("link");
  expect(reminders.map((link) => link.textContent)).toEqual([
    expect.stringContaining("医保缴费通知"), expect.stringContaining("助学金学生申请通知"), expect.stringContaining("最美课堂笔记大赛"),
  ]);
  expect(within(panel).getByText("还剩 14 天")).toBeTruthy();
  const headings = screen.getAllByRole("heading", { level: 3 });
  expect(headings.map((heading) => heading.textContent)).toEqual([
    expect.stringContaining("最美课堂笔记大赛"),
    expect.stringContaining("助学金学生申请通知"),
    expect.stringContaining("医保缴费通知"),
  ]);
  fireEvent.change(screen.getByRole("combobox", { name: "发布时间" }), { target: { value: "30" } });
  const filteredHeadings = screen.getAllByRole("heading", { level: 3 });
  expect(filteredHeadings.map((heading) => heading.textContent)).toEqual([
    expect.stringContaining("最美课堂笔记大赛"),
    expect.stringContaining("助学金学生申请通知"),
  ]);
  expect(within(panel).getAllByRole("link").map((link) => link.textContent)).toEqual([
    expect.stringContaining("医保缴费通知"), expect.stringContaining("助学金学生申请通知"), expect.stringContaining("最美课堂笔记大赛"),
  ]);
});

test("returning from feedback and mobile brand navigation stay synchronized with featured and reset scroll", async () => {
  const fetchMock = vi.fn(async (url: string) => {
    if (url === "/api/feedback") return { ok: true, status: 201 };
    throw new Error("offline");
  });
  vi.stubGlobal("fetch", fetchMock);
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  window.history.replaceState({}, "", "/featured");
  const initialFeed = { posts, sources: [], lastUpdatedAt: posts[0].updatedAt, source: "cache" as const, rankingAvailable: false, nowIso: "2026-09-08T12:00:00+08:00" };
  const { container } = render(<PreferencesProvider><CampusWorkspace view="featured" allSites={sites} initialFeed={initialFeed} /></PreferencesProvider>);
  expect(await screen.findByRole("heading", { name: "精选" })).toBeTruthy();
  const feedRequests = () => fetchMock.mock.calls.filter(([url]) => url === "/api/posts").length;
  const initialFeedRequests = feedRequests();
  const scrollSpy = vi.mocked(window.scrollTo);
  scrollSpy.mockClear();

  // Desktop: /featured -> feedback -> "继续浏览校园动态" returns to /featured
  fireEvent.click(screen.getAllByRole("link", { name: "反馈与建议" })[0]);
  expect(window.location.pathname).toBe("/feedback");
  expect(screen.getByRole("heading", { name: "说说你的想法" })).toBeTruthy();
  expect(scrollSpy).toHaveBeenLastCalledWith({ top: 0, left: 0, behavior: "instant" });

  fireEvent.click(screen.getByRole("link", { name: "继续浏览校园动态" }));
  expect(window.location.pathname).toBe("/featured");
  expect(screen.getByRole("heading", { name: "精选" })).toBeTruthy();
  expect(document.title).toBe("精选｜万事屋");
  expect(scrollSpy).toHaveBeenCalledTimes(2);

  // Success state: submit feedback -> "返回精选" returns to /featured
  fireEvent.click(screen.getAllByRole("link", { name: "反馈与建议" })[0]);
  fireEvent.change(screen.getByLabelText("想说点什么？"), { target: { value: "希望继续保持快速切换体验" } });
  fireEvent.click(screen.getByRole("button", { name: "发送反馈" }));
  await screen.findByText("反馈已收到");
  fireEvent.click(screen.getByRole("link", { name: "返回精选" }));
  expect(window.location.pathname).toBe("/featured");
  expect(screen.getByRole("heading", { name: "精选" })).toBeTruthy();

  // Mobile: / -> "全部动态" -> mobile header brand returns to / and "精选"
  window.history.replaceState({}, "", "/");
  fireEvent(window, new PopStateEvent("popstate"));
  const scrollCallsBeforeTimeline = scrollSpy.mock.calls.length;
  fireEvent.click(screen.getAllByRole("link", { name: "全部动态" })[1]);
  expect(window.location.pathname).toBe("/timeline");
  expect(screen.getByRole("heading", { name: "全部动态" })).toBeTruthy();
  expect(scrollSpy).toHaveBeenCalledTimes(scrollCallsBeforeTimeline + 1);
  expect(scrollSpy).toHaveBeenLastCalledWith({ top: 0, left: 0, behavior: "instant" });

  const mobileBrand = container.querySelector(".mobile-workspace-header a.workspace-brand");
  expect(mobileBrand).toBeTruthy();
  fireEvent.click(mobileBrand!);
  expect(window.location.pathname).toBe("/");
  expect(screen.getByRole("heading", { name: "精选" })).toBeTruthy();
  expect(scrollSpy).toHaveBeenCalledTimes(scrollCallsBeforeTimeline + 2);
  expect(feedRequests()).toBe(initialFeedRequests);
});

test("router pathname updates sync workspace view even when route props do not change and modifier clicks are preserved", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  pathnameState.current = "/featured";
  window.history.replaceState({}, "", "/featured");
  const initialFeed = { posts, sources: [], lastUpdatedAt: posts[0].updatedAt, source: "cache" as const, rankingAvailable: false, nowIso: "2026-09-08T12:00:00+08:00" };
  const tree = () => <PreferencesProvider><CampusWorkspace view="featured" allSites={sites} initialFeed={initialFeed} /></PreferencesProvider>;
  const { container, rerender } = render(tree());
  expect(await screen.findByRole("heading", { name: "精选" })).toBeTruthy();

  // Simulate pushState to /feedback followed by Next.js router syncing pathname back to /featured with unchanged view prop
  fireEvent.click(screen.getAllByRole("link", { name: "反馈与建议" })[0]);
  pathnameState.current = "/feedback";
  rerender(tree());
  expect(screen.getByRole("heading", { name: "说说你的想法" })).toBeTruthy();

  window.history.replaceState({}, "", "/featured");
  pathnameState.current = "/featured";
  rerender(tree());
  expect(screen.getByRole("heading", { name: "精选" })).toBeTruthy();

  // Modifier clicks and non-primary mouse buttons keep native browser navigation (no preventDefault, no SPA hijack)
  const timelineLink = screen.getAllByRole("link", { name: "全部动态" })[0];
  const shiftClick = new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true });
  timelineLink.dispatchEvent(shiftClick);
  expect(shiftClick.defaultPrevented).toBe(false);
  expect(screen.getByRole("heading", { name: "精选" })).toBeTruthy();

  const mobileBrand = container.querySelector(".mobile-workspace-header a.workspace-brand")!;
  fireEvent.click(screen.getAllByRole("link", { name: "全部动态" })[0]);
  expect(screen.getByRole("heading", { name: "全部动态" })).toBeTruthy();
  const cmdClick = new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true });
  mobileBrand.dispatchEvent(cmdClick);
  expect(cmdClick.defaultPrevented).toBe(false);
  expect(screen.getByRole("heading", { name: "全部动态" })).toBeTruthy();

  // Browser back/forward restores view without forcing scroll reset
  const scrollSpy = vi.mocked(window.scrollTo);
  const callsBeforePopstate = scrollSpy.mock.calls.length;
  window.history.replaceState({}, "", "/sections?category=" + encodeURIComponent("科研竞赛"));
  fireEvent(window, new PopStateEvent("popstate"));
  expect(screen.getByRole("heading", { name: "科研竞赛" })).toBeTruthy();
  expect(scrollSpy).toHaveBeenCalledTimes(callsBeforePopstate);
});

test("featured removes the common-sources panel while preserving audience filtering and sites navigation", async () => {
  const fetchMock = vi.fn().mockRejectedValue(new Error("offline"));
  vi.stubGlobal("fetch", fetchMock);
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  window.history.replaceState({}, "", "/featured");
  const base = { ...posts[0], publishedAt: "2026-10-14T09:00:00+08:00", deadlineAt: undefined, deadlineStatus: null };
  const items = [
    { ...base, id: "ug-post", sourceId: "jwc", source: "四川大学教务处", title: "本科生选课安排通知", audience: ["undergraduate"] as typeof posts[0]["audience"] },
    { ...base, id: "grad-post", sourceId: "gs", source: "四川大学研究生院", title: "研究生选课安排通知", audience: ["graduate"] as typeof posts[0]["audience"] },
  ];
  const { container } = render(<PreferencesProvider><CampusWorkspace view="featured" allSites={sites} initialFeed={{ posts: items, sources: [], lastUpdatedAt: base.publishedAt, source: "cache", rankingAvailable: false, nowIso: "2026-10-15T12:00:00+08:00" }} /></PreferencesProvider>);

  expect(await screen.findByRole("heading", { name: "精选" })).toBeTruthy();
  expect(screen.queryByRole("region", { name: "常用官方来源" })).toBeNull();
  expect(screen.queryByText("常用来源")).toBeNull();
  expect(screen.queryByRole("link", { name: "全部官网入口" })).toBeNull();
  expect(screen.queryByText(/已启用 \d+ 个通知采集源/)).toBeNull();
  expect(container.querySelector(".featured-sources")).toBeNull();
  expect(screen.getByRole("link", { name: "本科生选课安排通知" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "研究生选课安排通知" })).toBeNull();

  // Switching audience updates notice filtering while keeping the common-sources block absent
  fireEvent.click(screen.getByRole("button", { name: "研究生" }));
  expect(screen.getByRole("link", { name: "研究生选课安排通知" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "本科生选课安排通知" })).toBeNull();
  expect(screen.queryByRole("region", { name: "常用官方来源" })).toBeNull();

  const feedRequests = () => fetchMock.mock.calls.filter(([url]) => url === "/api/posts").length;
  const initialRequests = feedRequests();
  const scrollSpy = vi.mocked(window.scrollTo);
  scrollSpy.mockClear();

  // Regular sidebar navigation to /sites remains intact with expandable 17-source directory
  fireEvent.click(screen.getAllByRole("link", { name: "校园网站" })[0]);
  expect(window.location.pathname).toBe("/sites");
  expect(screen.getByRole("heading", { name: "校园网站导航" })).toBeTruthy();
  const collapsedDirectory = screen.getByRole("region", { name: "官方来源目录" });
  expect(within(collapsedDirectory).getByRole("button", { name: `展开其余 ${studentSourceLinks.length - 5} 个入口` }).getAttribute("aria-expanded")).toBe("false");
  expect(within(collapsedDirectory).getAllByRole("link")).toHaveLength(5);
  expect(scrollSpy).toHaveBeenCalledTimes(1);
  expect(scrollSpy).toHaveBeenLastCalledWith({ top: 0, left: 0, behavior: "instant" });

  const callsBeforePopstate = scrollSpy.mock.calls.length;
  window.history.replaceState({}, "", "/featured");
  fireEvent(window, new PopStateEvent("popstate"));
  expect(screen.getByRole("heading", { name: "精选" })).toBeTruthy();
  expect(screen.queryByRole("region", { name: "常用官方来源" })).toBeNull();
  expect(scrollSpy).toHaveBeenCalledTimes(callsBeforePopstate);
  expect(feedRequests()).toBe(initialRequests);
});

test("sites default view exposes expandable 17-source directory without polluting filters, and mobile drawer exposes restricted sources", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  render(<PreferencesProvider><CampusWorkspace view="sites" allSites={sites} initialFeed={{ posts, sources: [], lastUpdatedAt: posts[0].updatedAt, source: "cache", rankingAvailable: false, nowIso: "2026-10-15T12:00:00+08:00" }} /></PreferencesProvider>);

  const directory = await screen.findByRole("region", { name: "官方来源目录" });
  expect(within(directory).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(studentSourceLinks.slice(0, 5).map((item) => item.url));

  expect(within(directory).getByText(/共 17 个官网入口/)).toBeTruthy();
  const toggle = within(directory).getByRole("button", { name: `展开其余 ${studentSourceLinks.length - 5} 个入口` });
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  const allDirectoryLinks = within(directory).getAllByRole("link");
  expect(allDirectoryLinks).toHaveLength(studentSourceLinks.length);
  expect(allDirectoryLinks.map((link) => link.getAttribute("href"))).toEqual(studentSourceLinks.map((item) => item.url));
  expect(within(directory).getAllByText("官网可能要求访问验证")).toHaveLength(2);

  // Searching or switching to favorites hides the default directory and keeps counts unpolluted
  const siteSearch = screen.getByRole("textbox", { name: "搜索校园网站" });
  fireEvent.change(siteSearch, { target: { value: "图书馆" } });
  expect(screen.queryByRole("region", { name: "官方来源目录" })).toBeNull();
  expect(screen.getByText("1 个入口")).toBeTruthy();
  fireEvent.change(siteSearch, { target: { value: "" } });
  expect(screen.getByRole("region", { name: "官方来源目录" })).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "我的收藏" }));
  expect(screen.queryByRole("region", { name: "官方来源目录" })).toBeNull();
  expect(screen.getByText("0 个入口")).toBeTruthy();

  // Mobile settings drawer provides direct access to restricted sources
  fireEvent.click(screen.getByRole("button", { name: "打开身份设置" }));
  const mobileDialog = screen.getByRole("dialog", { name: "身份设置" });
  const restrictedLinks = within(mobileDialog).getAllByRole("link");
  expect(restrictedLinks.map((link) => link.getAttribute("href"))).toEqual([
    studentSourceLinks.find((item) => item.id === "gs")!.url,
    studentSourceLinks.find((item) => item.id === "tuanwei")!.url,
  ]);
  expect(within(mobileDialog).getAllByText("官网可能要求访问验证")).toHaveLength(2);
});

test("source status panel excludes stale registrations and uses current names", () => {
  const stale = collectionSources.map(({ id }) => ({ id, name: "历史名称", lastSuccessAt: null, consecutiveFailures: 0 }));
  render(<SourceNote sources={stale} now={Date.now()} />);
  const panel = screen.getByLabelText("公开来源采集状态");
  expect(panel.querySelectorAll("p")).toHaveLength(11);
  expect(panel.textContent).toContain("四川大学体育学院");
  expect(panel.textContent).not.toMatch(/历史名称|财务处|档案馆|后勤保障部|出版社|保卫处|心理健康教育中心/);
});

test("timeline source filter lists only the current enabled collection sources", () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  render(<PreferencesProvider><CampusWorkspace view="timeline" allSites={sites} initialFeed={{ posts: [], sources: [], lastUpdatedAt: "", source: "cache", rankingAvailable: false, nowIso: "2026-12-14T12:00:00+08:00" }} /></PreferencesProvider>);

  const sourceFilter = screen.getByRole("combobox", { name: "来源" });
  const options = within(sourceFilter).getAllByRole("option").map((option) => option.textContent);
  expect(options).toHaveLength(12);
  expect(options).toContain("体育学院");
  expect(options).not.toContain("校园活动预告");
  const enabledIds = new Set(collectionSources.filter((source) => source.enabled).map((source) => source.id));
  expect(options.slice(1).sort()).toEqual(studentSourceLinks.filter((source) => enabledIds.has(source.id)).map((source) => source.name).sort());
  const stoppedIds = new Set(collectionSources.filter((source) => !source.enabled).map((source) => source.id));
  for (const source of studentSourceLinks.filter((item) => stoppedIds.has(item.id))) expect(options).not.toContain(source.name);
});

test("timeline and sections show historical notices without restoring stopped or unknown sources to filters", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  const base = { ...posts[0], audience: ["all"] as typeof posts[0]["audience"], deadlineAt: undefined, deadlineStatus: null };
  const items = [
    { ...base, id: "jwc-older", sourceId: "jwc", source: "四川大学教务处", category: "教务学习" as const, title: "教务处较早通知", publishedAt: "2026-10-14T08:00:00+08:00" },
    { ...base, id: "logistics-newer", sourceId: "logistics", source: "四川大学后勤保障部", category: "生活服务" as const, title: "后勤保障部最新通知", publishedAt: "2026-10-14T11:00:00+08:00" },
    { ...base, id: "unknown-source", sourceId: "custom-college", source: "自定义学院", category: "生活服务" as const, title: "未知来源通知", publishedAt: "2026-10-14T09:00:00+08:00" },
  ];
  render(<PreferencesProvider><CampusWorkspace view="timeline" allSites={sites} initialFeed={{ posts: items, sources: [], lastUpdatedAt: items[1].publishedAt, source: "cache", rankingAvailable: false, nowIso: "2026-10-15T12:00:00+08:00" }} /></PreferencesProvider>);

  const enabledIds = new Set(collectionSources.filter((source) => source.enabled).map((source) => source.id));
  const expectedOrder = ["all", ...studentSourceLinks.filter((item) => enabledIds.has(item.id)).map((item) => item.id)];
  const timelineSourceSelect = await screen.findByRole("combobox", { name: "来源" }) as HTMLSelectElement;
  expect([...timelineSourceSelect.options].map((option) => option.value)).toEqual(expectedOrder);
  expect(screen.getByText("自定义学院")).toBeTruthy();

  // Full timeline stays chronological regardless of source priority
  const logisticsLink = screen.getByRole("link", { name: "后勤保障部最新通知" });
  const jwcLink = screen.getByRole("link", { name: "教务处较早通知" });
  expect(logisticsLink.compareDocumentPosition(jwcLink) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  expect(screen.queryByRole("option", { name: "后勤保障部" })).toBeNull();
  expect(screen.queryByRole("option", { name: "自定义学院" })).toBeNull();

  fireEvent.click(screen.getAllByRole("link", { name: "分板块" })[0]);
  const lifeCard = screen.getByText("校园生活").closest("section")!;
  fireEvent.click(within(lifeCard).getByRole("link", { name: "查看更多" }));
  const sectionSourceSelect = screen.getByRole("combobox", { name: "来源" }) as HTMLSelectElement;
  expect([...sectionSourceSelect.options].map((option) => option.value)).toEqual(expectedOrder);
  expect(screen.getByRole("link", { name: "后勤保障部最新通知" })).toBeTruthy();
});

test("featured defaults to all publication times for ongoing events and upcoming deadlines, while timeline and sections keep 30-day default", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  const base = { ...posts[0], audience: ["all"] as typeof posts[0]["audience"], deadlineAt: undefined, deadlineStatus: null };
  const items = [
    { ...base, id: "old-ongoing-event", sourceId: "campus-events", source: "四川大学校园活动预告", category: "生活服务" as const, contentKind: "event" as const, title: "跨月校园科技文化展", publishedAt: "2026-08-20T09:00:00+08:00", eventStartAt: "2026-09-01T09:00:00+08:00", eventEndAt: "2026-10-30T17:00:00+08:00" },
    { ...base, id: "old-upcoming-deadline", sourceId: "jwc", source: "四川大学教务处", category: "教务学习" as const, contentKind: "notice" as const, title: "四六级补报名学生确认通知", publishedAt: "2026-08-15T09:00:00+08:00", deadlineStatus: "confirmed" as const, deadlineAt: "2026-10-20T18:00:00+08:00" },
    { ...base, id: "old-stale-notice", sourceId: "jwc", source: "四川大学教务处", category: "教务学习" as const, contentKind: "notice" as const, title: "较早选课说明通知", publishedAt: "2026-08-10T09:00:00+08:00" },
    { ...base, id: "recent-notice", sourceId: "xgb", source: "四川大学党委学生工作部", category: "校园办事" as const, contentKind: "notice" as const, title: "本科生奖学金评定通知", publishedAt: "2026-10-12T09:00:00+08:00" },
  ];
  render(<PreferencesProvider><CampusWorkspace view="featured" allSites={sites} initialFeed={{ posts: items, sources: [], lastUpdatedAt: items[3].publishedAt, source: "cache", rankingAvailable: false, nowIso: "2026-10-15T12:00:00+08:00" }} /></PreferencesProvider>);

  const featuredTimeSelect = await screen.findByRole("combobox", { name: "发布时间" }) as HTMLSelectElement;
  expect(featuredTimeSelect.value).toBe("all");
  const featuredHeadings = () => screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent);
  expect(featuredHeadings()).toEqual([
    expect.stringContaining("本科生奖学金评定通知"),
    expect.stringContaining("跨月校园科技文化展"),
    expect.stringContaining("四六级补报名学生确认通知"),
  ]);
  expect(screen.queryByRole("link", { name: /较早选课说明通知/ })).toBeNull();

  // Manual time selection filters Featured without affecting the separate deadline panel
  fireEvent.change(featuredTimeSelect, { target: { value: "30" } });
  expect(featuredHeadings()).toEqual([expect.stringContaining("本科生奖学金评定通知")]);
  const deadlinePanel = screen.getByRole("region", { name: "即将截止的学生事项" });
  expect(within(deadlinePanel).getByRole("link", { name: /四六级补报名学生确认通知/ })).toBeTruthy();

  // Restoring Featured to "all" does not alter Timeline or Sections default 30-day window
  fireEvent.change(featuredTimeSelect, { target: { value: "all" } });
  expect(featuredHeadings()).toHaveLength(3);

  fireEvent.click(screen.getAllByRole("link", { name: "全部动态" })[0]);
  const timelineTimeSelect = screen.getByRole("combobox", { name: "发布时间" }) as HTMLSelectElement;
  expect(timelineTimeSelect.value).toBe("30");
  expect(screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual([
    expect.stringContaining("本科生奖学金评定通知"),
  ]);

  fireEvent.click(screen.getAllByRole("link", { name: "分板块" })[0]);
  const studyCard = screen.getByText("教务学习").closest("section")!;
  fireEvent.click(within(studyCard).getByRole("link", { name: "查看更多" }));
  const sectionTimeSelect = screen.getByRole("combobox", { name: "发布时间" }) as HTMLSelectElement;
  expect(sectionTimeSelect.value).toBe("30");
  expect(screen.queryByRole("link", { name: /四六级补报名学生确认通知/ })).toBeNull();
});

test("workspace sidebar shows updated brand subtitle, removes bottom restricted-sources block, and preserves feedback and filters", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  window.history.replaceState({}, "", "/featured");
  const { container } = render(
    <PreferencesProvider>
      <CampusWorkspace
        view="featured"
        allSites={sites}
        initialFeed={{ posts, sources: [], lastUpdatedAt: posts[0].updatedAt, source: "cache", rankingAvailable: false, nowIso: "2026-10-15T12:00:00+08:00" }}
      />
    </PreferencesProvider>,
  );

  await screen.findByRole("heading", { name: "精选" });

  const sidebar = container.querySelector("aside.workspace-sidebar") as HTMLElement;
  expect(sidebar).toBeTruthy();
  expect(sidebar.querySelector(".workspace-brand small")?.textContent).toBe("所有信息，一次看");
  expect(container.querySelector(".mobile-workspace-header .workspace-brand small")?.textContent).toBe("所有信息，一次看");
  expect(sidebar.textContent).not.toContain("个人信息小站");
  expect(sidebar.textContent).not.toContain("官网直达");
  expect(sidebar.textContent).not.toContain("官网可能要求访问验证");
  expect(sidebar.textContent).not.toContain("仅聚合公开信息，不读取登录后的个人数据");
  expect(sidebar.querySelector(".restricted-sources")).toBeNull();
  expect(sidebar.querySelector(".sidebar-disclaimer")).toBeNull();

  // Feedback entry, source filter, and sites navigation remain intact; common-sources panel is removed
  const feedbackLink = within(sidebar).getByRole("link", { name: "反馈与建议" });
  expect(feedbackLink.getAttribute("href")).toBe("/feedback");
  expect(screen.getByRole("combobox", { name: "来源" })).toBeTruthy();
  expect(screen.getByRole("option", { name: "全部来源" })).toBeTruthy();
  expect(screen.queryByRole("region", { name: "常用官方来源" })).toBeNull();
  expect(screen.queryByText("常用来源")).toBeNull();
  expect(screen.queryByRole("link", { name: "全部官网入口" })).toBeNull();
  expect(within(sidebar).getByRole("link", { name: "校园网站" })).toBeTruthy();

  fireEvent.click(feedbackLink);
  expect(window.location.pathname).toBe("/feedback");
  expect(screen.getByRole("heading", { name: "说说你的想法" })).toBeTruthy();
});
