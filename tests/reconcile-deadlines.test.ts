import { afterEach, expect, test, vi } from "vitest";
import { reconcilePendingDeadlines } from "@/lib/reconcile-deadlines";

const rows = Array.from({ length: 4 }, (_, index) => ({ id: String(index), source_id: "jwc", title: "通知", url: "https://jwc.scu.edu.cn/info/1/2.htm", published_at: "2026-10-01T00:00:00Z", published_precision: "date", fingerprint: String(index), manual_overrides: [] }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ order: () => ({ limit: () => ({ abortSignal: async () => ({ data: rows, error: null }) }) }) }) }) }) }) }) }));
vi.mock("@/lib/server-crawler", () => ({ enabledSourceIds: ["jwc"], fetchNoticeDeadline: async (_id: string, notice: object) => ({ ...notice, deadline_at: "2026-10-15T10:00:00.000Z" }) }));
vi.mock("@/lib/automatic-deadlines", () => ({ publishAutomaticDeadlines: async () => 1 }));
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

test("counts every published decision when reconciliation runs concurrently", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key");
  vi.spyOn(console, "log").mockImplementation(() => {});
  expect(await reconcilePendingDeadlines(true)).toEqual({ checked: 4, confirmed: 4, omitted: 0, unavailable: 0, updated: 4 });
});
