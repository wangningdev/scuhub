// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import AdminDashboard from "@/components/admin-dashboard";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const summary = {
  today: { pageviews: 42, visitors: 18 }, totals: { pageviews: 170, feedback: 1, pending: 1 },
  series: [{ date: "2026-10-15", pageviews: 42, visitors: 18 }],
  pages: [{ path: "/featured", pageviews: 42 }], startedAt: "2026-10-15T01:00:00Z",
};
const item = { id: "suggestion-1", message: "希望增加考试安排提醒", email: "student@example.com", pagePath: "/featured", createdAt: "2026-10-15T03:00:00Z", status: "new", adminNote: "" };

test("public links leave the admin tunnel while admin navigation remains relative", async () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://campus.example.com");
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/admin/auth") return init?.method === "POST" ? json({ ok: true }) : json({ authenticated: false, configured: true });
    if (url.startsWith("/api/admin/dashboard")) return json(summary);
    return json({ items: [], total: 0, page: 1, pageSize: 20 });
  }));
  render(<AdminDashboard />);
  await screen.findByLabelText("管理员访问码");
  expect(screen.getByRole("link", { name: "返回万事屋" }).getAttribute("href")).toBe("https://campus.example.com/featured");
  fireEvent.change(screen.getByLabelText("管理员访问码"), { target: { value: "valid-admin-code" } });
  fireEvent.click(screen.getByRole("button", { name: "进入后台" }));
  await screen.findByText("今日浏览量");
  expect(screen.getByRole("link", { name: "查看反馈入口" }).getAttribute("href")).toBe("https://campus.example.com/feedback");
  expect(screen.getByRole("link", { name: "返回网站" }).getAttribute("href")).toBe("https://campus.example.com/featured");
  expect(screen.getByRole("link", { name: "网站概览" }).getAttribute("href")).toBe("/admin");
  expect(screen.getByRole("link", { name: /反馈管理/ }).getAttribute("href")).toBe("/admin/feedback");
});

test.each(["", "javascript:alert(1)", "https://name:password@example.com"])("invalid public URL %s keeps the safe relative fallback", async (siteUrl) => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", siteUrl);
  vi.stubGlobal("fetch", vi.fn(async () => json({ authenticated: false, configured: true })));
  render(<AdminDashboard />);
  await screen.findByLabelText("管理员访问码");
  expect(screen.getByRole("link", { name: "返回万事屋" }).getAttribute("href")).toBe("/featured");
});

test("does not fetch private data before authentication and explains a rejected code", async () => {
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => init?.method === "POST" ? json({ error: "invalid_code" }, 401) : json({ authenticated: false, configured: true }));
  vi.stubGlobal("fetch", fetcher);
  render(<AdminDashboard />);
  await screen.findByLabelText("管理员访问码");
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("今日浏览量")).toBeNull();
  fireEvent.change(screen.getByLabelText("管理员访问码"), { target: { value: "wrong-code" } });
  fireEvent.click(screen.getByRole("button", { name: "进入后台" }));
  await screen.findByText("访问码不正确，请检查后重试。");
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls.every(([url]) => url === "/api/admin/auth")).toBe(true);
});

test("renders actual dashboard values and requests the selected date range", async () => {
  const fetcher = vi.fn(async (url: string) => {
    if (url === "/api/admin/auth") return json({ authenticated: true, configured: true });
    if (url.startsWith("/api/admin/dashboard")) return json(summary);
    return json({ items: [item], total: 1, page: 1, pageSize: 20 });
  });
  vi.stubGlobal("fetch", fetcher);
  render(<AdminDashboard />);
  await screen.findByText("今日浏览量");
  expect(screen.getByText("18", { selector: "strong" })).toBeTruthy();
  expect(screen.getByText("希望增加考试安排提醒")).toBeTruthy();
  expect(screen.getByRole("img").getAttribute("aria-label")).toContain("42 次浏览");
  fireEvent.click(screen.getByRole("button", { name: "最近 30 天" }));
  await waitFor(() => expect(fetcher.mock.calls.some(([url]) => url === "/api/admin/dashboard?days=30")).toBe(true));
});

test("an expired session returns to login without showing statistics", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => url === "/api/admin/auth" ? json({ authenticated: true, configured: true }) : json({ error: "unauthorized" }, 401)));
  render(<AdminDashboard />);
  await screen.findByText("登录已过期，请重新输入访问码。");
  expect(screen.queryByText("今日浏览量")).toBeNull();
  expect(screen.queryByText("网站概览")).toBeNull();
});

test("stores feedback status and internal note without an email action", async () => {
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/admin/auth") return json({ authenticated: true, configured: true });
    if (init?.method === "PATCH") return json({ ok: true });
    return json({ items: [item], total: 21, page: 1, pageSize: 20 });
  });
  vi.stubGlobal("fetch", fetcher);
  render(<AdminDashboard initialView="feedback" />);
  await screen.findByLabelText("处理状态");
  expect(screen.getByText("student@example.com", { selector: "dd" })).toBeTruthy();
  fireEvent.change(screen.getByLabelText("处理状态"), { target: { value: "resolved" } });
  fireEvent.change(screen.getByLabelText("内部备注", { exact: false }), { target: { value: "已加入下个版本安排" } });
  fireEvent.click(screen.getByRole("button", { name: "保存处理结果" }));
  await screen.findByText("处理结果已保存。");
  const patch = fetcher.mock.calls.find(([, init]) => init?.method === "PATCH");
  expect(patch?.[0]).toBe("/api/admin/feedback");
  expect(JSON.parse(patch?.[1]?.body as string)).toEqual({ id: "suggestion-1", status: "resolved", adminNote: "已加入下个版本安排" });
  expect(screen.getByText("保存处理记录不会发送邮件")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "下一页反馈" }));
  await waitFor(() => expect(fetcher.mock.calls.some(([url]) => url === "/api/admin/feedback?status=all&page=2")).toBe(true));
  fireEvent.click(screen.getByRole("button", { name: "处理中" }));
  await waitFor(() => expect(fetcher.mock.calls.some(([url]) => url === "/api/admin/feedback?status=in_progress&page=1")).toBe(true));
});

test("empty statistics explain collection start instead of fabricating a trend", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url === "/api/admin/auth") return json({ authenticated: true, configured: true });
    if (url.startsWith("/api/admin/dashboard")) return json({ today: { pageviews: 0, visitors: 0 }, totals: { pageviews: 0, feedback: 0, pending: 0 }, series: [], pages: [], startedAt: null });
    return json({ items: [], total: 0, page: 1, pageSize: 20 });
  }));
  render(<AdminDashboard />);
  await screen.findByText("等待第一位访客");
  expect(screen.getByText("还没有访问记录")).toBeTruthy();
  expect(screen.getByText("暂时没有反馈")).toBeTruthy();
  expect(screen.queryByRole("img")).toBeNull();
});

test("late private responses cannot restore data after session expiry and reauthentication", async () => {
  let finishDashboard!: (response: Response) => void;
  let dashboardRequests = 0;
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/admin/auth") return init?.method === "POST" ? json({ ok: true }) : json({ authenticated: true, configured: true });
    if (url.startsWith("/api/admin/dashboard")) {
      dashboardRequests += 1;
      return dashboardRequests === 1 ? new Promise<Response>((resolve) => { finishDashboard = resolve; }) : json({ error: "unavailable" }, 503);
    }
    return dashboardRequests === 1 ? json({ error: "unauthorized" }, 401) : json({ items: [], total: 0, page: 1, pageSize: 20 });
  });
  vi.stubGlobal("fetch", fetcher);
  render(<AdminDashboard />);
  await screen.findByText("登录已过期，请重新输入访问码。");
  await act(async () => { finishDashboard(json(summary)); });
  fireEvent.change(screen.getByLabelText("管理员访问码"), { target: { value: "valid-admin-code" } });
  fireEvent.click(screen.getByRole("button", { name: "进入后台" }));
  await screen.findByText("后台服务暂不可用，请稍后重试。");
  expect(screen.queryByText("今日浏览量")).toBeNull();
  expect(screen.queryByText("希望增加考试安排提醒")).toBeNull();
});

test("moving the final filtered feedback off its last page returns to an available page", async () => {
  let moved = false;
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/admin/auth") return json({ authenticated: true, configured: true });
    if (init?.method === "PATCH") { moved = true; return json({ ok: true }); }
    const page = Number(new URL(url, "http://localhost").searchParams.get("page"));
    return json({ items: moved && page === 2 ? [] : [{ ...item, id: `suggestion-${page}`, message: `第 ${page} 页的建议` }], total: moved ? 20 : 21, page, pageSize: 20 });
  });
  vi.stubGlobal("fetch", fetcher);
  render(<AdminDashboard initialView="feedback" />);
  await screen.findByLabelText("处理状态");
  fireEvent.click(screen.getByRole("button", { name: "待处理" }));
  await waitFor(() => expect(fetcher.mock.calls.some(([url]) => url === "/api/admin/feedback?status=new&page=1")).toBe(true));
  await waitFor(() => expect(screen.getByRole("button", { name: "下一页反馈" }).hasAttribute("disabled")).toBe(false));
  fireEvent.click(screen.getByRole("button", { name: "下一页反馈" }));
  await screen.findByText("第 2 / 2 页");
  fireEvent.change(screen.getByLabelText("处理状态"), { target: { value: "resolved" } });
  fireEvent.click(screen.getByRole("button", { name: "保存处理结果" }));
  await screen.findByText("第 1 / 1 页");
  expect(screen.getByRole("button", { name: "下一页反馈" }).hasAttribute("disabled")).toBe(true);
  expect(screen.getByText("第 1 页的建议", { selector: ".adm-feedback-message p" })).toBeTruthy();
});
