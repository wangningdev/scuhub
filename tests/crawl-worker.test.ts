import { afterEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({ phases: [] as string[], http: vi.fn(), browser: vi.fn(), deadlines: vi.fn(), events: vi.fn() }));
vi.mock("../src/lib/server-crawler", () => ({ enabledSourceIds: ["jwc", "campus-events", "gs", "tuanwei"], crawlServerSource: mocks.http }));
vi.mock("../src/lib/browser-source-import", () => ({ isBrowserSource: (id: string) => id === "gs" || id === "tuanwei" }));
vi.mock("../src/lib/browser-crawler", () => ({ crawlBrowserSources: mocks.browser }));
vi.mock("../src/lib/reconcile-deadlines", () => ({ reconcilePendingDeadlines: mocks.deadlines }));
vi.mock("../src/lib/automatic-events", () => ({ publishAutomaticEvents: mocks.events }));
afterEach(() => { process.exitCode = 0; vi.restoreAllMocks(); });

test("HTTP and OCR failures do not skip the browser phase, which starts after automatic decisions settle", async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  mocks.http.mockImplementation(async (id: string) => { mocks.phases.push(id); throw new Error("source_unavailable"); });
  mocks.deadlines.mockImplementation(async () => { await Promise.resolve(); mocks.phases.push("deadlines"); throw new Error("database_503"); });
  mocks.events.mockImplementation(async () => { await Promise.resolve(); mocks.phases.push("events"); return {}; });
  mocks.browser.mockImplementation(async () => { mocks.phases.push("browser"); return [{ source: "gs", status: "success", count: 2 }]; });
  await import("../scripts/crawl-worker");
  await vi.waitFor(() => expect(process.exitCode).toBe(1));
  expect(mocks.http.mock.calls.map(([id]) => id)).toEqual(["jwc", "campus-events"]);
  expect(mocks.phases).toEqual(["jwc", "campus-events", "deadlines", "events", "browser"]);
});
