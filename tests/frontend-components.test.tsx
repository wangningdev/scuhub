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
import { posts } from "./fixtures/posts";
import { studentSourceLinks } from "@/lib/source-priority";
import { CampusWorkspace } from "@/components/campus-workspace";
import { isEnabledSourceId, sources as collectionSources } from "@/data/sources";
import { topicCatalog } from "@/lib/taxonomy";

const sourceRows = collectionSources.map(({ id, name, consecutiveFailures }) => ({
  id, name, consecutiveFailures, lastSuccessAt: null,
}));
const enabledSources = sourceRows.filter(({ id }) => isEnabledSourceId(id));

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
    queueMicrotask(() => this.dispatchEvent(new Event("close")));
  };
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.theme;
  document.documentElement.style.colorScheme = "";
  window.history.replaceState({}, "", "/");
});

test("Strict Mode cleanup does not close a reopened feedback dialog", async () => {
  const onClose = vi.fn();
  render(
    <StrictMode>
      <LinkReportDialog site={sites[0]} onClose={onClose} />
    </StrictMode>,
  );
  await waitFor(() =>
    expect((screen.getByRole("dialog") as HTMLDialogElement).open).toBe(true),
  );
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "关闭反馈" }));
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
});

test("restores the original appearance preference, syncs colorScheme, and keeps icon semantics aligned", () => {
  localStorage.setItem("scu24h.theme", "dark");
  window.eval(restoreColorTheme);
  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(document.documentElement.style.colorScheme).toBe("dark");

  render(
    <>
      <ColorThemeSwitch />
      <ColorThemeSwitch compact />
    </>,
  );
  const desktop = within(screen.getByRole("group", { name: "显示模式" }));
  expect(desktop.getByRole("button", { name: "深色" }).getAttribute("aria-pressed")).toBe("true");
  const toLightBtn = screen.getByRole("button", { name: "切换至浅色模式" });
  expect(toLightBtn.getAttribute("data-theme-icon")).toBe("sun");

  fireEvent.click(toLightBtn);
  expect(desktop.getByRole("button", { name: "浅色" }).getAttribute("aria-pressed")).toBe("true");
  expect(document.documentElement.style.colorScheme).toBe("light");
  expect(localStorage.getItem("scu24h.theme")).toBe("light");
  const toDarkBtn = screen.getByRole("button", { name: "切换至深色模式" });
  expect(toDarkBtn.getAttribute("data-theme-icon")).toBe("moon");

  fireEvent.click(desktop.getByRole("button", { name: "深色" }));
  expect(screen.getByRole("button", { name: "切换至浅色模式" }).getAttribute("data-theme-icon")).toBe("sun");
  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(document.documentElement.style.colorScheme).toBe("dark");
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

test("loads existing legacy v1 favorites before writing, and retains edits after remount", async () => {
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

test.each([429, 503])("feedback %i preserves text and permits retry", async (status) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status }));
  render(<LinkReportDialog site={sites[0]} onClose={() => {}} />);
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "打不开的链接" },
  });
  fireEvent.click(screen.getByRole("button", { name: "提交反馈" }));
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain(status === 429 ? "明天再试" : "暂不可用");
  expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("打不开的链接");
  expect(
    (screen.getByRole("button", { name: "提交反馈" }) as HTMLButtonElement).disabled,
  ).toBe(false);
});

test("successful feedback displays receipt", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 201 }));
  render(<LinkReportDialog site={sites[0]} onClose={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "提交反馈" }));
  await screen.findByText("反馈已收到");
});

test("first visit requires an identity, exposes desktop B sidebar and strictly 4-item mobile bottom nav", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  render(
    <PreferencesProvider>
      <CampusWorkspace
        view="timeline"
        allSites={sites}
        initialFeed={{
          posts,
          sources: [],
          lastUpdatedAt: "2026-09-08T08:00:00+08:00",
          source: "cache",
          rankingAvailable: false,
          nowIso: "2026-09-08T10:00:00+08:00",
        }}
      />
    </PreferencesProvider>,
  );
  expect(await screen.findByRole("dialog", { name: "先选择你的身份" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /我是本科生/ }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "先选择你的身份" })).toBeNull(),
  );
  expect(JSON.parse(localStorage.getItem(key)!).onboardingComplete).toBe(true);

  const desktopNav = screen.getByRole("navigation", { name: "主要导航" });
  for (const label of ["精选首页", "全部动态", "分板块", "热点榜", "日历", "校园网站", "我的收藏"]) {
    expect(within(desktopNav).getByRole("link", { name: new RegExp(label) })).toBeTruthy();
  }
  expect(within(desktopNav).getByRole("link", { name: "我的" })).toBeTruthy();
  expect(within(desktopNav).getByRole("link", { name: /校园网站/ }).textContent).toContain("17 官网");

  // Mobile bottom nav strictly 4 items: 首页, 日历, 校园, 我的
  const mobileNav = screen.getByRole("navigation", { name: "手机端底部导航" });
  const mobileLinks = within(mobileNav).getAllByRole("link");
  expect(mobileLinks.map((l) => l.textContent)).toEqual(["首页", "日历", "校园", "我的"]);
  expect(mobileLinks.map((l) => l.getAttribute("href"))).toEqual([
    "/featured",
    "/calendar",
    "/sites",
    "/me",
  ]);
});

test("an empty successful feed renders without invalid dates or invented sources", () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  render(
    <PreferencesProvider>
      <CampusWorkspace
        view="timeline"
        allSites={sites}
        initialFeed={{
          posts: [],
          sources: [],
          lastUpdatedAt: "",
          source: "supabase",
          rankingAvailable: false,
          nowIso: "2026-10-14T10:00:00+08:00",
        }}
      />
    </PreferencesProvider>,
  );
  expect(screen.getByText("暂无已发布通知")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "全部动态" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "来源·0源" }));
  const sourceRegion = screen.getByRole("region", { name: "官方来源筛选（0 个采集源）" });
  expect(within(sourceRegion).getAllByRole("button")).toHaveLength(1);
  expect(within(sourceRegion).getByRole("button", { name: "全部来源 (0)" })).toBeTruthy();
});

test("clearing global search closes the results while returning focus to the input", () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  const { container } = render(
    <PreferencesProvider>
      <CampusWorkspace
        view="timeline"
        allSites={sites}
        initialFeed={{
          posts,
          sources: [],
          lastUpdatedAt: posts[0].updatedAt,
          source: "supabase",
          rankingAvailable: false,
          nowIso: "2026-10-14T10:00:00+08:00",
        }}
      />
    </PreferencesProvider>,
  );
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
  render(
    <PreferencesProvider>
      <CampusWorkspace
        view="timeline"
        allSites={sites}
        initialFeed={{
          posts: [older, newer],
          sources: [],
          lastUpdatedAt: newer.publishedAt,
          source: "cache",
          rankingAvailable: false,
          nowIso: "2026-09-08T12:00:00+08:00",
        }}
      />
    </PreferencesProvider>,
  );
  const newerLink = await screen.findByRole("link", { name: "较晚发布的通知" });
  const olderLink = screen.getByRole("link", { name: "较早发布的通知" });
  expect(newerLink.compareDocumentPosition(olderLink) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test("topic chips have a stable order and changing category in popover clears a stale topic", async () => {
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", campus: "all", onboardingComplete: true }));
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  const base = { ...posts[0], publishedAt: "2026-09-08T10:00:00+08:00" };
  const items = [
    { ...base, id: "contest", title: "外语能力竞赛通知", category: "科研竞赛" as const, topics: ["学科竞赛"] },
    { ...base, id: "course", title: "小语种课程报名通知", category: "教务学习" as const, topics: ["课程培养"] },
  ];
  render(
    <PreferencesProvider>
      <CampusWorkspace
        view="timeline"
        allSites={sites}
        initialFeed={{
          posts: items,
          sources: [],
          lastUpdatedAt: base.publishedAt,
          source: "cache",
          rankingAvailable: false,
          nowIso: "2026-09-08T12:00:00+08:00",
        }}
      />
    </PreferencesProvider>,
  );
  const course = await screen.findByRole("button", { name: "课程培养" });
  const contest = screen.getByRole("button", { name: "学科竞赛" });
  expect(course.compareDocumentPosition(contest) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.click(contest);
  expect(screen.queryByRole("link", { name: "小语种课程报名通知" })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: /板块\/时间/ }));
  const morePopover = screen.getByRole("region", { name: "板块、类型与时间筛选" });
  fireEvent.click(within(morePopover).getByRole("button", { name: "教务学习" }));
  expect(screen.getByRole("link", { name: "小语种课程报名通知" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "学科竞赛" })).toBeNull();
});

test.each(["featured", "timeline"] as const)(
  "%s view hides retired topic filters while preserving collected post topics",
  async (view) => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", campus: "all", onboardingComplete: true }));
    const hiddenTopics = ["教材借阅", "费用缴纳", "讲座活动", "医疗心理", "校园服务"];
    for (const topic of hiddenTopics) {
      expect(topicCatalog.some((entry) => entry.label === topic)).toBe(true);
    }
    const base = {
      ...posts[0],
      source: "四川大学教务处",
      sourceId: "jwc",
      category: "教务学习" as const,
      contentKind: "notice" as const,
      audience: ["all"] as typeof posts[0]["audience"],
      publishedAt: "2026-12-14T15:24:00+08:00",
      deadlineAt: undefined,
      deadlineStatus: null,
    };
    const items = [
      { ...base, id: "textbook", title: "关于本科生领取教材的通知", topics: ["教材借阅"] },
      { ...base, id: "payment", title: "关于本科生缴纳学费的通知", topics: ["费用缴纳"] },
      { ...base, id: "lecture", title: "关于举办校园讲座的通知", topics: ["讲座活动"] },
      { ...base, id: "health", title: "关于学生健康体检的通知", topics: ["医疗心理"] },
      { ...base, id: "dorm", title: "关于学生宿舍停水的通知", topics: ["校园服务"] },
      { ...base, id: "course", title: "关于本科生选课的通知", topics: ["课程培养"] },
    ];
    render(
      <PreferencesProvider>
        <CampusWorkspace
          view={view}
          allSites={sites}
          initialFeed={{
            posts: items,
            sources: [
              {
                id: "jwc",
                name: "四川大学教务处",
                lastSuccessAt: "2026-12-15T01:00:00+08:00",
                consecutiveFailures: 0,
              },
            ],
            lastUpdatedAt: "2026-12-15T01:00:00+08:00",
            source: "cache",
            rankingAvailable: false,
            nowIso: "2026-12-15T01:24:00+08:00",
          }}
        />
      </PreferencesProvider>,
    );

    const topicGroup = await screen.findByRole("group", { name: "主题筛选" });
    expect(within(topicGroup).getByRole("button", { name: "课程培养" })).toBeTruthy();
    for (const topic of hiddenTopics) {
      expect(within(topicGroup).queryByRole("button", { name: topic })).toBeNull();
    }

    fireEvent.click(screen.getByRole("button", { name: "筛选·1源" }));
    const mobileFilterDialog = screen.getByRole("dialog", { name: /筛选通知/ });
    for (const topic of hiddenTopics) {
      expect(within(mobileFilterDialog).queryByRole("button", { name: topic })).toBeNull();
    }
    fireEvent.click(within(mobileFilterDialog).getByRole("button", { name: "关闭筛选" }));

    if (view === "timeline") {
      for (const item of items.slice(0, hiddenTopics.length)) {
        expect(screen.getByRole("link", { name: item.title })).toBeTruthy();
      }
      const topicPills = Array.from(document.querySelectorAll(".v2-topic-pill")).map(
        (node) => node.textContent,
      );
      expect(topicPills).toEqual(expect.arrayContaining(hiddenTopics));
    }
  },
);

test("workspace navigation reuses the feed and follows history, calendar, me, and category links", async () => {
  const fetchMock = vi.fn().mockRejectedValue(new Error("offline"));
  vi.stubGlobal("fetch", fetchMock);
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  render(
    <PreferencesProvider>
      <CampusWorkspace
        view="timeline"
        allSites={sites}
        initialFeed={{
          posts,
          sources: [],
          lastUpdatedAt: posts[0].updatedAt,
          source: "cache",
          rankingAvailable: false,
          nowIso: "2026-09-08T12:00:00+08:00",
        }}
      />
    </PreferencesProvider>,
  );
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const feedRequests = () => fetchMock.mock.calls.filter(([url]) => url === "/api/posts").length;
  const initialRequests = feedRequests();

  const desktopNav = screen.getByRole("navigation", { name: "主要导航" });
  fireEvent.click(within(desktopNav).getByRole("link", { name: "分板块" }));
  expect(screen.getByRole("heading", { name: "分板块浏览" })).toBeTruthy();
  expect(window.location.pathname).toBe("/sections");

  fireEvent.click(screen.getAllByRole("link", { name: "查看更多" })[0]);
  expect(screen.getByRole("heading", { name: "教务学习" })).toBeTruthy();
  expect(new URLSearchParams(window.location.search).get("category")).toBe("教务学习");

  fireEvent.click(screen.getByRole("link", { name: "返回全部板块" }));
  expect(screen.getByRole("heading", { name: "分板块浏览" })).toBeTruthy();

  fireEvent.click(within(desktopNav).getByRole("link", { name: /校园网站/ }));
  expect(screen.getByRole("heading", { name: "校园网站导航" })).toBeTruthy();

  fireEvent.click(within(desktopNav).getByRole("link", { name: "热点榜" }));
  expect(screen.getByRole("heading", { name: "热点榜" })).toBeTruthy();

  fireEvent.click(within(desktopNav).getByRole("link", { name: /日历/ }));
  expect(screen.getByRole("heading", { name: "校园日历" })).toBeTruthy();

  fireEvent.click(within(desktopNav).getByRole("link", { name: "我的" }));
  expect(screen.getByRole("heading", { name: "我的与设置" })).toBeTruthy();

  window.history.replaceState({}, "", "/sections?category=" + encodeURIComponent("生活服务"));
  fireEvent(window, new PopStateEvent("popstate"));
  expect(screen.getByRole("heading", { name: "校园生活" })).toBeTruthy();

  window.history.replaceState({}, "", "/trending");
  fireEvent(window, new PopStateEvent("popstate"));
  expect(screen.getByRole("heading", { name: "热点榜" })).toBeTruthy();

  window.history.replaceState({}, "", "/saved");
  fireEvent(window, new PopStateEvent("popstate"));
  expect(screen.getByRole("heading", { name: "我的收藏" })).toBeTruthy();

  expect(feedRequests()).toBe(initialRequests);
});

test("favorites collect notices and sites, persist across reloads and ignore browsing filters", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", campus: "wangjiang", onboardingComplete: true }));
  const savedPost = {
    ...posts[0],
    id: "saved-post",
    title: "江安校区收藏测试通知",
    audience: ["all"] as typeof posts[0]["audience"],
    campus: ["jiangan"] as typeof posts[0]["campus"],
    publishedAt: "2026-09-08T08:00:00+08:00",
  };
  const initialFeed = {
    posts: [savedPost],
    sources: [],
    lastUpdatedAt: savedPost.updatedAt,
    source: "cache" as const,
    rankingAvailable: false,
    nowIso: "2026-09-08T12:00:00+08:00",
  };
  const first = render(
    <PreferencesProvider>
      <CampusWorkspace view="timeline" allSites={sites} initialFeed={initialFeed} />
    </PreferencesProvider>,
  );
  const save = await screen.findByRole("button", { name: `收藏通知：${savedPost.title}` });
  fireEvent.click(save);
  const desktopNav = screen.getByRole("navigation", { name: "主要导航" });
  fireEvent.click(within(desktopNav).getByRole("link", { name: /校园网站/ }));
  fireEvent.click(screen.getByRole("button", { name: "收藏教务处" }));
  await waitFor(() =>
    expect(JSON.parse(localStorage.getItem(key)!).favoritePostIds).toContain(savedPost.id),
  );
  fireEvent.click(within(desktopNav).getByRole("link", { name: "我的收藏" }));
  expect(window.location.pathname).toBe("/favorites");
  expect(screen.getByRole("link", { name: savedPost.title })).toBeTruthy();
  fireEvent.click(screen.getByRole("tab", { name: /校园网站/ }));
  expect(screen.getByRole("button", { name: "取消收藏教务处" })).toBeTruthy();
  first.unmount();

  render(
    <PreferencesProvider>
      <CampusWorkspace
        view="favorites"
        allSites={sites}
        initialFeed={{ ...initialFeed, nowIso: "2026-10-14T12:00:00+08:00" }}
      />
    </PreferencesProvider>,
  );
  await screen.findByRole("button", { name: `取消收藏：${savedPost.title}` });
  expect(screen.getByRole("link", { name: savedPost.title })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: `取消收藏：${savedPost.title}` }));
  expect(screen.getByText("暂无收藏的通知")).toBeTruthy();
});

test("only confirmed valid deadlines display non-color ternary badges and never fabricate 全天截止", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  const base = { ...posts[0], audience: ["all"] as typeof posts[0]["audience"], publishedAt: "2026-09-08T08:00:00+08:00" };
  const items = [
    { ...base, id: "confirmed", title: "已确认截止的通知", deadlineStatus: "confirmed" as const, deadlineAt: "2026-09-11T23:59:59+08:00", deadlineText: "请于9月11日前提交" },
    { ...base, id: "pending", title: "尚待确认的通知", deadlineStatus: "pending" as const, deadlineAt: "2026-09-11T23:59:00+08:00" },
    { ...base, id: "missing", title: "未注明截止的通知", deadlineStatus: null, deadlineAt: undefined },
    { ...base, id: "invalid", title: "截止日期无效的通知", deadlineStatus: "confirmed" as const, deadlineAt: "invalid" },
  ];
  const { container } = render(
    <PreferencesProvider>
      <CampusWorkspace
        view="timeline"
        allSites={sites}
        initialFeed={{
          posts: items,
          sources: [],
          lastUpdatedAt: base.updatedAt,
          source: "cache",
          rankingAvailable: false,
          nowIso: "2026-09-08T12:00:00+08:00",
        }}
      />
    </PreferencesProvider>,
  );
  await screen.findByRole("link", { name: "已确认截止的通知" });
  const deadlineBadges = container.querySelectorAll(".v2-inline-deadline");
  expect(deadlineBadges).toHaveLength(1);
  expect(deadlineBadges[0].textContent).toContain("◷");
  expect(deadlineBadges[0].textContent).toContain("还剩 3 天");
  expect(deadlineBadges[0].textContent).toContain("09/11");
  expect(container.textContent).not.toContain("全天截止");
});

test("featured shows Desktop B calendar & deadline rail, auto-collapses empty exam deadlines, and links to extra timeline results", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  const base = {
    ...posts[0],
    sourceId: "jwc",
    source: "四川大学教务处",
    audience: ["undergraduate"] as typeof posts[0]["audience"],
    contentKind: "notice" as const,
  };
  const items = [
    {
      ...base,
      id: "exam-featured",
      title: "关于2026-2027学年秋季学期期末考试个人考表查询及缓考办理的通知",
      topics: ["考试成绩"],
      publishedAt: "2026-12-14T15:24:00+08:00",
      deadlineStatus: null,
      deadlineAt: undefined,
    },
    {
      ...base,
      id: "exam-extra",
      title: "关于加强期末考试巡考工作安排的通知",
      topics: ["考试成绩"],
      publishedAt: "2026-12-14T14:57:00+08:00",
      deadlineStatus: null,
      deadlineAt: undefined,
    },
    {
      ...base,
      id: "minor-deadline",
      title: "关于开展2025级辅修专业修读申请的通知",
      topics: ["课程培养"],
      publishedAt: "2026-12-09T15:24:00+08:00",
      deadlineStatus: "confirmed" as const,
      deadlineAt: "2026-12-16T15:59:59+00:00",
      deadlineText: "申请时间：2026年12月9日~2026年12月16日",
    },
  ];
  const { container } = render(
    <PreferencesProvider>
      <CampusWorkspace
        view="featured"
        allSites={sites}
        initialFeed={{
          posts: items,
          sources: enabledSources,
          lastUpdatedAt: items[0].publishedAt,
          source: "cache",
          rankingAvailable: false,
          nowIso: "2026-12-15T01:24:00+08:00",
        }}
      />
    </PreferencesProvider>,
  );

  // Desktop B right rail has calendar (with objective non-misleading scope note) + active deadline
  const calendarRegion = await screen.findByRole("region", { name: "校园日程月历" });
  expect(calendarRegion.textContent).toContain("仅显示当前已加载的 3 条通知中的日程");
  expect(calendarRegion.textContent).toContain("未标示不代表当天无校内安排");
  expect(container.textContent).toContain(`可筛选 ${enabledSources.length} 个来源`);

  const deadlinePanel = screen.getByRole("region", { name: "即将截止的事项" });
  expect(within(deadlinePanel).getByRole("link", { name: /辅修专业修读申请/ })).toBeTruthy();
  expect(deadlinePanel.textContent).toContain("12/16 截止");
  expect(deadlinePanel.textContent).not.toContain("全天截止");

  // Clicking "考试成绩" auto-collapses the empty 14-day deadline section and surfaces the exam notice immediately
  fireEvent.click(screen.getByRole("button", { name: "考试成绩" }));
  expect(deadlinePanel.className).toContain("collapsed");
  expect(deadlinePanel.textContent).toContain("截止区已自动收起");
  expect(screen.getByRole("link", { name: /期末考试个人考表查询/ })).toBeTruthy();

  // Extra timeline exam notice helper card is displayed
  const moreInTimeline = screen.getByRole("complementary", { name: "全部动态中的更多匹配通知" });
  expect(moreInTimeline.textContent).toContain("全部动态中另有 1 条");
  expect(moreInTimeline.textContent).toContain("关于加强期末考试巡考工作安排的通知");
});

test("switching audience updates right-rail calendar and deadlines in lockstep, and empty calendar date shows honest message", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  const base = { ...posts[0], contentKind: "notice" as const, publishedAt: "2026-12-14T10:00:00+08:00" };
  const items = [
    {
      ...base,
      id: "ug-deadline",
      sourceId: "jwc",
      title: "本科生辅修专业修读申请通知",
      audience: ["undergraduate"] as typeof posts[0]["audience"],
      deadlineStatus: "confirmed" as const,
      deadlineAt: "2026-12-16T15:59:59+00:00",
    },
    {
      ...base,
      id: "grad-deadline",
      sourceId: "ygb",
      title: "研究生优秀奖学金申请通知",
      audience: ["graduate"] as typeof posts[0]["audience"],
      deadlineStatus: "confirmed" as const,
      deadlineAt: "2026-12-19T18:00:00+08:00",
    },
  ];
  render(
    <PreferencesProvider>
      <CampusWorkspace
        view="featured"
        allSites={sites}
        initialFeed={{
          posts: items,
          sources: [],
          lastUpdatedAt: base.publishedAt,
          source: "cache",
          rankingAvailable: false,
          nowIso: "2026-12-15T01:24:00+08:00",
        }}
      />
    </PreferencesProvider>,
  );

  const deadlinePanel = await screen.findByRole("region", { name: "即将截止的事项" });
  expect(within(deadlinePanel).getByRole("link", { name: "本科生辅修专业修读申请通知" })).toBeTruthy();
  expect(within(deadlinePanel).queryByRole("link", { name: "研究生优秀奖学金申请通知" })).toBeNull();

  // Switch to Graduate -> right rail deadlines update immediately
  fireEvent.click(screen.getByRole("button", { name: "研究生" }));
  expect(within(deadlinePanel).getByRole("link", { name: "研究生优秀奖学金申请通知" })).toBeTruthy();
  expect(within(deadlinePanel).queryByRole("link", { name: "本科生辅修专业修读申请通知" })).toBeNull();

  // Click an empty date (2026-12-25) on the mini calendar -> explicit honest empty state
  const calendarRegion = screen.getByRole("region", { name: "校园日程月历" });
  fireEvent.click(within(calendarRegion).getByRole("button", { name: "2026-12-25" }));
  expect(calendarRegion.textContent).toContain("当前筛选下暂无已收录日程");
});

test("local read/unread state, unread filter, and local deadline reminders persist and work in /calendar and /me", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  const base = {
    ...posts[0],
    sourceId: "jwc",
    audience: ["undergraduate"] as typeof posts[0]["audience"],
    publishedAt: "2026-12-14T10:00:00+08:00",
  };
  const item = {
    ...base,
    id: "remind-me",
    title: "2025级辅修专业申请通知",
    deadlineStatus: "confirmed" as const,
    deadlineAt: "2026-12-16T18:00:00+08:00",
  };
  render(
    <PreferencesProvider>
      <CampusWorkspace
        view="featured"
        allSites={sites}
        initialFeed={{
          posts: [item],
          sources: [],
          lastUpdatedAt: item.publishedAt,
          source: "cache",
          rankingAvailable: false,
          nowIso: "2026-12-15T01:24:00+08:00",
        }}
      />
    </PreferencesProvider>,
  );

  // Toggle local deadline reminder on the deadline rail
  const deadlinePanel = await screen.findByRole("region", { name: "即将截止的事项" });
  fireEvent.click(within(deadlinePanel).getByRole("button", { name: `开启提醒：${item.title}` }));
  await waitFor(() =>
    expect(JSON.parse(localStorage.getItem(key)!).remindedPostIds).toContain(item.id),
  );

  // Open detail drawer -> automatically marks post read
  fireEvent.click(screen.getByRole("button", { name: `阅读详情：${item.title}` }));
  const detailDialog = screen.getByRole("dialog");
  expect(within(detailDialog).getByText("2025级辅修专业申请通知")).toBeTruthy();
  await waitFor(() =>
    expect(JSON.parse(localStorage.getItem(key)!).readPostIds).toContain(item.id),
  );
  fireEvent.click(within(detailDialog).getByRole("button", { name: "关闭通知详情" }));

  // Enable 仅看未读 -> post disappears
  fireEvent.click(screen.getByRole("button", { name: /板块\/时间/ }));
  const morePopover = screen.getByRole("region", { name: "板块、类型与时间筛选" });
  fireEvent.click(within(morePopover).getByRole("button", { name: "仅看未读" }));
  expect(screen.getByText("暂无符合条件的精选动态")).toBeTruthy();

  // Navigate to /me -> verify reminded item & read record & clear read records
  const desktopNav = screen.getByRole("navigation", { name: "主要导航" });
  fireEvent.click(within(desktopNav).getByRole("link", { name: "我的" }));
  expect(screen.getByRole("heading", { name: "我的与设置" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "已读记录（1）" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /清空已读记录/ }));
  expect(screen.getByRole("heading", { name: "已读记录（0）" })).toBeTruthy();
});

test("featured removes common-sources panel and sidebar removes restricted-sources while keeping 17-official sites directory", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  window.history.replaceState({}, "", "/featured");
  const { container } = render(
    <PreferencesProvider>
      <CampusWorkspace
        view="featured"
        allSites={sites}
        initialFeed={{
          posts,
          sources: [],
          lastUpdatedAt: posts[0].updatedAt,
          source: "cache",
          rankingAvailable: false,
          nowIso: "2026-10-15T12:00:00+08:00",
        }}
      />
    </PreferencesProvider>,
  );

  await screen.findByRole("heading", { name: "精选" });

  const sidebar = container.querySelector("aside.workspace-sidebar") as HTMLElement;
  expect(sidebar).toBeTruthy();
  expect(sidebar.querySelector(".workspace-brand small")?.textContent).toBe("所有信息，一次看全");
  expect(container.querySelector(".v2-mobile-header small")?.textContent).toBe("所有信息，一次看全");
  expect(sidebar.textContent).not.toContain("官网直达");
  expect(sidebar.textContent).not.toContain("官网可能要求访问验证");
  expect(sidebar.querySelector(".restricted-sources")).toBeNull();
  expect(screen.queryByRole("region", { name: "常用官方来源" })).toBeNull();
  expect(screen.queryByText("常用来源")).toBeNull();

  // Navigate to /sites -> expandable 17-official source directory intact
  fireEvent.click(within(sidebar).getByRole("link", { name: /校园网站/ }));
  const directory = screen.getByRole("region", { name: "官方来源目录" });
  expect(within(directory).getByText(/共 17 个官网入口/)).toBeTruthy();
  const toggle = within(directory).getByRole("button", {
    name: `展开其余 ${studentSourceLinks.length - 5} 个入口`,
  });
  fireEvent.click(toggle);
  const links = within(directory).getAllByRole("link");
  const urls = links.map((link) => link.getAttribute("href"));
  expect(new Set(urls).size).toBe(17);
  expect(urls).toEqual(studentSourceLinks.map(({ url }) => url));
  expect(within(directory).getByRole("link", { name: /^体育学院/ }).getAttribute("href"))
    .toBe("https://pe.scu.edu.cn/index/tzgg.htm");
  expect(within(directory).getByRole("link", { name: /^财务处/ }).getAttribute("href"))
    .toBe("https://sf.scu.edu.cn/payment/");
});

test("sidebar places a safe external GitHub link below feedback", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  window.history.replaceState({}, "", "/featured");
  const { container } = render(
    <PreferencesProvider>
      <CampusWorkspace
        view="featured"
        allSites={sites}
        initialFeed={{
          posts,
          sources: [],
          lastUpdatedAt: posts[0].updatedAt,
          source: "cache",
          rankingAvailable: false,
          nowIso: "2026-10-15T12:00:00+08:00",
        }}
      />
    </PreferencesProvider>,
  );

  await screen.findByRole("heading", { name: "精选" });

  const sidebar = container.querySelector("aside.workspace-sidebar") as HTMLElement;
  const footerLinks = within(sidebar.querySelector(".v2-sidebar-footer") as HTMLElement)
    .getAllByRole("link");
  const feedbackIndex = footerLinks.findIndex((link) => link.textContent?.trim() === "反馈与建议");
  const githubLink = footerLinks[feedbackIndex + 1];

  expect(feedbackIndex).toBeGreaterThanOrEqual(0);
  expect(githubLink.textContent?.trim()).toBe("GitHub 仓库");
  expect(githubLink.getAttribute("href")).toBe("https://github.com/wangningdev/scuhub");
  expect(githubLink.getAttribute("target")).toBe("_blank");
  expect(githubLink.getAttribute("rel")).toBe("noopener noreferrer");
});

test.each([10, 3])("desktop, mobile and sync status announce exactly the %i supplied sources", (count) => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "all", onboardingComplete: true }));
  const sources = enabledSources.slice(0, count);
  expect(sources).toHaveLength(count);
  expect(sources.map(({ id }) => id)).not.toContain("campus-events");
  const expectedNames = studentSourceLinks
    .filter((link) => sources.some(({ id }) => id === link.id))
    .map(({ name }) => name);
  const nowIso = "2026-12-15T01:24:00+08:00";
  render(
    <PreferencesProvider>
      <CampusWorkspace
        view="timeline"
        allSites={sites}
        initialFeed={{ posts: [], sources, lastUpdatedAt: nowIso, nowIso, source: "cache", rankingAvailable: false }}
      />
    </PreferencesProvider>,
  );

  const sync = screen.getByRole("link", { name: new RegExp(`可筛 ${count} 源$`) });
  expect(sync.getAttribute("title")).toBe(`点击查看 ${count} 个官方来源分源同步状态`);
  const desktop = screen.getByRole("button", { name: `来源·${count}源` });
  fireEvent.click(desktop);
  const panel = screen.getByRole("region", { name: `官方来源筛选（${count} 个采集源）` });
  expect(panel.textContent).toContain(`当前启用的 ${count} 个采集源`);
  expect(panel.textContent).toContain("17 个官网直达入口");
  function checkOptions(region: HTMLElement) {
    const all = `全部来源 (${count})`;
    expect(within(region).getByRole("button", { name: all, pressed: true })).toBeTruthy();
    expect(within(region).getAllByRole("button").map((button) => button.textContent))
      .toEqual([all, ...expectedNames]);
    expect(region.textContent).not.toMatch(/体育学院|campus-events/);
  }
  checkOptions(panel);
  fireEvent.click(desktop);
  fireEvent.click(screen.getByRole("button", { name: `筛选·${count}源` }));
  const title = `筛选通知（保留全部 ${count} 个官方来源）`;
  const drawer = within(screen.getByRole("dialog", { name: title }));
  expect(drawer.getByRole("heading", { name: title })).toBeTruthy();
  checkOptions(drawer.getByRole("group", { name: `官方来源（${count} 源）` }));
  fireEvent.click(drawer.getByRole("button", { name: "关闭筛选" }));

  fireEvent.click(sync);
  const status = `${count} 个官方来源同步状态`;
  const health = screen.getByRole("region", { name: status });
  expect(within(health).getByRole("heading", { name: status })).toBeTruthy();
  expect(health.querySelectorAll(".v2-source-health-item")).toHaveLength(count);
  for (const source of sources) expect(within(health).getByText(source.name)).toBeTruthy();
  expect(health.textContent).not.toMatch(/体育学院|campus-events/);
});

test("source filter lists only enabled collection sources and never restores stopped sources", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  const base = { ...posts[0], audience: ["all"] as typeof posts[0]["audience"], deadlineAt: undefined, deadlineStatus: null };
  const items = [
    { ...base, id: "jwc-older", sourceId: "jwc", source: "四川大学教务处", category: "教务学习" as const, title: "教务处较早通知", publishedAt: "2026-10-14T08:00:00+08:00" },
    { ...base, id: "mental-hist", sourceId: "mental-health", source: "四川大学心理健康教育中心", category: "生活服务" as const, title: "心理健康中心历史通知", publishedAt: "2026-10-14T11:00:00+08:00" },
  ];
  render(
    <PreferencesProvider>
      <CampusWorkspace
        view="timeline"
        allSites={sites}
        initialFeed={{
          posts: items,
          sources: sourceRows,
          lastUpdatedAt: items[1].publishedAt,
          source: "cache",
          rankingAvailable: false,
          nowIso: "2026-10-15T12:00:00+08:00",
        }}
      />
    </PreferencesProvider>,
  );

  // Historical stopped-source notice remains readable in Timeline
  expect(await screen.findByRole("link", { name: "心理健康中心历史通知" })).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "来源·10源" }));
  const sourceRegion = screen.getByRole("region", { name: "官方来源筛选（10 个采集源）" });
  const buttons = within(sourceRegion).getAllByRole("button").map((b) => b.textContent?.trim());
  expect(buttons).toHaveLength(enabledSources.length + 1);
  expect(buttons).toEqual(expect.arrayContaining(["研究生院", "校团委", "校医院"]));
  const enabledIds = new Set(enabledSources.map((s) => s.id));
  const stoppedNames = studentSourceLinks.filter((s) => !enabledIds.has(s.id)).map((s) => s.name);
  for (const name of stoppedNames) {
    expect(buttons).not.toContain(name);
  }
});

test("offline unavailable feed degrades gracefully with direct sites entry", () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  render(
    <PreferencesProvider>
      <CampusWorkspace
        view="featured"
        allSites={sites}
        initialFeed={{
          posts: [],
          sources: [],
          lastUpdatedAt: "",
          source: "unavailable",
          rankingAvailable: false,
          nowIso: "2026-12-15T01:24:00+08:00",
        }}
      />
    </PreferencesProvider>,
  );
  const alert = screen.getByRole("alert");
  expect(alert.textContent).toContain("实时通知数据暂不可用");
  expect(within(alert).getByRole("link", { name: /前往校园网站/ })).toBeTruthy();
});

test("QA fixes: desktop 3-way identity, inline topic filters, source status legends, h1->h2->h3 outline, and non-misleading empty calendar actions", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  const topicNames = [
    "课程培养",
    "考试成绩",
    "教材借阅",
    "奖助评优",
    "学科竞赛",
    "科研项目",
    "讲座活动",
    "医疗心理",
    "校园服务",
    "就业招聘",
  ];
  const base = {
    ...posts[0],
    sourceId: "jwc",
    source: "四川大学教务处",
    contentKind: "notice" as const,
    publishedAt: "2026-12-14T15:24:00+08:00",
    deadlineAt: undefined,
    deadlineStatus: null,
  };
  const items = [
    ...topicNames.map((topic, idx) => ({
      ...base,
      id: `topic-${idx}`,
      title: `关于开展2026年学生${topic}报名申请的通知 ${idx + 1}`,
      topics: [topic],
      audience: ["all"] as typeof posts[0]["audience"],
      ...(idx === 0
        ? {
            deadlineStatus: "confirmed" as const,
            deadlineAt: "2026-12-16T18:00:00+08:00",
          }
        : {}),
    })),
    {
      ...base,
      id: "unknown-aud-post",
      title: "关于2026届毕业生校园招聘双选会报名的通知",
      topics: ["就业招聘"],
      audience: [] as typeof posts[0]["audience"],
    },
  ];
  const { container } = render(
    <PreferencesProvider>
      <CampusWorkspace
        view="featured"
        allSites={sites}
        initialFeed={{
          posts: items,
          sources: [
            {
              id: "jwc",
              name: "四川大学教务处",
              lastSuccessAt: "2026-12-15T01:00:00+08:00",
              consecutiveFailures: 0,
            },
          ],
          lastUpdatedAt: "2026-12-15T01:00:00+08:00",
          source: "cache",
          rankingAvailable: false,
          nowIso: "2026-12-15T01:24:00+08:00",
        }}
      />
    </PreferencesProvider>,
  );

  // 1. Desktop sidebar exposes 3-way identity: 本科生 / 研究生 / 全部
  const identityGroup = await screen.findByRole("group", { name: "切换身份" });
  expect(within(identityGroup).getByRole("button", { name: "本科生" })).toBeTruthy();
  expect(within(identityGroup).getByRole("button", { name: "研究生" })).toBeTruthy();
  const allIdentityBtn = within(identityGroup).getByRole("button", { name: "全部" });
  expect(allIdentityBtn).toBeTruthy();

  // 2. Heading outline h1 -> h2 (date group) -> h3 (post title)
  expect(container.querySelector("main h1")).toBeTruthy();
  expect(container.querySelector("h2.v2-date-group-heading")).toBeTruthy();
  expect(container.querySelector("article.v2-feed-item h3")).toBeTruthy();

  // 3. Mobile deadline strip puts full-width title above meta row + bell button
  const mobileDeadlineStrip = screen.getByRole("region", { name: "移动端近期截止摘要" });
  expect(mobileDeadlineStrip.querySelector(".v2-mobile-deadline-title")).toBeTruthy();
  expect(mobileDeadlineStrip.querySelector(".v2-mobile-deadline-meta-row .v2-mobile-bell-btn")).toBeTruthy();

  // 4. All available topics are inline with no "more topics" popover
  const topicGroup = screen.getByRole("group", { name: "主题筛选" });
  expect(screen.queryByRole("button", { name: /更多主题/ })).toBeNull();
  const jobTopicBtn = within(topicGroup).getByRole("button", { name: "就业招聘" });
  fireEvent.click(jobTopicBtn);
  expect(jobTopicBtn.getAttribute("aria-pressed")).toBe("true");

  // Switch desktop identity to "全部" so unknown-audience post becomes visible under 就业招聘
  fireEvent.click(allIdentityBtn);
  expect(screen.getByRole("link", { name: "关于2026届毕业生校园招聘双选会报名的通知" })).toBeTruthy();

  // 5. Both filters include status legends for the single supplied source.
  fireEvent.click(screen.getByRole("button", { name: "来源·1源" }));
  const desktopSourcePopover = screen.getByRole("region", { name: "官方来源筛选（1 个采集源）" });
  expect(desktopSourcePopover.textContent).toContain("正常（24h 内同步）");
  expect(desktopSourcePopover.textContent).toContain("超 24h 待更新");
  expect(desktopSourcePopover.textContent).toContain("同步异常（连败）");

  fireEvent.click(screen.getByRole("button", { name: "筛选·1源" }));
  const mobileFilterDialog = screen.getByRole("dialog", { name: /筛选通知/ });
  expect(mobileFilterDialog.textContent).toContain("正常（24h 内同步）");
  expect(mobileFilterDialog.textContent).toContain("超 24h 待更新");
  expect(mobileFilterDialog.textContent).toContain("同步异常（连败）");
  fireEvent.click(within(mobileFilterDialog).getByRole("button", { name: "关闭筛选" }));

  // 6. Selecting an empty calendar date shows non-misleading disclaimer + one-click clear/timeline actions
  const calendarRegion = screen.getByRole("region", { name: "校园日程月历" });
  fireEvent.click(within(calendarRegion).getByRole("button", { name: "2026-12-25" }));
  expect(calendarRegion.textContent).toContain("不代表当天无校内安排");
  expect(screen.getAllByRole("button", { name: "清除日期筛选" }).length).toBeGreaterThanOrEqual(2);
  expect(screen.getByRole("link", { name: "查看全部动态" })).toBeTruthy();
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
  fireEvent.click(screen.getByRole("button", { name: "打开更多菜单" }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("link", { name: "全部动态" }));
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
  // Record the workspace handler's decision before jsdom attempts a native navigation.
  const nativeNavigation = vi.fn((event: MouseEvent) => {
    const handled = event.defaultPrevented;
    event.preventDefault();
    return handled;
  });
  const shiftClick = new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true });
  document.addEventListener("click", nativeNavigation, { once: true });
  timelineLink.dispatchEvent(shiftClick);
  expect(nativeNavigation).toHaveLastReturnedWith(false);
  expect(screen.getByRole("heading", { name: "精选" })).toBeTruthy();

  const mobileBrand = container.querySelector(".mobile-workspace-header a.workspace-brand")!;
  fireEvent.click(screen.getAllByRole("link", { name: "全部动态" })[0]);
  expect(screen.getByRole("heading", { name: "全部动态" })).toBeTruthy();
  const cmdClick = new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true });
  document.addEventListener("click", nativeNavigation, { once: true });
  mobileBrand.dispatchEvent(cmdClick);
  expect(nativeNavigation).toHaveLastReturnedWith(false);
  expect(screen.getByRole("heading", { name: "全部动态" })).toBeTruthy();

  // Browser back/forward restores view without forcing scroll reset
  const scrollSpy = vi.mocked(window.scrollTo);
  const callsBeforePopstate = scrollSpy.mock.calls.length;
  window.history.replaceState({}, "", "/sections?category=" + encodeURIComponent("科研竞赛"));
  fireEvent(window, new PopStateEvent("popstate"));
  expect(screen.getByRole("heading", { name: "科研竞赛" })).toBeTruthy();
  expect(scrollSpy).toHaveBeenCalledTimes(callsBeforePopstate);
});

test("featured defaults to all publication times for ongoing events and upcoming deadlines, while timeline and sections keep 30-day default", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  const base = { ...posts[0], audience: ["all"] as typeof posts[0]["audience"], deadlineAt: undefined, deadlineStatus: null };
  const items = [
    { ...base, id: "old-ongoing-event", sourceId: "tuanwei", source: "共青团四川大学委员会", category: "生活服务" as const, contentKind: "event" as const, title: "跨月校园科技文化展", publishedAt: "2026-08-20T09:00:00+08:00", eventStartAt: "2026-09-01T09:00:00+08:00", eventEndAt: "2026-10-30T17:00:00+08:00" },
    { ...base, id: "old-upcoming-deadline", sourceId: "jwc", source: "四川大学教务处", category: "教务学习" as const, contentKind: "notice" as const, title: "四六级补报名学生确认通知", publishedAt: "2026-08-15T09:00:00+08:00", deadlineStatus: "confirmed" as const, deadlineAt: "2026-10-20T18:00:00+08:00" },
    { ...base, id: "old-stale-notice", sourceId: "jwc", source: "四川大学教务处", category: "教务学习" as const, contentKind: "notice" as const, title: "较早选课说明通知", publishedAt: "2026-08-10T09:00:00+08:00" },
    { ...base, id: "recent-notice", sourceId: "xgb", source: "四川大学党委学生工作部", category: "校园办事" as const, contentKind: "notice" as const, title: "本科生奖学金评定通知", publishedAt: "2026-10-12T09:00:00+08:00" },
  ];
  const { container } = render(<PreferencesProvider><CampusWorkspace view="featured" allSites={sites} initialFeed={{ posts: items, sources: [], lastUpdatedAt: items[3].publishedAt, source: "cache", rankingAvailable: false, nowIso: "2026-10-15T12:00:00+08:00" }} /></PreferencesProvider>);

  const headings = () => Array.from(container.querySelectorAll(".v2-feed-item h3"), (el) => el.textContent);
  const filter = () => screen.getByRole("region", { name: "板块、类型与时间筛选" });
  fireEvent.click(await screen.findByRole("button", { name: /板块\/时间/ }));
  const all = within(filter()).getByRole("button", { name: "全部时间" });
  expect(all.classList.contains("selected")).toBe(true);
  expect(headings()).toEqual([items[3].title, items[0].title, items[1].title]);
  fireEvent.click(within(filter()).getByRole("button", { name: "近 30 天" }));
  expect(headings()).toEqual([items[3].title]);
  expect(container.querySelector(".v2-rail-deadline-item")).toBeNull();
  fireEvent.click(all);
  expect(headings()).toHaveLength(3);
  // Clear the explicit all-time choice before checking each page's default.
  fireEvent.click(within(filter()).getByRole("button", { name: "重置全部筛选" }));
  fireEvent.click(screen.getByRole("link", { name: "全部动态" }));
  fireEvent.click(screen.getByRole("button", { name: /板块\/时间/ }));
  expect(within(filter()).getByRole("button", { name: "近 30 天" }).classList.contains("selected")).toBe(true);
  expect(headings()).toEqual([items[3].title]);
  fireEvent.click(screen.getByRole("link", { name: "分板块" }));
  const study = screen.getByText("教务学习").closest("section")!;
  fireEvent.click(within(study).getByRole("link", { name: "查看更多" }));
  expect((screen.getByRole("combobox", { name: "发布时间" }) as HTMLSelectElement).value).toBe("30");
  expect(headings()).toEqual([]);
});

test("the deadline overview keeps three previews and restores focus after Escape, close and backdrop", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "undergraduate", onboardingComplete: true }));
  const nowIso = "2026-12-15T01:24:00+08:00";
  const deadlines = Array.from({ length: 7 }, (_, index) => ({
    ...posts[0],
    id: `deadline-${index}`,
    title: `关于第${index + 1}期本科选课的通知`,
    sourceId: "jwc",
    source: "四川大学教务处",
    audience: ["undergraduate" as const],
    contentKind: "notice" as const,
    publishedAt: "2026-12-14T12:00:00+08:00",
    deadlineStatus: "confirmed" as const,
    deadlineAt: `2026-12-${16 + index}T18:00:00+08:00`,
  }));
  render(
    <PreferencesProvider>
      <CampusWorkspace
        view="featured"
        allSites={sites}
        initialFeed={{ posts: deadlines, nowIso, fixedClock: true, sources: enabledSources,
          lastUpdatedAt: nowIso, rankingAvailable: false, source: "cache" }}
      />
    </PreferencesProvider>,
  );
  const trigger = await screen.findByRole("button", { name: /展开全部 7 条截止事项/ });
  for (const method of ["escape", "close", "backdrop"]) {
    fireEvent.click(trigger);
    const panel = screen.getByRole("dialog", { name: "即将截止" });
    const dialog = within(panel);
    const close = dialog.getByRole("button", { name: "关闭截止总览" });
    expect(document.activeElement).toBe(close);
    expect(panel.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAllByRole("listitem")).toHaveLength(7);
    expect(dialog.getAllByRole("button", { name: /^查看截止详情/ })).toHaveLength(7);
    expect(dialog.getAllByRole("button", { name: /^开启提醒/ })).toHaveLength(7);
    expect(dialog.getByText("12/16 18:00 截止")).toBeTruthy();
    expect(document.querySelectorAll(".v2-right-rail .v2-rail-deadline-item")).toHaveLength(3);
    if (method === "escape") fireEvent.keyDown(window, { key: "Escape" });
    if (method === "close") fireEvent.click(close);
    if (method === "backdrop") fireEvent.click(document.querySelector(".v2-deadline-overview .v2-sheet-backdrop")!);
    expect(document.activeElement).toBe(trigger);
    expect(screen.queryByRole("dialog")).toBeNull();
  }
});

test("sections overview shows four boards without career while featured, timeline, ranking and sites retain career", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  localStorage.setItem(key, JSON.stringify({ audience: "all", onboardingComplete: true }));
  const nowIso = "2026-12-15T01:24:00+08:00";
  const careerPost = {
    ...posts[0],
    id: "career-keep-1",
    sourceId: "career",
    source: "四川大学就业指导中心",
    category: "就业实习" as const,
    audience: ["all"] as typeof posts[0]["audience"],
    title: "2026 届毕业生春季双选会与校园招聘通知",
    publishedAt: "2026-12-14T10:00:00+08:00",
    isHot: true,
    topics: ["就业招聘"],
    deadlineAt: undefined,
    deadlineStatus: null,
  };
  const customFeed = {
    posts: [careerPost, ...posts],
    nowIso,
    fixedClock: true,
    sources: enabledSources,
    lastUpdatedAt: nowIso,
    rankingAvailable: false,
    source: "cache" as const,
  };

  render(
    <PreferencesProvider>
      <CampusWorkspace view="sections" allSites={sites} initialFeed={customFeed} />
    </PreferencesProvider>,
  );

  const sectionHeaders = Array.from(
    document.querySelectorAll(".section-board > .section-column > header span"),
    (el) => el.textContent,
  );
  expect(sectionHeaders).toEqual(["教务学习", "奖助办事", "科研竞赛", "校园生活"]);
  expect(sectionHeaders).not.toContain("就业发展");

  const desktopNav = screen.getByRole("navigation", { name: "主要导航" });
  fireEvent.click(within(desktopNav).getByRole("link", { name: "热点榜" }));
  expect(
    Array.from(document.querySelectorAll(".ranking-filter button"), (el) => el.textContent),
  ).toContain("就业发展");

  fireEvent.click(within(desktopNav).getByRole("link", { name: /^校园网站/ }));
  expect(
    Array.from(document.querySelectorAll(".site-filter-row button"), (el) => el.textContent),
  ).toContain("就业发展");

  fireEvent.click(within(desktopNav).getByRole("link", { name: /^精选首页/ }));
  expect(screen.getByText(careerPost.title)).toBeTruthy();

  fireEvent.click(within(desktopNav).getByRole("link", { name: "全部动态" }));
  expect(screen.getByText(careerPost.title)).toBeTruthy();
});
