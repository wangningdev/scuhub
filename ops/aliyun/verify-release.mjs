import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

// This standalone verifier also runs on hosts without the application source tree.
export const EXPECTED_SOURCE_IDS = [
  "jwc",
  "gs",
  "xgb",
  "ygb",
  "career",
  "tuanwei",
  "kyy",
  "library-feed",
  "health",
  "competition",
];

export const BRAND_NAME = "万事屋";
export const BRAND_SUBTITLE = "所有信息，一次看全";
export const REMOVED_SUBTITLE = "个人信息小站";
export const REMOVED_SIDEBAR_LABELS = [REMOVED_SUBTITLE, "官网直达", "常用来源"];
export const FORBIDDEN_SIDEBAR_SYNC_STATES = ["数据连接暂不可用", "暂无缓存通知", "暂无已发布通知"];

export const EXPECTED_SECTION_TITLES = ["教务学习", "奖助办事", "科研竞赛", "校园生活"];
export const FORBIDDEN_SECTION_OVERVIEW_TITLES = ["就业发展", "就业实习"];

export const EXPECTED_DESKTOP_NAV_ITEMS = [
  { href: "/featured", label: "精选首页" },
  { href: "/timeline", label: "全部动态" },
  { href: "/sections", label: "分板块" },
  { href: "/ranking", label: "热点榜" },
  { href: "/calendar", label: "日历" },
  { href: "/sites", label: "校园网站" },
  { href: "/favorites", label: "我的收藏" },
  { href: "/me", label: "我的" },
];

export const EXPECTED_MOBILE_NAV_ITEMS = [
  { href: "/featured", label: "首页" },
  { href: "/calendar", label: "日历" },
  { href: "/sites", label: "校园" },
  { href: "/me", label: "我的" },
];

export const MAIN_ROUTES = [
  "/",
  "/featured",
  "/timeline",
  "/sections",
  "/calendar",
  "/ranking",
  "/trending",
  "/favorites",
  "/saved",
  "/sites",
  "/me",
  "/events",
  "/feedback",
];

export const VERIFIED_ROUTES = [...MAIN_ROUTES, "/news"];

export const ROUTE_EXPECTED_HEADINGS = {
  "/": "精选",
  "/featured": "精选",
  "/timeline": "全部动态",
  "/sections": "分板块浏览",
  "/calendar": "校园日历",
  "/ranking": "热点榜",
  "/trending": "热点榜",
  "/favorites": "我的收藏",
  "/saved": "我的收藏",
  "/sites": "校园网站导航",
  "/me": "我的与设置",
  "/events": "校园活动",
  "/feedback": "说说你的想法",
  "/news": "全部动态",
};

export const SECTION_QUERY_CASES = [
  { query: "?category=%25", heading: "分板块浏览", isOverview: true },
  { query: "?category=教务学习&category=科研竞赛", heading: "分板块浏览", isOverview: true },
  { query: "?category=教务学习", heading: "教务学习", isOverview: false },
  { query: "?category=%E5%B0%B1%E4%B8%9A%E5%8F%91%E5%B1%95", heading: "就业发展", isOverview: false },
];

export const PUBLIC_STATIC_ASSETS = ["/wanshiwu-mark.svg", "/manifest.webmanifest"];

export function stripHtmlComments(html) {
  return html.replace(/<!--[\s\S]*?-->/g, "");
}

export function stripScriptsAndComments(html) {
  return stripHtmlComments(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ""));
}

export function normalizeText(fragment) {
  return stripHtmlComments(fragment).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

export function extractBalancedElements(html, tagName, attrsPredicate = () => true) {
  const results = [];
  const tokenRegex = new RegExp(`<(\\/?)${tagName}\\b([^>]*)>`, "gi");
  let match;
  let depth = 0;
  let active = null;

  while ((match = tokenRegex.exec(html)) !== null) {
    const isClose = match[1] === "/";
    const attrs = match[2] ?? "";
    const isSelfClosing = !isClose && /\/\s*$/.test(attrs);

    if (!isClose) {
      if (depth === 0) {
        if (attrsPredicate(attrs)) {
          if (isSelfClosing) {
            results.push({ attrs, innerHtml: "", outerHtml: match[0] });
          } else {
            active = { attrs, start: match.index, innerStart: tokenRegex.lastIndex };
            depth = 1;
          }
        }
      } else if (!isSelfClosing) {
        depth += 1;
      }
    } else if (depth > 0) {
      depth -= 1;
      if (depth === 0 && active) {
        results.push({
          attrs: active.attrs,
          innerHtml: html.slice(active.innerStart, match.index),
          outerHtml: html.slice(active.start, tokenRegex.lastIndex),
        });
        active = null;
      }
    }
  }

  return results;
}

export function extractVisibleBody(html) {
  const withoutScripts = stripScriptsAndComments(html);
  const bodyMatch = withoutScripts.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  const body = bodyMatch
    ? bodyMatch[1]
    : withoutScripts.replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, "");

  // Exclude Next.js App Router Suspense streaming fallback (<main ... aria-busy="true">...</main>).
  return body.replace(/<main\b[^>]*\baria-busy="true"[^>]*>[\s\S]*?<\/main>/gi, "");
}

export function extractResolvedMain(html) {
  const visibleBody = extractVisibleBody(html);
  const mains = extractBalancedElements(visibleBody, "main");
  return mains.length > 0 ? mains[mains.length - 1] : null;
}

export function extractHeadings(fragment) {
  return [...fragment.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((match) => normalizeText(match[1]));
}

export function extractBrandBlocks(visibleBody) {
  const brandLinks = extractBalancedElements(
    visibleBody,
    "a",
    (attrs) => /\bclass="[^"]*\bworkspace-brand\b[^"]*"/i.test(attrs),
  );
  return brandLinks.map(({ innerHtml }) => ({
    name: normalizeText(innerHtml.match(/<strong\b[^>]*>([\s\S]*?)<\/strong>/i)?.[1] ?? ""),
    subtitle: normalizeText(innerHtml.match(/<small\b[^>]*>([\s\S]*?)<\/small>/i)?.[1] ?? ""),
  }));
}

export function extractNavLinks(visibleBody, navClassToken) {
  const navs = extractBalancedElements(
    visibleBody,
    "nav",
    (attrs) => new RegExp(`\\bclass="[^"]*\\b${navClassToken}\\b[^"]*"`, "i").test(attrs),
  );
  if (navs.length === 0) return [];
  const links = extractBalancedElements(navs[0].innerHtml, "a");
  return links.map(({ attrs, innerHtml }) => {
    const href = attrs.match(/\bhref="([^"]+)"/i)?.[1] ?? "";
    const labelSpan = innerHtml.match(/<span\b[^>]*class="[^"]*\bnav-label\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i)?.[1];
    const fallbackSpan = innerHtml.match(/<span\b[^>]*>([\s\S]*?)<\/span>/i)?.[1];
    const label = normalizeText(labelSpan ?? fallbackSpan ?? innerHtml);
    return { href, label };
  });
}

export function extractSectionOverviewCards(html) {
  const main = extractResolvedMain(html);
  assert(main, "Sections page missing resolved <main> container");

  const boards = extractBalancedElements(
    main.innerHtml,
    "div",
    (attrs) => /\bclass="[^"]*\bsection-board\b[^"]*"/i.test(attrs) && !/\baria-hidden="true"/i.test(attrs),
  );
  assert.equal(boards.length, 1, `Expected exactly 1 visible .section-board in /sections, found ${boards.length}`);

  const columns = extractBalancedElements(
    boards[0].innerHtml,
    "section",
    (attrs) => /\bclass="[^"]*\bsection-column\b[^"]*"/i.test(attrs),
  );

  return columns.map(({ innerHtml }) => {
    const header = innerHtml.match(/<header\b[^>]*>([\s\S]*?)<\/header>/i)?.[1] ?? innerHtml;
    const titleRaw =
      header.match(/<span\b[^>]*>([\s\S]*?)<\/span>/i)?.[1]
      ?? header.match(/<h[23]\b[^>]*>([\s\S]*?)<\/h[23]>/i)?.[1]
      ?? "";
    const moreLinkMatch = innerHtml.match(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    const hasMoreLink = Boolean(moreLinkMatch && normalizeText(moreLinkMatch[2]).includes("查看更多"));
    return {
      title: normalizeText(titleRaw),
      hasMoreLink,
      moreHref: moreLinkMatch?.[1] ?? "",
    };
  });
}

export function assertFeedPayload(feed) {
  assert.equal(feed.source, "supabase", `Expected supabase feed source, got: ${String(feed.source)}`);
  assert(Array.isArray(feed.posts) && Array.isArray(feed.sources), "Feed posts/sources must be arrays");

  const actualSourceIds = feed.sources.map((source) => source.id);
  assert.equal(
    actualSourceIds.length,
    EXPECTED_SOURCE_IDS.length,
    `Incorrect active source list: expected ${EXPECTED_SOURCE_IDS.length} sources, got ${actualSourceIds.length}`,
  );
  assert.deepEqual(
    [...actualSourceIds].sort(),
    [...EXPECTED_SOURCE_IDS].sort(),
    "Incorrect active source list",
  );
  assert(
    !actualSourceIds.includes("campus-events"),
    "Incorrect active source list: campus-events must not be active",
  );
  assert(
    !feed.posts.some((post) => post.sourceId === "campus-events"),
    "Stopped sports source in public posts",
  );
}

export function assertNoNextError(html, contextLabel) {
  assert(!/"digest":"[0-9]+"/.test(html), `Server rendering error: ${contextLabel}`);
  assert(
    !/__next_error__|NEXT_HTTP_ERROR_FALLBACK/.test(html),
    `Next.js error page marker detected: ${contextLabel}`,
  );
}

export function assertSectionsOverviewHtml(html, contextLabel = "/sections") {
  const cards = extractSectionOverviewCards(html);
  const titles = cards.map((card) => card.title);

  for (const forbidden of FORBIDDEN_SECTION_OVERVIEW_TITLES) {
    assert(
      !titles.includes(forbidden),
      `${contextLabel}: forbidden overview section card "${forbidden}" must not appear in .section-board (got: ${titles.join(", ")})`,
    );
  }

  assert.equal(
    cards.length,
    EXPECTED_SECTION_TITLES.length,
    `${contextLabel}: expected exactly ${EXPECTED_SECTION_TITLES.length} overview section cards, got ${cards.length} (${titles.join(", ")})`,
  );
  assert.deepEqual(
    titles,
    EXPECTED_SECTION_TITLES,
    `${contextLabel}: overview section cards mismatch (expected ${EXPECTED_SECTION_TITLES.join(", ")}, got ${titles.join(", ")})`,
  );

  const moreLinkCount = cards.filter((card) => card.hasMoreLink).length;
  assert.equal(
    moreLinkCount,
    EXPECTED_SECTION_TITLES.length,
    `${contextLabel}: expected ${EXPECTED_SECTION_TITLES.length} "查看更多" links in overview cards, got ${moreLinkCount}`,
  );
}

export function assertSectionQueryHtml(query, expectedHeading, isOverview, html) {
  const contextLabel = `/sections${query}`;
  assertNoNextError(html, contextLabel);

  const visibleBody = extractVisibleBody(html);
  assert(visibleBody.includes(BRAND_NAME), `Brand missing: ${contextLabel}`);

  const main = extractResolvedMain(html);
  assert(main, `Resolved <main> missing: ${contextLabel}`);
  const headings = extractHeadings(main.innerHtml);
  assert(
    headings.includes(expectedHeading),
    `Section query heading failed: ${contextLabel} (expected "${expectedHeading}", got ${JSON.stringify(headings)})`,
  );

  if (isOverview) {
    assertSectionsOverviewHtml(html, contextLabel);
  } else {
    assert(
      main.innerHtml.includes("返回全部板块"),
      `Section detail back link missing: ${contextLabel}`,
    );
  }
}

export function assertPageHtml(route, html) {
  assertNoNextError(html, route);

  const title = normalizeText(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
  assert(title.length > 0, `Document <title> missing: ${route}`);
  assert(!/川大24H|官方/.test(title), `Old brand remains in <title>: ${route}`);

  const visibleBody = extractVisibleBody(html);
  assert(visibleBody.includes(BRAND_NAME), `Brand missing: ${route}`);
  assert(!visibleBody.includes(REMOVED_SUBTITLE), `Old subtitle "${REMOVED_SUBTITLE}" remains in rendered body: ${route}`);
  assert(!visibleBody.includes("暂无已审核"), `Manual activity review text remains: ${route}`);

  const brands = extractBrandBlocks(visibleBody);
  assert(brands.length >= 1, `Brand header block (.workspace-brand) missing: ${route}`);
  for (const brand of brands) {
    assert.equal(brand.name, BRAND_NAME, `Brand name mismatch on ${route}: got "${brand.name}"`);
    assert.equal(
      brand.subtitle,
      BRAND_SUBTITLE,
      `Brand subtitle mismatch on ${route}: expected "${BRAND_SUBTITLE}", got "${brand.subtitle}"`,
    );
  }

  const sidebars = extractBalancedElements(
    visibleBody,
    "aside",
    (attrs) => /\bclass="[^"]*\bworkspace-sidebar\b[^"]*"/i.test(attrs),
  );
  assert(sidebars.length >= 1, `Desktop sidebar (.workspace-sidebar) missing: ${route}`);
  const sidebarText = normalizeText(sidebars[0].innerHtml);
  for (const removedLabel of REMOVED_SIDEBAR_LABELS) {
    assert(
      !sidebarText.includes(removedLabel),
      `Removed sidebar block "${removedLabel}" reappeared on ${route}`,
    );
  }
  assert(
    sidebarText.includes("反馈与建议"),
    `Feedback entry missing in sidebar: ${route}`,
  );
  const syncLinks = extractBalancedElements(
    sidebars[0].innerHtml,
    "a",
    (attrs) => /\bclass="[^"]*\bv2-sidebar-sync\b[^"]*"/i.test(attrs),
  );
  assert.equal(
    syncLinks.length,
    1,
    `Active 10-source sync link (.v2-sidebar-sync) missing or duplicated in sidebar on ${route} (found ${syncLinks.length})`,
  );
  const syncLink = syncLinks[0];
  const syncHref = syncLink.attrs.match(/\bhref=(?:"([^"]*)"|'([^']*)')/i);
  const syncHrefValue = (syncHref?.[1] ?? syncHref?.[2] ?? "").trim();
  assert.equal(
    syncHrefValue,
    "/me",
    `Sidebar sync link must point to /me on ${route}, got "${syncHrefValue}"`,
  );
  const syncVisibleText = normalizeText(syncLink.innerHtml);
  for (const forbiddenState of FORBIDDEN_SIDEBAR_SYNC_STATES) {
    assert(
      !syncVisibleText.includes(forbiddenState),
      `Sidebar sync link rendered offline/empty state "${forbiddenState}" on ${route}: "${syncVisibleText}"`,
    );
  }
  assert(
    /(?:^|[^\d])可筛\s*10\s*源(?:$|[^\d])/.test(syncVisibleText),
    `Sidebar sync link visible text must include "可筛 10 源" on ${route}, got "${syncVisibleText}"`,
  );
  const syncTitleMatch = syncLink.attrs.match(/\btitle=(?:"([^"]*)"|'([^']*)')/i);
  const syncTitle = (syncTitleMatch?.[1] ?? syncTitleMatch?.[2] ?? "").trim();
  assert(
    /(?:^|[^\d])10\s*个官方来源(?:$|[^\d])/.test(syncTitle),
    `Sidebar sync link title must include "10 个官方来源" on ${route}, got "${syncTitle}"`,
  );

  const desktopNav = extractNavLinks(visibleBody, "workspace-navigation");
  assert.deepEqual(
    desktopNav,
    EXPECTED_DESKTOP_NAV_ITEMS,
    `Desktop navigation mismatch on ${route}`,
  );

  const mobileNav = extractNavLinks(visibleBody, "mobile-bottom-nav");
  assert.deepEqual(
    mobileNav,
    EXPECTED_MOBILE_NAV_ITEMS,
    `Mobile 4-item bottom navigation mismatch on ${route}`,
  );

  const main = extractResolvedMain(html);
  assert(main, `Resolved <main> missing: ${route}`);
  const headings = extractHeadings(main.innerHtml);
  const expectedHeading = ROUTE_EXPECTED_HEADINGS[route];
  if (expectedHeading) {
    assert(
      headings.includes(expectedHeading),
      `Heading failed on ${route}: expected <h1> "${expectedHeading}", got ${JSON.stringify(headings)}`,
    );
  }

  if (route === "/" || route === "/featured") {
    assert(
      visibleBody.includes('aria-label="日历与即将截止"') && visibleBody.includes("即将截止"),
      `Featured deadline right-rail panel missing on ${route}`,
    );
  }

  if (route === "/sections") {
    assertSectionsOverviewHtml(html, route);
  }

  if (route === "/calendar") {
    assert(
      main.innerHtml.includes('aria-label="校园日程月历"'),
      "Calendar month view missing on /calendar",
    );
  }

  if (route === "/ranking" || route === "/trending") {
    assert(
      main.innerHtml.includes('aria-label="排行分类筛选"'),
      `Ranking filter bar missing on ${route}`,
    );
  }

  if (route === "/favorites" || route === "/saved") {
    assert(main.innerHtml.includes('role="tablist"'), `Favorites tabs missing on ${route}`);
  }

  if (route === "/sites") {
    const dirSections = extractBalancedElements(
      main.innerHtml,
      "section",
      (attrs) => /\bid="source-directory"/i.test(attrs),
    );
    assert(dirSections.length === 1, "Official source directory (#source-directory) missing on /sites");
    const dirText = normalizeText(dirSections[0].innerHtml);
    assert(dirText.includes("官方来源目录"), "Official source directory heading missing on /sites");
    assert(/共\s*17\s*个官网入口/.test(dirText), "Official source directory must list 17 official entries on /sites");
    assert(dirText.includes("官网直达"), "Official source direct link action missing on /sites");
    assert(normalizeText(main.innerHtml).includes("体育学院"), "Official site directory must keep 体育学院 on /sites");
  }

  if (route === "/me") {
    const mainText = normalizeText(main.innerHtml);
    assert(/(?:^|[^\d])10\s*个官方来源同步状态/.test(mainText), "10-source sync status heading missing on /me");
    const healthItems = extractBalancedElements(
      main.innerHtml,
      "div",
      (attrs) => /\bclass="[^"]*\bv2-source-health-item\b[^"]*"/i.test(attrs),
    );
    assert.equal(
      healthItems.length,
      EXPECTED_SOURCE_IDS.length,
      `Expected ${EXPECTED_SOURCE_IDS.length} source health items on /me, got ${healthItems.length}`,
    );
    for (const item of healthItems) {
      assert(
        !normalizeText(item.innerHtml).includes("体育学院"),
        "Stopped sports source (体育学院) must not appear in /me active sync health list",
      );
    }
  }

  if (route === "/events") {
    assert(main.innerHtml.includes('href="/calendar"'), "Events page link to /calendar missing");
  }

  if (route === "/feedback") {
    const mainText = normalizeText(main.innerHtml);
    assert(mainText.includes("说说你的想法") && mainText.includes("发送反馈"), "Feedback form missing");
    assert(!main.innerHtml.includes('type="file"'), "Screenshot upload must not be present");
  }
}

export async function verifyRelease(options = {}) {
  const origin = options.origin || process.argv[2] || "http://127.0.0.1:32024";
  const address = new URL(origin);
  assert(["http:", "https:"].includes(address.protocol), `Unsupported protocol: ${address.protocol}`);

  const explicitPublicOrigin = options.publicOrigin ?? process.argv[3] ?? process.env.NEXT_PUBLIC_SITE_URL;
  const publicOrigin = new URL(explicitPublicOrigin || origin).origin;
  const timeoutMs = options.timeoutMs ?? 45000;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const log = options.log ?? console.log;

  const request = async (requestPath, init = {}) => fetchImpl(new URL(requestPath, address), {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
  });

  const health = await request("/api/health");
  assert.equal(health.status, 200, "Health endpoint failed");
  assert.equal((await health.json()).service, "scu24h", "Unexpected health service identifier");

  const posts = await request("/api/posts");
  assert.equal(posts.status, 200, "Posts API failed");
  const feed = await posts.json();
  assertFeedPayload(feed);
  log(JSON.stringify({ database: feed.source, posts: feed.posts.length, sources: feed.sources.length }));

  let homeHtml = "";
  for (const route of VERIFIED_ROUTES) {
    const response = await request(route);
    assert.equal(response.status, 200, `Page failed: ${route} (HTTP ${response.status})`);
    const html = await response.text();
    assertPageHtml(route, html);
    if (route === "/") homeHtml = html;
    log(`page_ok ${route}`);
  }

  const asset = homeHtml.match(/(?:src|href)="(\/_next\/static\/[^"?]+(?:\?[^" ]*)?)"/);
  assert(asset, "Static asset missing");
  const nextAssetPath = asset[1].replaceAll("&amp;", "&");
  assert.equal((await request(nextAssetPath)).status, 200, `Static asset failed: ${nextAssetPath}`);
  for (const publicAsset of PUBLIC_STATIC_ASSETS) {
    assert.equal((await request(publicAsset)).status, 200, `Public static asset failed: ${publicAsset}`);
  }
  log("static_asset_ok");

  const invalidReport = await request("/api/link-reports", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(invalidReport.status, 400, "Invalid link report must be rejected with 400");
  log("invalid_feedback_rejected");

  for (const { query, heading, isOverview } of SECTION_QUERY_CASES) {
    const response = await request(`/sections${query}`);
    assert.equal(response.status, 200, `Section query failed: ${query}`);
    const html = await response.text();
    assertSectionQueryHtml(query, heading, isOverview, html);
  }
  log("section_query_edges_ok");

  const adminStatus = (await request("/api/admin/auth")).status;
  if (adminStatus === 403 || adminStatus === 404) {
    assert.equal(address.protocol, "http:", "Expected admin access on the HTTPS endpoint");
    for (const adminPath of ["/admin", "/admin/feedback", "/api/admin/dashboard", "/api/admin/feedback"]) {
      assert.equal((await request(adminPath)).status, adminStatus, `Inconsistent admin restriction: ${adminPath}`);
    }
    assert.equal((await request("/api/admin/auth", { method: "POST" })).status, adminStatus);
  } else {
    assert.equal(adminStatus, 200, `Unexpected /api/admin/auth status: ${adminStatus}`);
    assert.equal((await request("/api/admin/review", { method: "PATCH" })).status, 410);
    assert.equal((await request("/api/admin/session", { method: "POST" })).status, 410);
    assert.equal((await (await request("/api/admin/review")).json()).mode, "automatic");
    log("automatic_policy_ok");

    for (const privatePath of ["/api/admin/dashboard", "/api/admin/feedback"]) {
      const response = await request(privatePath);
      assert.equal(response.status, 401, `Private data exposed: ${privatePath}`);
      assert.equal(response.headers.get("cache-control"), "no-store");
    }

    for (const adminPage of ["/admin", "/admin/feedback"]) {
      const response = await request(adminPage);
      assert.equal(response.status, 200, `Admin page failed: ${adminPage}`);
      const html = await response.text();
      assertNoNextError(html, adminPage);
      assert(html.includes(BRAND_NAME), `Admin page brand missing: ${adminPage}`);
      assert(!html.includes("SUPABASE_SERVICE_ROLE_KEY"), "Private configuration in HTML");
      if (explicitPublicOrigin) {
        assert(
          html.includes(`href="${publicOrigin}/featured"`),
          "Admin return link must use the public website origin",
        );
      }
    }
  }

  for (const postPath of ["/api/feedback", "/api/visits"]) {
    assert.equal(
      (await request(postPath, {
        method: "POST",
        headers: { "content-type": "application/json", origin: publicOrigin },
        body: "{}",
      })).status,
      400,
      `Invalid POST payload must be rejected with 400: ${postPath}`,
    );
  }
  log("admin_and_feedback_privacy_ok");
}

function isDirectMain() {
  const entry = process.argv[1];
  if (!entry) return false;
  const selfPath = fileURLToPath(import.meta.url);
  return path.resolve(entry) === selfPath || path.basename(entry) === path.basename(selfPath);
}

if (isDirectMain()) {
  await verifyRelease();
}
