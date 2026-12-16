import { createHmac } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { POST } from "@/app/api/internal/crawl/route";
import { activeSourceIds, sourceRegistrationRows, stoppedSourceIds } from "@/data/sources";
import { sites } from "@/data/sites";
import { studentSourceLinks } from "@/lib/source-priority";
import * as crawler from "@/lib/server-crawler";
import * as deadlines from "@/lib/reconcile-deadlines";
import * as events from "@/lib/automatic-events";
import { publishSnapshot } from "../ops/browser-source-helper/bridge.mjs";

const sorted = (values: readonly string[]) => [...values].sort();
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function offlineDatabase() {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://database.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "offline-test");
  vi.spyOn(console, "log").mockImplementation(() => {});
}

test("source registration updates active and stopped rows consistently", () => {
  expect(activeSourceIds).toEqual(["jwc", "gs", "xgb", "ygb", "career", "tuanwei", "kyy", "library-feed", "health", "competition"]);
  expect(sourceRegistrationRows).toHaveLength(17);
  expect(sorted(sourceRegistrationRows.filter((source) => source.enabled).map((source) => source.id))).toEqual(sorted(activeSourceIds));
  expect(sorted(sourceRegistrationRows.filter((source) => !source.enabled).map((source) => source.id))).toEqual(sorted(stoppedSourceIds));
  expect(sourceRegistrationRows.find((source) => source.id === "finance")).toMatchObject({
    name: "四川大学财务处学生服务",
    list_url: "https://scufd.scu.edu.cn/xwgg.htm",
    enabled: false,
  });
});

test.each(stoppedSourceIds)("internal single-source endpoint rejects stopped source %s without external requests", async (sourceId) => {
  offlineDatabase();
  vi.stubEnv("CLOUD_CRAWLER_ENABLED", "true");
  const request = vi.fn().mockRejectedValue(new Error("unexpected request"));
  vi.stubGlobal("fetch", request);
  const minute = String(Math.floor(Date.now() / 60_000));
  const signature = createHmac("sha256", "offline-test").update(`${sourceId}:${minute}`).digest("hex");
  const response = await POST(new Request("https://local.test/api/internal/crawl", {
    method: "POST",
    headers: { "content-type": "application/json", "x-scu24h-minute": minute, "x-scu24h-signature": signature },
    body: JSON.stringify({ sourceId }),
  }));
  expect(response.status).toBe(404);
  await expect(publishSnapshot({
    capturedAt: new Date().toISOString(),
    sources: [{ id: sourceId, listHtml: "", details: [] }],
  })).rejects.toThrow("browser_snapshot_invalid_source");
  expect(request).not.toHaveBeenCalled();
});

test("the scheduled worker and source probe select the same ten adapters", async () => {
  offlineDatabase();
  vi.stubEnv("SCU24H_BROWSER_SOURCE_IDS", "");
  const request = vi.fn().mockRejectedValue(new Error("unexpected request"));
  vi.stubGlobal("fetch", request);
  const crawl = vi.spyOn(crawler, "crawlServerSource").mockResolvedValue({ status: "skipped", count: 0 });
  vi.spyOn(deadlines, "reconcilePendingDeadlines").mockResolvedValue({ checked: 0, updated: 0, omitted: 0, unavailable: 0, confirmed: 0 });
  const publish = vi.spyOn(events, "publishAutomaticEvents").mockResolvedValue({ checked: 0, published: 0, omitted: 0 });
  await import("../scripts/crawl-worker");
  await vi.waitFor(() => expect(publish).toHaveBeenCalledOnce());
  expect(crawl.mock.calls.map(([id]) => id)).toEqual(activeSourceIds);
  const fetchSource = vi.spyOn(crawler, "fetchServerSource").mockResolvedValue("sample");
  vi.spyOn(crawler, "parseServerSource").mockReturnValue([]);
  await import("../scripts/probe-sources");
  expect(fetchSource.mock.calls.map(([id]) => id)).toEqual(activeSourceIds);
  expect(request).not.toHaveBeenCalled();
});

test("link checks skip stopped origins and their service shortcuts while retaining navigation", async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  const request = vi.fn<(url: string) => Promise<Response>>().mockResolvedValue(new Response(null, { status: 200 }));
  vi.stubGlobal("fetch", request);
  await import("../scripts/check-links");
  const origins = request.mock.calls.map(([url]) => new URL(url).origin);
  expect(origins).toContain("https://jwc.scu.edu.cn");
  for (const id of stoppedSourceIds) {
    const list = sourceRegistrationRows.find(row => row.id === id)!.list_url;
    const link = studentSourceLinks.find(row => row.id === id)!.url;
    expect(sites.some(site => new URL(site.url).origin === new URL(link).origin)).toBe(true);
    for (const url of [link, list]) expect(origins).not.toContain(new URL(url).origin);
  }
});

test("registration and taxonomy scripts send the same scoped upsert and restrict reclassification", async () => {
  offlineDatabase();
  const writes: unknown[] = [];
  const queries: URL[] = [];
  const unexpected: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    const target = new URL(url);
    if (target.origin !== "https://database.test") throw new Error("unexpected origin");
    if (target.pathname === "/rest/v1/sources" && init.method === "POST" && target.searchParams.get("on_conflict") === "id") {
      writes.push(JSON.parse(String(init.body)));
      return new Response(null, { status: 201 });
    }
    if (target.pathname === "/rest/v1/posts" && init.method === "GET") {
      queries.push(target);
      return Response.json([{ id: "old", source_id: "campus-events", title: "体育竞赛报名通知", topics: [] }]);
    }
    unexpected.push(target.pathname);
    throw new Error("unexpected operation");
  }));
  await import("../ops/aliyun/register-sources");
  await import("../scripts/sync-source-taxonomy");
  await vi.waitFor(() => expect(queries).toHaveLength(1));
  expect(writes).toEqual([sourceRegistrationRows, sourceRegistrationRows]);
  expect(unexpected).toEqual([]);
  expect(queries[0].searchParams.get("source_id")).toBe(`in.(${activeSourceIds.join(",")})`);
});

test("publication reconciliation rejects stopped records even if the database returns them", async () => {
  offlineDatabase();
  const read = vi.spyOn(crawler, "fetchOfficialPublication").mockResolvedValue(undefined);
  const request = vi.fn<(url: string) => Promise<Response>>().mockResolvedValue(Response.json(
    [...stoppedSourceIds, "competition", "jwc"].map(source_id => ({ source_id, url: "https://example.test/detail" })),
  ));
  vi.stubGlobal("fetch", request);
  await import("../scripts/reconcile-published-times");
  await vi.waitFor(() => expect(read).toHaveBeenCalledOnce());
  expect(read.mock.calls[0][0]).toBe("jwc");
  expect(request).toHaveBeenCalledOnce();
  expect(new URL(request.mock.calls[0][0]).searchParams.get("source_id")).toBe(
    `in.(${activeSourceIds.filter(id => id !== "competition").join(",")})`,
  );
});

test.each([
  ["wrong source list", "Incorrect active source list"],
  ["stale post", "Stopped sports source in public posts"],
])("the standalone release verifier rejects a %s", async (scenario, message) => {
  vi.resetModules();
  const argv = process.argv;
  process.argv = ["node", "verify-release.mjs", "https://release.test"];
  const request = vi.fn(async (url: URL) => {
    if (url.pathname === "/api/health") return Response.json({ service: "scu24h" });
    if (url.pathname === "/api/posts") return Response.json({
      source: "supabase", posts: [{ sourceId: "campus-events" }],
      sources: sourceRegistrationRows.filter(row => row.enabled).map(row =>
        scenario === "wrong source list" && row.id === "competition" ? { id: "campus-events" } : row),
    });
    throw new Error("unexpected request");
  });
  vi.stubGlobal("fetch", request);
  try {
    await expect(import("../ops/aliyun/verify-release.mjs")).rejects.toThrow(message);
    expect(request).toHaveBeenCalledTimes(2);
  } finally {
    process.argv = argv;
  }
});
