import { afterEach, expect, test, vi } from "vitest";
import { publishAutomaticDeadlines } from "@/lib/automatic-deadlines";
import type { ServerNotice } from "@/lib/server-crawler";

const mocks = vi.hoisted(() => ({ read: vi.fn(), update: vi.fn(), filter: vi.fn(), save: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ from: () => ({
  select: () => ({ in: () => ({ abortSignal: mocks.read }) }),
  update: (value: unknown) => { mocks.update(value); return { eq: () => ({ not: (...args: unknown[]) => { mocks.filter(...args); return { or: () => ({ abortSignal: mocks.save }) }; } }) }; },
}) }) }));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

const notice: ServerNotice = { title: "自动截止通知", url: "https://jwc.scu.edu.cn/info/1/2.htm", published_at: "2026-10-01T00:00:00+08:00", published_precision: "date", fingerprint: "a".repeat(64), deadline_checked: true, deadline_at: "2026-10-15T10:00:00.000Z", deadline_text: "截止10月15日18时", deadline_confidence: 0.95 };
const row = { id: "id", fingerprint: notice.fingerprint, deadline_at: "2026-10-01T00:00:00Z", deadline_status: "pending", deadline_text: "旧识别", manual_overrides: [] as string[] };
function setup(rows = [row]) {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key");
  mocks.read.mockResolvedValue({ data: rows, error: null });
  mocks.save.mockResolvedValue({ error: null });
}
test("publishes a verified cutoff without a manual override and can refresh an automatic confirmation", async () => {
  setup();
  expect(await publishAutomaticDeadlines([notice])).toBe(1);
  expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ deadline_status: "confirmed", deadline_at: notice.deadline_at }));
  expect(mocks.update.mock.calls[0][0]).not.toHaveProperty("manual_overrides");
  expect(mocks.filter).toHaveBeenCalledWith("manual_overrides", "ov", "{deadlineAt,deadlineStatus}");
  setup([{ ...row, deadline_status: "confirmed" }]);
  expect(await publishAutomaticDeadlines([notice])).toBe(1);
});
test("removes a false candidate after reading the original and leaves failed fetches untouched", async () => {
  setup();
  const noCutoff = { ...notice, deadline_at: undefined, deadline_text: undefined, deadline_confidence: undefined };
  expect(await publishAutomaticDeadlines([noCutoff])).toBe(1);
  expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ deadline_status: null, deadline_at: null }));
  mocks.update.mockClear();
  expect(await publishAutomaticDeadlines([{ ...noCutoff, deadline_checked: false }])).toBe(0);
  expect(mocks.update).not.toHaveBeenCalled();
});
test("preserves explicit manual decisions", async () => {
  setup([{ ...row, manual_overrides: ["deadlineAt"] }, { ...row, deadline_status: "rejected" }]);
  expect(await publishAutomaticDeadlines([notice])).toBe(0);
  expect(mocks.update).not.toHaveBeenCalled();
});
test("reports write failures so the crawler can retry", async () => {
  setup();
  mocks.save.mockResolvedValue({ error: { message: "unavailable" } });
  await expect(publishAutomaticDeadlines([notice])).rejects.toThrow("automatic_deadline_publish_failed");
});
