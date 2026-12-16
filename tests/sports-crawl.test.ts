import { afterEach, expect, test, vi } from "vitest";
import { crawlServerSource, serverSourceConfig, type ServerSourceId } from "@/lib/server-crawler";
import { publishAutomaticDeadlines } from "@/lib/automatic-deadlines";
import { publishAutomaticEvents, rebuildStoredEventEvidence } from "@/lib/automatic-events";

vi.mock("@/lib/automatic-deadlines", () => ({ publishAutomaticDeadlines: vi.fn() }));
vi.mock("@/lib/automatic-events", () => ({ publishAutomaticEvents: vi.fn(), rebuildStoredEventEvidence: vi.fn() }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

test("direct crawl and legacy poster refresh stop before any lease, source request or publication", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://database.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-only");
  const request = vi.fn().mockRejectedValue(new Error("unexpected request"));
  vi.stubGlobal("fetch", request);
  await expect(crawlServerSource("campus-events" as ServerSourceId)).rejects.toThrow("source_disabled");
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const argv = process.argv;
  try {
    process.argv = ["node", "reconcile-events", "--refresh-source"];
    await import("../scripts/reconcile-events");
    expect(JSON.parse(log.mock.calls[0][0])).toMatchObject({ status: "skipped", reason: "source_disabled" });
  } finally {
    process.argv = argv;
  }
  expect(request).not.toHaveBeenCalled();
  expect(publishAutomaticDeadlines).not.toHaveBeenCalled();
  expect(publishAutomaticEvents).not.toHaveBeenCalled();
  expect(rebuildStoredEventEvidence).not.toHaveBeenCalled();
});

test("an active source can still collect a sports announcement with a poster", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://database.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-only");
  const title = "【活动预告】体育学院联合迎新体育文化周";
  const html = (text: string) => new Response(text, { headers: { "content-type": "text/html" } });
  const request = vi.fn(async (url: string) => {
    if (url === "https://database.test/rest/v1/rpc/acquire_crawl") return Response.json("test-lease");
    if (url === serverSourceConfig.tuanwei.url) {
      return html(`<main class="innerbox"><ul><li class="hvr-underline-from-left"><time>2026年12月13日</time><a href="../info/1004/28674.htm" title="${title}">${title}</a></li></ul></main>`);
    }
    if (url === "https://tuanwei.scu.edu.cn/info/1004/28674.htm") {
      return html('<meta name="PubDate" content="2026-12-13 10:00"><div id="vsb_content"><img src="/poster.jpg"></div>');
    }
    if (url === "https://database.test/rest/v1/rpc/finish_crawl_v2") return Response.json(true);
    throw new Error("unexpected request");
  });
  vi.stubGlobal("fetch", request);
  expect(await crawlServerSource("tuanwei")).toEqual({ status: "success", count: 1, eventCandidateCount: 0 });
  expect(request).toHaveBeenCalledTimes(4);
  expect(publishAutomaticDeadlines).toHaveBeenCalledWith([expect.objectContaining({ title, content_kind: "notice" })]);
});
