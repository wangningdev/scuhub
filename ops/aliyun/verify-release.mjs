import assert from "node:assert/strict";

const origin = process.argv[2] || "http://127.0.0.1:32024";
const address = new URL(origin);
assert(["http:", "https:"].includes(address.protocol));
const publicOrigin = new URL(process.argv[3] || process.env.NEXT_PUBLIC_SITE_URL || origin).origin;
const request = async (path, options = {}) => fetch(new URL(path, address), {
  ...options,
  signal: AbortSignal.timeout(45000),
});
const health = await request("/api/health");
assert.equal(health.status, 200);
assert.equal((await health.json()).service, "scu24h");
const posts = await request("/api/posts");
assert.equal(posts.status, 200);
const feed = await posts.json();
assert.equal(feed.source, "supabase");
assert(Array.isArray(feed.posts) && Array.isArray(feed.sources));
// This standalone verifier also runs on hosts without the application source tree.
const expectedSourceIds = ["jwc", "gs", "xgb", "ygb", "career", "tuanwei", "kyy", "library-feed", "health", "competition"];
assert.deepEqual(feed.sources.map(source => source.id).sort(), expectedSourceIds.sort(), "Incorrect active source list");
assert(!feed.posts.some(post => post.sourceId === "campus-events"), "Stopped sports source in public posts");
console.log(JSON.stringify({ database: feed.source, posts: feed.posts.length, sources: feed.sources.length }));
let home;
for (const route of ["/", "/featured", "/timeline", "/events", "/sites", "/news", "/ranking", "/sections", "/favorites", "/feedback"]) {
  const response = await request(route);
  assert.equal(response.status, 200, `Page failed: ${route}`);
  const html = await response.text();
  assert(html.includes("万事屋"), `Brand missing: ${route}`);
  assert(html.includes("个人信息小站"), `Site description missing: ${route}`);
  const title = html.match(/<title>(.*?)<\/title>/)?.[1] ?? "";
  assert(!/川大24H|官方/.test(title), `Old brand remains: ${route}`);
  assert(!/"digest":"[0-9]+"/.test(html), `Server rendering error: ${route}`);
  const expectedHeading = { "/": "精选", "/featured": "精选", "/timeline": "全部动态", "/ranking": "热点榜", "/events": "校园活动" }[route];
  if (expectedHeading) assert(html.includes(`<h1>${expectedHeading}</h1>`), `Heading failed: ${route}`);
  if (route === "/" || route === "/featured") assert(html.includes('aria-label="即将截止的学生事项"'), "Featured deadline panel missing");
  for (const label of ["精选", "全部动态", "分板块", "热点榜", "校园网站", "我的收藏"]) assert(html.includes(`>${label}</span>`), `Navigation missing: ${label}`);
  assert(!html.includes("暂无已审核"), "Manual activity review text remains");
  if (route === "/sections") {
    assert(html.includes("分板块浏览"), "Sections page heading missing");
    assert((html.match(/class="section-column"/g) ?? []).length >= 5, "Sections content missing");
    assert((html.match(/查看更多/g) ?? []).length >= 5, "Sections finished content missing");
  }
  if (route === "/favorites") {
    assert(html.includes("<h1>我的收藏</h1>"), "Favorites page heading missing");
    assert(html.includes('role="tablist"'), "Favorites tabs missing");
  }
  assert(html.includes("反馈与建议"), `Feedback entry missing: ${route}`);
  if (route === "/feedback") {
    assert(html.includes("说说你的想法") && html.includes("发送反馈"), "Feedback form missing");
    assert(!html.includes('type="file"'), "Screenshot upload must not be present");
  }
  if (route === "/") home = html;
  console.log(`page_ok ${route}`);
}
const asset = home.match(/(?:src|href)="(\/_next\/static\/[^"?]+(?:\?[^" ]*)?)"/);
assert(asset, "Static asset missing");
assert.equal((await request(asset[1].replaceAll("&amp;", "&"))).status, 200);
console.log("static_asset_ok");
const invalidReport = await request("/api/link-reports", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
});
assert.equal(invalidReport.status, 400);
console.log("invalid_feedback_rejected");
for (const [query, heading] of [["?category=%25", "分板块浏览"], ["?category=教务学习&category=科研竞赛", "分板块浏览"], ["?category=教务学习", "教务学习"]]) {
  const response = await request(`/sections${query}`);
  assert.equal(response.status, 200, `Section query failed: ${query}`);
  const html = await response.text();
  assert(html.includes("万事屋") && !/"digest":"[0-9]+"/.test(html), `Section query rendering failed: ${query}`);
  assert(html.includes(`<h1>${heading}</h1>`), `Section query heading failed: ${query}`);
}
console.log("section_query_edges_ok");
const adminStatus = (await request("/api/admin/auth")).status;
if (adminStatus === 403 || adminStatus === 404) {
  assert.equal(address.protocol, "http:", "Expected admin access on the HTTPS endpoint");
  for (const path of ["/admin", "/admin/feedback", "/api/admin/dashboard", "/api/admin/feedback"]) {
    assert.equal((await request(path)).status, adminStatus, `Inconsistent admin restriction: ${path}`);
  }
  assert.equal((await request("/api/admin/auth", { method: "POST" })).status, adminStatus);
} else {
  assert.equal(adminStatus, 200);
  assert.equal((await request("/api/admin/review", { method: "PATCH" })).status, 410);
  assert.equal((await request("/api/admin/session", { method: "POST" })).status, 410);
  assert.equal((await (await request("/api/admin/review")).json()).mode, "automatic");
  console.log("automatic_policy_ok");
  for (const path of ["/api/admin/dashboard", "/api/admin/feedback"]) {
    const response = await request(path);
    assert.equal(response.status, 401, `Private data exposed: ${path}`);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
  for (const path of ["/admin", "/admin/feedback"]) {
    const response = await request(path);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert(html.includes("万事屋") && !/"digest":"[0-9]+"/.test(html), `Admin page failed: ${path}`);
    assert(!html.includes("SUPABASE_SERVICE_ROLE_KEY"), "Private configuration in HTML");
    if (process.argv[3] || process.env.NEXT_PUBLIC_SITE_URL) {
      assert(html.includes(`href="${publicOrigin}/featured"`), "Admin return link must use the public website origin");
    }
  }
}
for (const path of ["/api/feedback", "/api/visits"]) {
  assert.equal((await request(path, { method: "POST", headers: { "content-type": "application/json", origin: publicOrigin }, body: "{}" })).status, 400);
}
console.log("admin_and_feedback_privacy_ok");
