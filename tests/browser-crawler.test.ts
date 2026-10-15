import { afterEach, expect, test, vi } from "vitest";
import type { Browser } from "playwright";
import { collectBrowserSource, crawlBrowserSources } from "@/lib/browser-crawler";
import { enabledSourceIds } from "@/lib/server-crawler";
import { isBrowserSource } from "@/lib/browser-source-import";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), deadlines: vi.fn() }));
vi.mock("@/lib/server-crawler", async (original) => ({ ...await original<typeof import("@/lib/server-crawler")>(), callCrawlerRpc: mocks.rpc }));
vi.mock("@/lib/automatic-deadlines", () => ({ publishAutomaticDeadlines: mocks.deadlines }));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

type Options = { blocked?: boolean; missingDetail?: boolean; stuck?: boolean; invalidDate?: boolean };
function makeBrowser(options: Options[] = []) {
  const contexts: { close: ReturnType<typeof vi.fn>; page: { content: ReturnType<typeof vi.fn>; goto: ReturnType<typeof vi.fn> } }[] = [];
  const browser = {
    close: vi.fn().mockResolvedValue(undefined),
    newContext: vi.fn(async () => {
      const index = contexts.length;
      const id = index === 0 ? "gs" : "tuanwei";
      const settings = options[index] ?? {};
      let url = "";
      let loaded = false;
      const frame = {};
      const rows = [1, 2].map((n) => id === "gs" ? `<li><span class="fr gay">2026-10-10</span><a href="/info/1/${n}.htm">校园报名通知${n}</a></li>` : `<li class="hvr-underline-from-left"><time>2026年10月10日</time><a href="/info/1/${n}.htm">校园报名通知${n}</a></li>`).join("");
      const list = id === "gs" ? `<div class="notlic fr"><div class="hd"><ul>${rows}</ul></div></div>` : `<main class="innerbox"><ul>${rows}</ul></main>`;
      const page = {
        goto: vi.fn(async (next: string) => {
          url = next; loaded = false;
          if (settings.stuck) await new Promise(() => {});
          if (settings.missingDetail && url.endsWith("/2.htm")) throw new Error("missing");
          return { status: () => 200 };
        }),
        mainFrame: () => frame,
        url: () => url,
        locator: () => ({ first: () => ({ waitFor: async () => { if (settings.blocked) throw new Error("challenge"); loaded = true; } }) }),
        content: vi.fn(async () => !loaded ? "<script>verify()</script>" : !url.includes("/info/") ? list : `<meta name="PubDate" content="${settings.invalidDate ? "2026-02-30" : "2026-10-10"} 09:30"><div class="v_news_content">面向在校学生开展校园报名活动，请有意参加的同学在10月30日18时前完成报名并提交有关材料。</div>`),
      };
      const context = { close: vi.fn().mockResolvedValue(undefined), page, newPage: async () => page, route: vi.fn().mockResolvedValue(undefined) };
      contexts.push(context);
      return context;
    }),
  };
  return { browser: browser as unknown as Browser, close: browser.close, contexts };
}
function configure() {
  vi.stubEnv("BROWSER_CRAWLER_ENABLED", "true");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key");
  mocks.rpc.mockImplementation(async (_url, _key, name) => name === "acquire_crawl" ? "lease" : 2);
  mocks.deadlines.mockResolvedValue(0);
}

test("browser sources are excluded from the fifteen HTTP sources", () => {
  expect(enabledSourceIds.filter((id) => !isBrowserSource(id))).toHaveLength(15);
});
test("waits for the loaded DOM and keeps stable URL fingerprints across collections", async () => {
  const first = makeBrowser();
  const second = makeBrowser();
  const a = await collectBrowserSource(first.browser, "gs");
  const b = await collectBrowserSource(second.browser, "gs");
  expect(a.notices).toHaveLength(2);
  expect(a.notices.map((p) => p.fingerprint)).toEqual(b.notices.map((p) => p.fingerprint));
  expect(a.notices[0]).toMatchObject({ deadline_checked: true, deadline_at: "2026-10-30T10:00:00.000Z" });
  expect(first.contexts[0].close).toHaveBeenCalled();
});
test("missing details are skipped without creating title-only records", async () => {
  const fixture = makeBrowser([{ missingDetail: true }]);
  const result = await collectBrowserSource(fixture.browser, "gs");
  expect(result.notices).toHaveLength(1);
  expect(result.skipped).toBe(1);
});
test("verification pages and invalid dates cannot become successful collections", async () => {
  await expect(collectBrowserSource(makeBrowser([{ blocked: true }]).browser, "gs")).rejects.toThrow("browser_page_unavailable_200");
  await expect(collectBrowserSource(makeBrowser([{ invalidDate: true }]).browser, "gs")).rejects.toThrow("browser_source_no_valid_notices_gs");
});
test("source timeouts close the context rather than hanging past the lease", async () => {
  const fixture = makeBrowser([{ stuck: true }]);
  await expect(collectBrowserSource(fixture.browser, "gs", { timeoutMs: 5 })).rejects.toThrow("browser_source_timeout");
  expect(fixture.contexts[0].close).toHaveBeenCalled();
});
test("a failed source is recorded once and does not prevent the next source", async () => {
  configure();
  const fixture = makeBrowser([{ blocked: true }, {}]);
  const results = await crawlBrowserSources({ launch: async () => fixture.browser });
  expect(results.map((r) => r.status)).toEqual(["failed", "success"]);
  const finishes = mocks.rpc.mock.calls.filter((call) => call[2] === "finish_crawl_v2");
  expect(finishes).toHaveLength(2);
  expect(finishes[0][3]).toMatchObject({ p_source_id: "gs", p_error: "browser_page_unavailable_200", p_posts: [] });
  expect(finishes[1][3].p_posts).toHaveLength(2);
  expect(mocks.deadlines).toHaveBeenCalledOnce();
  expect(fixture.close).toHaveBeenCalledOnce();
});
test("the read-only preflight never acquires a lease or writes notices", async () => {
  const fixture = makeBrowser();
  expect((await crawlBrowserSources({ dryRun: true, launch: async () => fixture.browser })).map((r) => r.status)).toEqual(["success", "success"]);
  expect(mocks.rpc).not.toHaveBeenCalled();
  expect(mocks.deadlines).not.toHaveBeenCalled();
});
test("the production gate keeps the browser closed until preflight acceptance", async () => {
  vi.stubEnv("BROWSER_CRAWLER_ENABLED", "false");
  const launch = vi.fn();
  expect((await crawlBrowserSources({ launch })).every((r) => r.status === "skipped")).toBe(true);
  expect(launch).not.toHaveBeenCalled();
});
test("database failures finalize the lease as failed; later deadline failures never finalize twice", async () => {
  configure();
  mocks.rpc.mockImplementation(async (_url, _key, name, args) => {
    if (name === "acquire_crawl") return "lease";
    if (args.p_publish) throw new Error("database_503");
    return 0;
  });
  await crawlBrowserSources({ launch: async () => makeBrowser().browser });
  expect(mocks.rpc.mock.calls.filter((c) => c[2] === "finish_crawl_v2" && c[3].p_error)).toHaveLength(2);
  configure();
  mocks.rpc.mockClear();
  mocks.deadlines.mockRejectedValue(new Error("automatic_deadline_publish_failed"));
  await crawlBrowserSources({ launch: async () => makeBrowser().browser });
  expect(mocks.rpc.mock.calls.filter((c) => c[2] === "finish_crawl_v2")).toHaveLength(2);
});
