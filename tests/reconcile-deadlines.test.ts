import { afterEach, expect, test, vi } from "vitest";
import { reconcilePendingDeadlines } from "@/lib/reconcile-deadlines";
const mocks = vi.hoisted(() => ({ from: vi.fn(), fetch: vi.fn(), publish: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ from: mocks.from }) }));
vi.mock("@/lib/server-crawler", () => ({ enabledSourceIds: ["jwc"], fetchNoticeDeadline: mocks.fetch }));
vi.mock("@/lib/automatic-deadlines", () => ({ publishAutomaticDeadlines: mocks.publish }));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.clearAllMocks(); });
const post = { id: "1", source_id: "jwc", title: "报名通知", url: "https://jwc.scu.edu.cn/info/1/2.htm", published_at: "2026-10-01T00:00:00+08:00", published_precision: "date", fingerprint: "a".repeat(64), manual_overrides: [] as string[] };
function database(rows: typeof post[]) {
  let start = 0;
  const query = { select: vi.fn(), in: vi.fn(), eq: vi.fn(), order: vi.fn(), range: vi.fn(), abortSignal: vi.fn() };
  for (const key of ["select", "in", "eq", "order"] as const) query[key].mockReturnValue(query);
  query.range.mockImplementation((value: number) => { start = value; return query; });
  query.abortSignal.mockImplementation(async () => ({ data: rows.slice(start, start + 200), error: null }));
  mocks.from.mockReturnValue(query);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co"); vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-only-service-key");
  vi.spyOn(console, "log").mockImplementation(() => {});
  return query;
}
test.each([false, true])("stopped sources never fetch or publish deadline updates (all=%s)", async all => {
  const query = database(["campus-events", "mental-health", "press", "logistics", "security", "archives", "finance"].map(source_id => ({ ...post, source_id })));
  expect(await reconcilePendingDeadlines(true, all)).toMatchObject({ checked: 0, updated: 0 });
  expect(query.in).toHaveBeenCalledWith("source_id", ["jwc"]);
  expect(mocks.fetch).not.toHaveBeenCalled();
  expect(mocks.publish).not.toHaveBeenCalled();
});
test("all mode reviews every page without restricting the stored deadline status", async () => {
  const query = database(Array.from({ length: 201 }, (_, index) => ({ ...post, id: String(index) })));
  mocks.fetch.mockResolvedValue({ deadline_checked: true, deadline_at: "2026-10-29T10:00:00Z" }); mocks.publish.mockResolvedValue(1);
  expect(await reconcilePendingDeadlines(true, true)).toMatchObject({ checked: 201, confirmed: 201, updated: 201, unavailable: 0 });
  expect(query.range.mock.calls.map(([start]) => start)).toEqual([0, 200]);
  expect(query.eq).not.toHaveBeenCalledWith("deadline_status", "pending");
});
test("counts every published decision when reconciliation runs concurrently", async () => {
  database(Array.from({ length: 4 }, (_, index) => ({ ...post, id: String(index) })));
  mocks.fetch.mockResolvedValue({ deadline_checked: true, deadline_at: "2026-10-29T10:00:00Z" });
  mocks.publish.mockImplementation(async () => { await Promise.resolve(); return 1; });
  expect(await reconcilePendingDeadlines(true)).toEqual({ checked: 4, confirmed: 4, omitted: 0, unavailable: 0, updated: 4 });
});
test("failed original pages never clear a stored cutoff and protected rows remain untouched", async () => {
  const query = database([post, { ...post, id: "protected", manual_overrides: ["deadlineAt"] }]);
  mocks.fetch.mockRejectedValue(new Error("source_unavailable"));
  expect(await reconcilePendingDeadlines(true)).toMatchObject({ checked: 1, unavailable: 1, updated: 0 });
  expect(query.eq).toHaveBeenCalledWith("deadline_status", "pending");
  expect(mocks.publish).not.toHaveBeenCalled();
});
