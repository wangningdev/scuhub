import { execFile } from "node:child_process";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { promisify } from "node:util";
import { afterEach, describe, expect, test } from "vitest";
import {
  BRAND_NAME,
  BRAND_SUBTITLE,
  EXPECTED_DESKTOP_NAV_ITEMS,
  EXPECTED_MOBILE_NAV_ITEMS,
  EXPECTED_SECTION_TITLES,
  EXPECTED_SOURCE_IDS,
  MAIN_ROUTES,
  ROUTE_EXPECTED_HEADINGS,
  assertFeedPayload,
  assertPageHtml,
  assertSectionsOverviewHtml,
  extractHeadings,
  extractSectionOverviewCards,
  verifyRelease,
} from "../ops/aliyun/verify-release.mjs";

const execFileAsync = promisify(execFile);

interface MockServerOverrides {
  postsPayload?: Record<string, unknown>;
  routeStatus?: Record<string, number>;
  routeHtml?: Record<string, string>;
  sectionCards?: string[];
  brandName?: string;
  brandSubtitle?: string;
  extraSidebarHtml?: string;
  extraBodyHtml?: string;
  adminRestrictedStatus?: 403 | 404;
  adminDashboardStatus?: number;
  adminDashboardCacheControl?: string;
  adminReviewPatchStatus?: number;
  adminPageHtml?: string;
  staticAssetStatus?: number;
  publicIconStatus?: number;
  invalidFeedbackStatus?: number;
  invalidLinkReportStatus?: number;
  invalidVisitsStatus?: number;
  sectionDetailEmploymentStatus?: number;
  sectionDetailEmploymentHeading?: string;
  meSourceItems?: string[];
  meHealthHeading?: string;
  meOfflineEmpty?: boolean;
  sidebarSyncTitle?: string | null;
  sidebarSyncText?: string;
  sidebarSyncHref?: string;
  publicOrigin?: string;
  includeSsrComments?: boolean;
}

const activeServers: Server[] = [];

afterEach(async () => {
  while (activeServers.length > 0) {
    const server = activeServers.pop()!;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

const DEFAULT_ME_SOURCES = [
  "四川大学教务处",
  "四川大学研究生院",
  "四川大学党委学生工作部",
  "四川大学就业指导中心",
  "四川大学研究生工作部",
  "四川大学学科竞赛管理",
  "共青团四川大学委员会",
  "四川大学图书馆服务通知",
  "四川大学校医院学生医保政策",
  "四川大学科学技术发展研究院",
];

function buildSectionOverviewBoard(titles: string[], includeComments = false): string {
  const cards = titles
    .map((title) => {
      const renderedTitle = includeComments && title === "教务学习" ? "教务<!-- -->学习" : title;
      const encoded = encodeURIComponent(title);
      return `<section class="section-column"><header><div><span>${renderedTitle}</span><small>全时段 <!-- -->12<!-- --> 条</small></div><a href="/sections?category=${encoded}">查看更多</a></header><p>通知条目</p></section>`;
    })
    .join("");
  return `<div class="v2-single-col v2-sections-overview"><div class="v2-page-head"><div><span class="v2-kicker">SECTIONS</span><h1>分板块浏览</h1></div></div><div class="section-board">${cards}</div></div>`;
}

function buildMainContent(route: string, overrides: MockServerOverrides = {}): string {
  const comment = overrides.includeSsrComments ? "<!-- -->" : "";
  switch (route) {
    case "/":
    case "/featured":
      return `<h1 tabindex="-1" class="sr-only">精选</h1><p>含就业发展数据条目</p>`;
    case "/timeline":
    case "/news":
      return `<h1 tabindex="-1">全部${comment}动态</h1><p>含就业发展与科研竞赛动态</p>`;
    case "/sections":
      return buildSectionOverviewBoard(
        overrides.sectionCards ?? [...EXPECTED_SECTION_TITLES],
        overrides.includeSsrComments,
      );
    case "/calendar":
      return `<h1>校${comment}园日历</h1><section aria-label="校园日程月历"><h2>2026 年 12 月</h2></section>`;
    case "/ranking":
    case "/trending":
      return `<h1>热点榜</h1><div aria-label="排行分类筛选">就业发展</div>`;
    case "/favorites":
    case "/saved":
      return `<h1>我的收藏</h1><div role="tablist" aria-label="收藏类型"><button role="tab">通知</button></div>`;
    case "/sites":
      return [
        `<h1>校园网站导航</h1>`,
        `<section class="source-directory" id="source-directory" aria-label="官方来源目录">`,
        `<header><h2>官方来源目录</h2><p>共 ${comment}17${comment} 个官网入口，含通知栏目与便民服务。</p></header>`,
        `<ol><li><a href="https://jwc.scu.edu.cn"><strong>教务处</strong><span class="source-directory-action">官网直达</span></a></li></ol>`,
        `</section>`,
        `<article class="directory-card"><strong>就业指导中心</strong><span>就业发展</span></article>`,
        `<article class="directory-card"><strong>体育学院</strong><span>生活服务</span></article>`,
      ].join("");
    case "/me": {
      if (overrides.meOfflineEmpty) {
        return `<h1>我的与设置</h1><h2>${overrides.meHealthHeading ?? "0 个官方来源同步状态"}</h2><p class="v2-me-empty">当前离线或未返回分源健康数据。</p>`;
      }
      const items = (overrides.meSourceItems ?? DEFAULT_ME_SOURCES)
        .map((name) => `<div class="v2-source-health-item status-ok"><strong>${name}</strong></div>`)
        .join("");
      return `<h1>我的与设置</h1><h2>${overrides.meHealthHeading ?? "10 个官方来源同步状态"}</h2><div class="v2-source-health-grid">${items}</div>`;
    }
    case "/events":
      return `<h1>校园活动</h1><a href="/calendar">打开完整月历</a>`;
    case "/feedback":
      return `<h1>说说你的想法</h1><form><textarea required></textarea><button type="submit">发送反馈</button></form>`;
    default:
      return `<h1>${ROUTE_EXPECTED_HEADINGS[route as keyof typeof ROUTE_EXPECTED_HEADINGS] ?? "页面"}</h1>`;
  }
}

function buildPageHtml(route: string, overrides: MockServerOverrides = {}, customMain?: string): string {
  const brandName = overrides.brandName ?? BRAND_NAME;
  const rawSubtitle = overrides.brandSubtitle ?? BRAND_SUBTITLE;
  const brandSubtitle = overrides.includeSsrComments && rawSubtitle === BRAND_SUBTITLE
    ? "所有信息<!-- -->，一次看全"
    : rawSubtitle;

  const desktopNavHtml = EXPECTED_DESKTOP_NAV_ITEMS
    .map((item) => `<a href="${item.href}"><span class="nav-label">${item.label}</span></a>`)
    .join("");
  const mobileNavHtml = EXPECTED_MOBILE_NAV_ITEMS
    .map((item) => `<a href="${item.href}"><span>${item.label}</span></a>`)
    .join("");

  const rightRail = route === "/" || route === "/featured"
    ? `<aside class="v2-right-rail" aria-label="日历与即将截止"><h3>▲即将截止</h3></aside>`
    : "";

  // Mimic real Next.js Suspense streaming fallback on /sections (must be ignored by verifier).
  const streamingFallback = route === "/sections"
    ? `<template id="B:0"></template><main class="workspace-main" aria-busy="true"><div class="view-heading"><span class="heading-kicker">万事屋 · 个人信息小站</span><h1>分板块浏览</h1></div><div class="section-board" aria-hidden="true"><section class="section-column"><header><div><span>教务学习</span></div></header></section><section class="section-column"><header><div><span>就业发展</span></div></header></section></div></main>`
    : "";

  const mainInner = customMain ?? buildMainContent(route, overrides);
  const titleText = route === "/"
    ? "精选"
    : `${ROUTE_EXPECTED_HEADINGS[route as keyof typeof ROUTE_EXPECTED_HEADINGS] ?? "页面"}｜${brandName}`;

  const sidebarSyncTitleAttr = overrides.sidebarSyncTitle === null
    ? ""
    : ` title="${overrides.sidebarSyncTitle ?? "点击查看 10 个官方来源分源同步状态"}"`;
  const sidebarSyncHref = overrides.sidebarSyncHref ?? "/me";
  const sidebarSyncText = overrides.sidebarSyncText
    ?? (overrides.includeSsrComments
      ? "更新于 12/15 01:23 · 可筛 <!-- -->10<!-- --> 源"
      : "更新于 12/15 01:23 · 可筛 10 源");
  const sidebarSyncHtml = `<a class="v2-sidebar-sync"${sidebarSyncTitleAttr} href="${sidebarSyncHref}"><i class="sync-dot" aria-hidden="true"></i><span>${sidebarSyncText}</span></a>`;

  return [
    `<!DOCTYPE html><html lang="zh-CN"><head>`,
    `<meta charset="utf-8"/>`,
    `<title>${titleText}</title>`,
    // Real R7 head still carries og:title metadata; verifier must check visible DOM, not head meta.
    `<meta property="og:title" content="万事屋｜个人信息小站"/>`,
    `<link rel="stylesheet" href="/_next/static/chunks/app.css"/>`,
    `<link rel="manifest" href="/manifest.webmanifest"/>`,
    `</head><body>`,
    streamingFallback,
    `<div class="workspace-shell">`,
    `<aside class="workspace-sidebar v2-sidebar">`,
    `<a class="workspace-brand" href="/"><img src="/wanshiwu-mark.svg" alt=""/><div><strong>${brandName}</strong><small>${brandSubtitle}</small></div></a>`,
    `<nav class="workspace-navigation" aria-label="主要导航">${desktopNavHtml}</nav>`,
    `<a href="/feedback"><span>反馈与建议</span></a>`,
    sidebarSyncHtml,
    overrides.extraSidebarHtml ?? "",
    `</aside>`,
    `<header class="mobile-header"><a class="workspace-brand" href="/"><div><strong>${brandName}</strong><small class="sr-only">${brandSubtitle}</small></div></a></header>`,
    `<main class="workspace-main v2-main" tabindex="-1">${mainInner}</main>`,
    rightRail,
    `<nav class="mobile-bottom-nav v2-bottom-nav" aria-label="手机端底部导航">${mobileNavHtml}</nav>`,
    overrides.extraBodyHtml ?? "",
    `</div>`,
    // RSC payload naturally contains "就业发展" data even on /sections overview.
    `<script>self.__next_f.push([1,"{\\"category\\":\\"就业发展\\",\\"categoryLegacy\\":\\"就业实习\\"}"])</script>`,
    `</body></html>`,
  ].join("");
}

function buildDefaultFeedPayload() {
  return {
    source: "supabase",
    sources: EXPECTED_SOURCE_IDS.map((id) => ({ id, name: id })),
    posts: [
      { id: "p-1", sourceId: "jwc", category: "教务学习", title: "选课通知" },
      { id: "p-2", sourceId: "career", category: "就业实习", title: "就业发展宣讲会通知" },
    ],
  };
}

async function startMockReleaseServer(overrides: MockServerOverrides = {}): Promise<{ origin: string }> {
  let boundOrigin = "";
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", boundOrigin || "http://127.0.0.1");
    const method = req.method ?? "GET";
    const pathname = url.pathname;

    if (pathname === "/api/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, service: "scu24h" }));
      return;
    }

    if (pathname === "/api/posts") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(overrides.postsPayload ?? buildDefaultFeedPayload()));
      return;
    }

    if (pathname === "/_next/static/chunks/app.css") {
      res.writeHead(overrides.staticAssetStatus ?? 200, { "content-type": "text/css" });
      res.end("body{}");
      return;
    }

    if (pathname === "/wanshiwu-mark.svg") {
      res.writeHead(overrides.publicIconStatus ?? 200, { "content-type": "image/svg+xml" });
      res.end("<svg></svg>");
      return;
    }

    if (pathname === "/manifest.webmanifest") {
      res.writeHead(200, { "content-type": "application/manifest+json" });
      res.end(JSON.stringify({ name: "万事屋" }));
      return;
    }

    if (pathname === "/api/link-reports" && method === "POST") {
      res.writeHead(overrides.invalidLinkReportStatus ?? 400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "invalid_request" }));
      return;
    }

    if (pathname === "/api/feedback" && method === "POST") {
      res.writeHead(overrides.invalidFeedbackStatus ?? 400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "invalid_request" }));
      return;
    }

    if (pathname === "/api/visits" && method === "POST") {
      res.writeHead(overrides.invalidVisitsStatus ?? 400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "invalid_request" }));
      return;
    }

    if (overrides.adminRestrictedStatus) {
      if (pathname.startsWith("/admin") || pathname.startsWith("/api/admin/")) {
        res.writeHead(overrides.adminRestrictedStatus, { "content-type": "text/plain" });
        res.end("restricted");
        return;
      }
    }

    if (pathname === "/api/admin/auth") {
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify({ authenticated: false, configured: false }));
      return;
    }

    if (pathname === "/api/admin/review") {
      if (method === "PATCH") {
        res.writeHead(overrides.adminReviewPatchStatus ?? 410, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "manual_review_removed" }));
        return;
      }
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify({ mode: "automatic" }));
      return;
    }

    if (pathname === "/api/admin/session" && method === "POST") {
      res.writeHead(410, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "manual_review_removed" }));
      return;
    }

    if (pathname === "/api/admin/dashboard" || pathname === "/api/admin/feedback") {
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (overrides.adminDashboardCacheControl !== undefined) {
        if (overrides.adminDashboardCacheControl) {
          headers["cache-control"] = overrides.adminDashboardCacheControl;
        }
      } else {
        headers["cache-control"] = "no-store";
      }
      res.writeHead(overrides.adminDashboardStatus ?? 401, headers);
      res.end(JSON.stringify({ error: "unauthorized" }));
      return;
    }

    if (pathname === "/admin" || pathname === "/admin/feedback") {
      const returnOrigin = overrides.publicOrigin ?? boundOrigin;
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(
        overrides.adminPageHtml
          ?? `<!DOCTYPE html><html><head><title>后台｜万事屋</title></head><body><a href="${returnOrigin}/featured">返回万事屋</a></body></html>`,
      );
      return;
    }

    if (pathname === "/news") {
      res.writeHead(307, { location: "/timeline" });
      res.end();
      return;
    }

    if (pathname === "/sections" && url.search) {
      const categories = url.searchParams.getAll("category");
      if (categories.length === 1 && categories[0] === "教务学习") {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(
          buildPageHtml(
            "/sections",
            overrides,
            `<div class="v2-page-head"><h1>教务学习</h1><a href="/sections">返回全部板块</a></div>`,
          ),
        );
        return;
      }
      if (categories.length === 1 && categories[0] === "就业发展") {
        res.writeHead(overrides.sectionDetailEmploymentStatus ?? 200, { "content-type": "text/html; charset=utf-8" });
        const heading = overrides.sectionDetailEmploymentHeading ?? "就业发展";
        res.end(
          buildPageHtml(
            "/sections",
            overrides,
            `<div class="v2-page-head"><h1>${heading}</h1><a href="/sections">返回全部板块</a></div>`,
          ),
        );
        return;
      }
      // Malformed %25 or multi-category query falls back to overview
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(overrides.routeHtml?.["/sections"] ?? buildPageHtml("/sections", overrides));
      return;
    }

    if (MAIN_ROUTES.includes(pathname)) {
      const status = overrides.routeStatus?.[pathname] ?? 200;
      res.writeHead(status, { "content-type": "text/html; charset=utf-8" });
      res.end(overrides.routeHtml?.[pathname] ?? buildPageHtml(pathname, overrides));
      return;
    }

    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  activeServers.push(server);
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Failed to bind mock server");
  boundOrigin = `http://127.0.0.1:${address.port}`;
  return { origin: boundOrigin };
}

describe("ops/aliyun/verify-release.mjs positive verification", () => {
  test("passes full R7 verification across all 13 main routes, /news, 4-card /sections, employment detail, and security checks", async () => {
    const { origin } = await startMockReleaseServer({ includeSsrComments: true });
    const logs: string[] = [];

    await verifyRelease({ origin, publicOrigin: origin, log: (msg: string) => logs.push(msg) });

    for (const route of MAIN_ROUTES) {
      expect(logs).toContain(`page_ok ${route}`);
    }
    expect(logs).toContain("page_ok /news");
    expect(logs).toContain("static_asset_ok");
    expect(logs).toContain("invalid_feedback_rejected");
    expect(logs).toContain("section_query_edges_ok");
    expect(logs).toContain("automatic_policy_ok");
    expect(logs).toContain("admin_and_feedback_privacy_ok");
  });

  test("passes when invoked as a standalone CLI subprocess against mock R7 server", async () => {
    const { origin } = await startMockReleaseServer();
    const { stdout } = await execFileAsync(
      process.execPath,
      ["ops/aliyun/verify-release.mjs", origin, origin],
      { cwd: process.cwd() },
    );
    expect(stdout).toContain("page_ok /calendar");
    expect(stdout).toContain("page_ok /me");
    expect(stdout).toContain("page_ok /saved");
    expect(stdout).toContain("page_ok /trending");
    expect(stdout).toContain("admin_and_feedback_privacy_ok");
  });

  test("passes when public HTTP reverse proxy restricts admin endpoints with 404", async () => {
    const { origin } = await startMockReleaseServer({ adminRestrictedStatus: 404 });
    const logs: string[] = [];

    await verifyRelease({ origin, log: (msg: string) => logs.push(msg) });
    expect(logs).toContain("admin_and_feedback_privacy_ok");
  });

  test("extracts headings with arbitrary HTML attributes and React SSR comments accurately", () => {
    expect(extractHeadings('<h1 tabindex="-1" class="sr-only">精选</h1>')).toEqual(["精选"]);
    expect(extractHeadings('<h1 id="cal-title" class="page-h1">校<!-- -->园日历</h1>')).toEqual(["校园日历"]);
  });

  test("allows 就业发展 in RSC payloads, /api/posts, and other pages while /sections overview stays 4 cards", () => {
    const html = buildPageHtml("/sections", { includeSsrComments: true });
    expect(html).toContain("就业发展");
    const cards = extractSectionOverviewCards(html);
    expect(cards.map((c: { title: string }) => c.title)).toEqual(["教务学习", "奖助办事", "科研竞赛", "校园生活"]);
    expect(() => assertSectionsOverviewHtml(html)).not.toThrow();
  });

  test("accepts both live and cached R7 sidebar 10-source sync labels", () => {
    const liveHtml = buildPageHtml("/", {
      sidebarSyncTitle: "点击查看 10 个官方来源分源同步状态",
      sidebarSyncText: "更新于 12/15 01:23 · 可筛 10 源",
    });
    expect(() => assertPageHtml("/", liveHtml)).not.toThrow();

    const cachedHtml = buildPageHtml("/", {
      sidebarSyncTitle: "点击查看 10 个官方来源分源同步状态",
      sidebarSyncText: "缓存截至 12/15 01:23 · 可筛 10 源",
    });
    expect(() => assertPageHtml("/", cachedHtml)).not.toThrow();
  });
});

describe("ops/aliyun/verify-release.mjs negative regression proofs", () => {
  test("1. rejects legacy /sections 5-card overview including 就业发展 (both function and CLI exit code)", async () => {
    const fiveCards = [...EXPECTED_SECTION_TITLES, "就业发展"];
    const html = buildPageHtml("/sections", { sectionCards: fiveCards });
    expect(() => assertSectionsOverviewHtml(html)).toThrow(/forbidden overview section card "就业发展"/);

    const { origin } = await startMockReleaseServer({ sectionCards: fiveCards });
    await expect(
      execFileAsync(process.execPath, ["ops/aliyun/verify-release.mjs", origin], { cwd: process.cwd() }),
    ).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining('forbidden overview section card "就业发展"'),
    });
  });

  test("2. rejects /sections missing a card (only 3 cards, missing 校园生活)", () => {
    const threeCards = ["教务学习", "奖助办事", "科研竞赛"];
    const html = buildPageHtml("/sections", { sectionCards: threeCards });
    expect(() => assertSectionsOverviewHtml(html)).toThrow(/expected exactly 4 overview section cards, got 3/);
  });

  test("3. rejects /sections with 4 cards when 就业发展 replaces 科研竞赛", () => {
    const swappedCards = ["教务学习", "奖助办事", "就业发展", "校园生活"];
    const html = buildPageHtml("/sections", { sectionCards: swappedCards });
    expect(() => assertSectionsOverviewHtml(html)).toThrow(/forbidden overview section card "就业发展"/);
  });

  test("4. rejects /api/posts containing campus-events or wrong source count (11 or 9) and /me containing 体育学院", () => {
    const validSources = EXPECTED_SOURCE_IDS.map((id) => ({ id }));
    expect(() =>
      assertFeedPayload({
        source: "supabase",
        sources: [...validSources, { id: "campus-events" }],
        posts: [],
      }),
    ).toThrow(/Incorrect active source list/);

    expect(() =>
      assertFeedPayload({
        source: "supabase",
        sources: validSources.slice(0, 9),
        posts: [],
      }),
    ).toThrow(/Incorrect active source list/);

    expect(() =>
      assertFeedPayload({
        source: "supabase",
        sources: validSources,
        posts: [{ sourceId: "campus-events" }],
      }),
    ).toThrow(/Stopped sports source in public posts/);

    const meWithSports = buildPageHtml("/me", {
      meSourceItems: [...DEFAULT_ME_SOURCES.slice(0, 9), "四川大学体育学院"],
    });
    expect(() => assertPageHtml("/me", meWithSports)).toThrow(/体育学院/);
  });

  test("5. rejects old copy regressions: old subtitle, truncated subtitle, missing brand, removed sidebar block, wrong h1", () => {
    const oldSubHtml = buildPageHtml("/", { brandSubtitle: "个人信息小站" });
    expect(() => assertPageHtml("/", oldSubHtml)).toThrow(/Old subtitle "个人信息小站"/);

    const truncatedSubHtml = buildPageHtml("/", { brandSubtitle: "所有信息，一次看" });
    expect(() => assertPageHtml("/", truncatedSubHtml)).toThrow(/Brand subtitle mismatch/);

    const missingBrandHtml = buildPageHtml("/", { brandName: "旧站点" });
    expect(() => assertPageHtml("/", missingBrandHtml)).toThrow(/Brand missing|Brand name mismatch/);

    const sidebarRegressionHtml = buildPageHtml("/", {
      extraSidebarHtml: `<section class="old-module"><h3>官网直达</h3></section>`,
    });
    expect(() => assertPageHtml("/", sidebarRegressionHtml)).toThrow(/Removed sidebar block "官网直达"/);

    const wrongH1Html = buildPageHtml("/calendar", {}, `<h1>错误的标题</h1><div aria-label="校园日程月历"></div>`);
    expect(() => assertPageHtml("/calendar", wrongH1Html)).toThrow(/Heading failed on \/calendar/);
  });

  test.each(["/calendar", "/saved", "/me", "/trending"] as const)(
    "6. rejects R7 route %s returning HTTP 404 or 500",
    async (brokenRoute) => {
      const { origin } = await startMockReleaseServer({
        routeStatus: { [brokenRoute]: brokenRoute === "/me" ? 500 : 404 },
      });
      await expect(verifyRelease({ origin, log: () => {} })).rejects.toThrow(
        new RegExp(`Page failed: ${brokenRoute.replace("/", "\\/")}`),
      );
    },
  );

  test("7a. rejects admin security regressions (unauthenticated 200, missing no-store, review PATCH 200, secret leak)", async () => {
    const exposed = await startMockReleaseServer({ adminDashboardStatus: 200 });
    await expect(verifyRelease({ origin: exposed.origin, log: () => {} })).rejects.toThrow(/Private data exposed/);

    const noCacheHeader = await startMockReleaseServer({ adminDashboardCacheControl: "" });
    await expect(verifyRelease({ origin: noCacheHeader.origin, log: () => {} })).rejects.toThrow(/no-store/);

    const patchAllowed = await startMockReleaseServer({ adminReviewPatchStatus: 200 });
    await expect(verifyRelease({ origin: patchAllowed.origin, log: () => {} })).rejects.toThrow(/410/);

    const secretLeak = await startMockReleaseServer({
      adminPageHtml: `<html><body>万事屋 SUPABASE_SERVICE_ROLE_KEY=leak</body></html>`,
    });
    await expect(verifyRelease({ origin: secretLeak.origin, log: () => {} })).rejects.toThrow(
      /Private configuration in HTML/,
    );
  });

  test("7b. rejects static asset 404, invalid POST boundary 200, and broken /sections?category=就业发展", async () => {
    const missingStatic = await startMockReleaseServer({ staticAssetStatus: 404 });
    await expect(verifyRelease({ origin: missingStatic.origin, log: () => {} })).rejects.toThrow(/Static asset failed/);

    const missingPublicIcon = await startMockReleaseServer({ publicIconStatus: 404 });
    await expect(verifyRelease({ origin: missingPublicIcon.origin, log: () => {} })).rejects.toThrow(
      /Public static asset failed/,
    );

    const feedbackNotRejected = await startMockReleaseServer({ invalidFeedbackStatus: 200 });
    await expect(verifyRelease({ origin: feedbackNotRejected.origin, log: () => {} })).rejects.toThrow(
      /Invalid POST payload must be rejected/,
    );

    const brokenEmploymentDetail = await startMockReleaseServer({ sectionDetailEmploymentStatus: 404 });
    await expect(verifyRelease({ origin: brokenEmploymentDetail.origin, log: () => {} })).rejects.toThrow(
      /Section query failed/,
    );
  });

  test("8. rejects sidebar offline empty state and 11-source / 110-source counts", () => {
    const offlineSidebar = buildPageHtml("/", {
      sidebarSyncTitle: "点击查看 0 个官方来源分源同步状态",
      sidebarSyncText: "数据连接暂不可用",
    });
    expect(() => assertPageHtml("/", offlineSidebar)).toThrow(/offline\/empty state "数据连接暂不可用"/);

    const elevenSourceSidebar = buildPageHtml("/", {
      sidebarSyncTitle: "点击查看 11 个官方来源分源同步状态",
      sidebarSyncText: "更新于 12/15 01:23 · 可筛 11 源",
    });
    expect(() => assertPageHtml("/", elevenSourceSidebar)).toThrow(/可筛 10 源/);

    const hundredTenSourceSidebar = buildPageHtml("/", {
      sidebarSyncTitle: "点击查看 110 个官方来源分源同步状态",
      sidebarSyncText: "更新于 12/15 01:23 · 可筛 110 源",
    });
    expect(() => assertPageHtml("/", hundredTenSourceSidebar)).toThrow(/可筛 10 源/);
  });

  test("9. rejects mismatched sidebar sync title vs visible text (and missing title or wrong href)", () => {
    const titleOkVisibleOffline = buildPageHtml("/", {
      sidebarSyncTitle: "点击查看 10 个官方来源分源同步状态",
      sidebarSyncText: "数据连接暂不可用",
    });
    expect(() => assertPageHtml("/", titleOkVisibleOffline)).toThrow(/offline\/empty state "数据连接暂不可用"/);

    const titleOkVisibleNoCache = buildPageHtml("/", {
      sidebarSyncTitle: "点击查看 10 个官方来源分源同步状态",
      sidebarSyncText: "暂无缓存通知",
    });
    expect(() => assertPageHtml("/", titleOkVisibleNoCache)).toThrow(/offline\/empty state "暂无缓存通知"/);

    const titleOkVisibleNoPublished = buildPageHtml("/", {
      sidebarSyncTitle: "点击查看 10 个官方来源分源同步状态",
      sidebarSyncText: "暂无已发布通知",
    });
    expect(() => assertPageHtml("/", titleOkVisibleNoPublished)).toThrow(/offline\/empty state "暂无已发布通知"/);

    const titleOkVisibleZero = buildPageHtml("/", {
      sidebarSyncTitle: "点击查看 10 个官方来源分源同步状态",
      sidebarSyncText: "更新于 12/15 01:23 · 可筛 0 源",
    });
    expect(() => assertPageHtml("/", titleOkVisibleZero)).toThrow(/可筛 10 源/);

    const titleOkVisibleEleven = buildPageHtml("/", {
      sidebarSyncTitle: "点击查看 10 个官方来源分源同步状态",
      sidebarSyncText: "更新于 12/15 01:23 · 可筛 11 源",
    });
    expect(() => assertPageHtml("/", titleOkVisibleEleven)).toThrow(/可筛 10 源/);

    const visibleOkTitleMissing = buildPageHtml("/", {
      sidebarSyncTitle: null,
      sidebarSyncText: "更新于 12/15 01:23 · 可筛 10 源",
    });
    expect(() => assertPageHtml("/", visibleOkTitleMissing)).toThrow(/title must include "10 个官方来源"/);

    const visibleOkTitleZero = buildPageHtml("/", {
      sidebarSyncTitle: "点击查看 0 个官方来源分源同步状态",
      sidebarSyncText: "更新于 12/15 01:23 · 可筛 10 源",
    });
    expect(() => assertPageHtml("/", visibleOkTitleZero)).toThrow(/title must include "10 个官方来源"/);

    const visibleOkTitleEleven = buildPageHtml("/", {
      sidebarSyncTitle: "点击查看 11 个官方来源分源同步状态",
      sidebarSyncText: "更新于 12/15 01:23 · 可筛 10 源",
    });
    expect(() => assertPageHtml("/", visibleOkTitleEleven)).toThrow(/title must include "10 个官方来源"/);

    const visibleOkTitle110 = buildPageHtml("/", {
      sidebarSyncTitle: "点击查看 110 个官方来源分源同步状态",
      sidebarSyncText: "更新于 12/15 01:23 · 可筛 10 源",
    });
    expect(() => assertPageHtml("/", visibleOkTitle110)).toThrow(/title must include "10 个官方来源"/);

    const wrongHref = buildPageHtml("/", {
      sidebarSyncHref: "/sites",
    });
    expect(() => assertPageHtml("/", wrongHref)).toThrow(/must point to \/me/);
  });

  test("10. rejects /me rendering 0-source offline empty state or 11 sources including 体育学院", () => {
    const meOfflineZero = buildPageHtml("/me", {
      meOfflineEmpty: true,
      meHealthHeading: "0 个官方来源同步状态",
    });
    expect(() => assertPageHtml("/me", meOfflineZero)).toThrow(/10-source sync status heading missing on \/me/);

    const meElevenWithSports = buildPageHtml("/me", {
      meHealthHeading: "11 个官方来源同步状态",
      meSourceItems: [...DEFAULT_ME_SOURCES, "四川大学体育学院"],
    });
    expect(() => assertPageHtml("/me", meElevenWithSports)).toThrow(/10-source sync status heading missing on \/me/);

    const meElevenItemsHeadingTen = buildPageHtml("/me", {
      meHealthHeading: "10 个官方来源同步状态",
      meSourceItems: [...DEFAULT_ME_SOURCES, "四川大学体育学院"],
    });
    expect(() => assertPageHtml("/me", meElevenItemsHeadingTen)).toThrow(/Expected 10 source health items on \/me, got 11/);
  });
});
