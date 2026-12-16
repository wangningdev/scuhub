import { afterEach, beforeEach, expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => mocks }));

import { POST as feedback } from "@/app/api/feedback/route";
import { POST as visit } from "@/app/api/visits/route";
import { GET as auth, POST as login, DELETE as logout } from "@/app/api/admin/auth/route";
import { GET as dashboard } from "@/app/api/admin/dashboard/route";
import { GET as inbox, PATCH as update } from "@/app/api/admin/feedback/route";
import { adminCookieName, adminConfigured, createAdminSession, validAdminSession } from "@/lib/admin-auth";
import { identityHash, localPagePath, shanghaiDay } from "@/lib/feedback-server";

const uuid = "5e930b8f-82c0-4c6a-8f5e-a71dbdf5092b";
function request(path: string, method = "GET", body?: unknown, headers: Record<string, string> = {}, siteUrl = "http://localhost:3000") {
  return new Request(`${siteUrl}${path}`, { method, headers: { origin: siteUrl, "content-type": "application/json", "user-agent": "Mozilla/5.0 Chrome/130.0 Safari/537.36", "x-real-ip": "192.0.2.1", ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
}
const sessionHeaders = () => ({ cookie: `${adminCookieName}=${createAdminSession()}` });
beforeEach(() => {
  for (const name of ["ADMIN_REVIEW_ACCESS_CODE", "ADMIN_REVIEW_CODE", "ADMIN_REVIEW_SALT", "ADMIN_REVIEW_SESSION_SECRET"]) vi.stubEnv(name, "");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service");
  vi.stubEnv("LINK_REPORT_SALT", "feedback-salt");
  vi.stubEnv("ADMIN_ACCESS_CODE", "private-test-code");
  vi.stubEnv("ADMIN_SESSION_SECRET", "s".repeat(64));
  vi.stubEnv("ADMIN_SITE_URL", "");
  mocks.rpc.mockResolvedValue({ data: true, error: null });
});
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

test("signed sessions expire, reject tampering, and invalidate after a credential change", () => {
  const now = Date.parse("2026-10-15T12:00:00Z");
  const token = createAdminSession(now);
  expect(validAdminSession(token, now + 1000)).toBe(true);
  expect(validAdminSession(token, now + 8 * 3_600_000)).toBe(false);
  expect(validAdminSession(token + "a", now)).toBe(false);
  expect(validAdminSession(`x.${token.split(".")[1]}`, now)).toBe(false);
  vi.stubEnv("ADMIN_ACCESS_CODE", "replacement-code");
  expect(validAdminSession(token, now)).toBe(false);
  vi.stubEnv("ADMIN_SESSION_SECRET", "short");
  expect(adminConfigured()).toBe(false);
});

test("legacy deployment credentials work without enabling old review endpoints", () => {
  vi.stubEnv("ADMIN_ACCESS_CODE", ""); vi.stubEnv("ADMIN_SESSION_SECRET", "");
  vi.stubEnv("ADMIN_REVIEW_ACCESS_CODE", "existing-admin-code"); vi.stubEnv("ADMIN_REVIEW_SALT", "x".repeat(32));
  expect(adminConfigured()).toBe(true);
  expect(validAdminSession(createAdminSession())).toBe(true);
});

test("authentication uses persistent throttling and http-only cookies for local development", async () => {
  const wrong = await login(request("/api/admin/auth", "POST", { code: "incorrect" }));
  expect(wrong.status).toBe(401);
  const response = await login(request("/api/admin/auth", "POST", { code: "private-test-code" }, { "x-forwarded-proto": "https" }));
  expect(response.status).toBe(200);
  const cookie = response.headers.get("set-cookie")!;
  expect(cookie).toContain("HttpOnly"); expect(cookie).toContain("SameSite=strict"); expect(cookie).toContain("Max-Age=28800"); expect(cookie).not.toContain("Secure");
  expect(mocks.rpc).toHaveBeenCalledWith("consume_admin_login", expect.objectContaining({ p_key_hash: expect.stringMatching(/^[a-f0-9]{64}$/) }));
  expect((await (await auth(request("/api/admin/auth", "GET", undefined, sessionHeaders()))).json()).authenticated).toBe(true);
  expect((await logout(request("/api/admin/auth", "DELETE"))).headers.get("set-cookie")).toContain("Max-Age=0");
  mocks.rpc.mockResolvedValue({ data: false, error: null });
  expect((await login(request("/api/admin/auth", "POST", { code: "private-test-code" }))).status).toBe(429);
});

test("SSH admin origin stays separate from public feedback and rejects forwarded-header spoofing", async () => {
  const tunnel = "http://localhost:33025";
  vi.stubEnv("ADMIN_SITE_URL", tunnel);
  const body = { code: "private-test-code" };
  expect((await login(request("/api/admin/auth", "POST", body))).status).toBe(403);
  expect((await login(request("/api/admin/auth", "POST", body, {
    "x-forwarded-host": "localhost:33025", "x-forwarded-proto": "http", host: "localhost:33025",
  }))).status).toBe(403);
  expect((await login(request("/api/admin/auth", "POST", body, {
    origin: "https://evil.example", "x-forwarded-host": "localhost:33025",
  }, tunnel))).status).toBe(403);
  const response = await login(request("/api/admin/auth", "POST", body, {}, tunnel));
  expect(response.status).toBe(200);
  expect(response.headers.get("set-cookie")).not.toContain("Secure");
  expect((await logout(request("/api/admin/auth", "DELETE", undefined, {}, tunnel))).status).toBe(200);
  expect((await update(request("/api/admin/feedback", "PATCH", { id: uuid, status: "resolved", adminNote: "" }, sessionHeaders()))).status).toBe(403);
  mocks.rpc.mockResolvedValue({ data: "accepted", error: null });
  expect((await feedback(request("/api/feedback", "POST", { message: "正常公众反馈", requestId: uuid }))).status).toBe(201);
  expect((await feedback(request("/api/feedback", "POST", { message: "正常公众反馈", requestId: uuid }, {}, tunnel))).status).toBe(403);
  expect((await visit(request("/api/visits", "POST", { path: "/featured", eventId: uuid }, {}, tunnel))).status).toBe(403);
});

test("admin cookie follows the configured HTTPS origin rather than untrusted proxy headers", async () => {
  const admin = "https://admin.example.com";
  vi.stubEnv("ADMIN_SITE_URL", admin);
  const response = await login(request("/api/admin/auth", "POST", { code: "private-test-code" }, { "x-forwarded-proto": "http" }, admin));
  expect(response.status).toBe(200);
  expect(response.headers.get("set-cookie")).toContain("Secure");
  expect((await auth(request("/api/admin/auth", "GET", undefined, sessionHeaders(), admin))).status).toBe(200);
  expect((await logout(request("/api/admin/auth", "DELETE", undefined, {}, admin))).headers.get("set-cookie")).toContain("Secure");
});

test("public HTTP blocks private routes and unexpired sessions before reading data", async () => {
  const site = "http://campus.example.com";
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", site);
  const existing = sessionHeaders();
  const blockedLogin = request("/api/admin/auth", "POST", { code: "private-test-code" }, {}, site);
  const readBody = vi.spyOn(blockedLogin.body!, "getReader");
  const responses = await Promise.all([
    login(blockedLogin),
    auth(request("/api/admin/auth", "GET", undefined, existing, site)),
    logout(request("/api/admin/auth", "DELETE", undefined, existing, site)),
    dashboard(request("/api/admin/dashboard", "GET", undefined, existing, site)),
    inbox(request("/api/admin/feedback", "GET", undefined, existing, site)),
    update(request("/api/admin/feedback", "PATCH", { id: uuid, status: "resolved", adminNote: "" }, existing, site)),
  ]);
  for (const response of responses) {
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "admin_origin_unavailable" });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.has("set-cookie")).toBe(false);
  }
  expect(readBody).not.toHaveBeenCalled();
  expect(mocks.rpc).not.toHaveBeenCalled();
  expect(mocks.from).not.toHaveBeenCalled();

  mocks.rpc.mockResolvedValueOnce({ data: "accepted", error: null });
  expect((await feedback(request("/api/feedback", "POST", { requestId: uuid, message: "正常公众反馈" }, {}, site))).status).toBe(201);
  expect((await visit(request("/api/visits", "POST", { eventId: uuid, path: "/featured" }, {}, site))).status).toBe(204);
});

test("cross-site writes and unauthenticated private reads are rejected before database calls", async () => {
  const foreign = { origin: "https://evil.example", "x-forwarded-host": "evil.example" };
  expect((await login(request("/api/admin/auth", "POST", { code: "private-test-code" }, foreign))).status).toBe(403);
  expect((await feedback(request("/api/feedback", "POST", { message: "这是一条反馈", requestId: uuid }, foreign))).status).toBe(403);
  expect((await logout(request("/api/admin/auth", "DELETE", undefined, foreign))).status).toBe(403);
  expect((await dashboard(request("/api/admin/dashboard"))).status).toBe(401);
  expect((await inbox(request("/api/admin/feedback"))).status).toBe(401);
  expect((await update(request("/api/admin/feedback", "PATCH", {}))).status).toBe(401);
  expect(mocks.rpc).not.toHaveBeenCalled(); expect(mocks.from).not.toHaveBeenCalled();
});

test("feedback validates boundaries, strips no sensitive query values, and acknowledges honeypots without storage", async () => {
  for (const body of [{ message: "短", requestId: uuid }, { message: "x".repeat(2001), requestId: uuid }, { message: "valid feedback", requestId: uuid, email: "invalid" }, { message: "valid feedback", requestId: uuid, pagePath: "/feedback?token=secret" }, { message: "valid feedback", requestId: uuid, pagePath: "//evil.example" }]) {
    expect((await feedback(request("/api/feedback", "POST", body))).status).toBe(400);
  }
  expect((await feedback(request("/api/feedback", "POST", { message: "valid feedback", requestId: uuid, hp: "robot" }))).status).toBe(201);
  expect(mocks.rpc).not.toHaveBeenCalled();
  mocks.rpc.mockResolvedValue({ data: "accepted", error: null });
  expect((await feedback(request("/api/feedback", "POST", { message: "  valid feedback  ", email: "", requestId: uuid, pagePath: "/featured" }))).status).toBe(201);
  expect(mocks.rpc.mock.calls[0][1]).toMatchObject({ p_message: "valid feedback", p_email: null, p_page_path: "/featured" });
  mocks.rpc.mockResolvedValue({ data: "rate_limited", error: null });
  expect((await feedback(request("/api/feedback", "POST", { message: "valid feedback", requestId: uuid }))).status).toBe(429);
});

test("body limits and missing configuration fail closed", async () => {
  expect((await feedback(request("/api/feedback", "POST", { message: "x".repeat(13_000), requestId: uuid }))).status).toBe(413);
  expect((await login(request("/api/admin/auth", "POST", { code: "x" }, { "content-type": "text/plain" }))).status).toBe(415);
  vi.stubEnv("ADMIN_SESSION_SECRET", "");
  expect((await login(request("/api/admin/auth", "POST", { code: "private-test-code" }))).status).toBe(503);
  expect(mocks.rpc).not.toHaveBeenCalled();
});

test.each([
  ["/calendar", "/events"],
  ["/me", "/favorites"],
  ["/saved", "/favorites"],
  ["/trending", "/ranking"],
])("visits accept %s and call the existing RPC with %s", async (path, canonical) => {
  const result = await visit(request("/api/visits", "POST", { path, eventId: uuid }));
  expect(result.status).toBe(204);
  expect(mocks.rpc).toHaveBeenCalledWith("record_site_visit", expect.objectContaining({ p_path: canonical }));
});

test("visits reject arbitrary paths, exclude robots, and transmit only daily hashes", async () => {
  expect((await visit(request("/api/visits", "POST", { path: "/admin", eventId: uuid }))).status).toBe(400);
  expect((await visit(request("/api/visits", "POST", { path: "/featured", eventId: uuid }, { "user-agent": "Googlebot/2.1" }))).status).toBe(204);
  expect(mocks.rpc).not.toHaveBeenCalled();
  expect((await visit(request("/api/visits", "POST", { path: "/featured", eventId: uuid }))).status).toBe(204);
  expect(mocks.rpc.mock.calls[0][1]).toEqual({ p_event_id: uuid, p_path: "/featured", p_visitor_hash: expect.stringMatching(/^[a-f0-9]{64}$/) });
  expect(JSON.stringify(mocks.rpc.mock.calls)).not.toContain("192.0.2.1");
  expect(shanghaiDay(new Date("2026-10-15T16:00:00Z"))).toBe("2026-10-16");
  expect(identityHash(request("/"), "visit")).not.toBe(identityHash(request("/", "GET", undefined, { "user-agent": "different browser" }), "visit"));
  for (const path of ["/admin", "/api/health", "https://evil.example", "/feedback#secret", "/feedback?password=secret", "/../admin"]) expect(localPagePath(path)).toBe(false);
});

test("private dashboard enforces allowed ranges and cache isolation", async () => {
  expect((await dashboard(request("/api/admin/dashboard?days=12", "GET", undefined, sessionHeaders()))).status).toBe(400);
  mocks.rpc.mockResolvedValue({ data: { today: { pageviews: 1, visitors: 1 }, series: [], startedAt: null }, error: null });
  const response = await dashboard(request("/api/admin/dashboard?days=30", "GET", undefined, sessionHeaders()));
  expect(response.status).toBe(200); expect(response.headers.get("cache-control")).toBe("no-store");
  expect(mocks.rpc).toHaveBeenCalledWith("get_admin_dashboard", { p_days: 30 });
});

test("feedback updates reject CSRF, unknown status, overlong notes and invalid ids", async () => {
  const body = { id: uuid, status: "resolved", adminNote: "已处理" };
  expect((await update(request("/api/admin/feedback", "PATCH", body, { ...sessionHeaders(), origin: "https://evil.example" }))).status).toBe(403);
  for (const invalid of [{ ...body, id: "not-uuid" }, { ...body, status: "published" }, { ...body, adminNote: "x".repeat(2001) }]) {
    expect((await update(request("/api/admin/feedback", "PATCH", invalid, sessionHeaders()))).status).toBe(400);
  }
  expect(mocks.from).not.toHaveBeenCalled();
});

test("authenticated feedback pagination and moderation return only the defined private fields", async () => {
  const query = {
    select: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(), range: vi.fn(), maybeSingle: vi.fn(),
  };
  const row = { id: uuid, message: "希望增加这个功能", email: "student@example.com", page_path: "/featured", created_at: "2026-10-15T12:00:00Z", status: "new", admin_note: "" };
  query.range.mockResolvedValue({ data: [row], count: 22, error: null });
  query.maybeSingle.mockResolvedValue({ data: { id: uuid }, error: null });
  mocks.from.mockReturnValue(query);
  const response = await inbox(request("/api/admin/feedback?status=new&page=2", "GET", undefined, sessionHeaders()));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ items: [{ id: uuid, message: row.message, email: row.email, pagePath: row.page_path, createdAt: row.created_at, status: "new", adminNote: "" }], total: 22, page: 2, pageSize: 20 });
  expect(query.range).toHaveBeenCalledWith(20, 39);
  expect(query.eq).toHaveBeenCalledWith("status", "new");
  expect((await update(request("/api/admin/feedback", "PATCH", { id: uuid, status: "resolved", adminNote: "  已处理  " }, sessionHeaders()))).status).toBe(200);
  expect(query.update).toHaveBeenCalledWith(expect.objectContaining({ status: "resolved", admin_note: "已处理" }));
  query.maybeSingle.mockResolvedValue({ data: null, error: null });
  expect((await update(request("/api/admin/feedback", "PATCH", { id: uuid, status: "resolved", adminNote: "" }, sessionHeaders()))).status).toBe(404);
});
