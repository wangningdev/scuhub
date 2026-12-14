import { afterEach, expect, test, vi } from "vitest";
import { crawlServerSource, serverSourceConfig, type ServerNotice } from "@/lib/server-crawler";

const recognize = vi.hoisted(() => vi.fn(async () => ({
  data: { text: "人工智能与学术规范讲座\n时间：12月20日19:00-20:30\n地点：望江校区文理图书馆\n主办：四川大学图书馆" },
})));
vi.mock("tesseract.js", () => ({ OEM: { LSTM_ONLY: 1 }, createWorker: async () => ({ recognize, terminate: vi.fn() }) }));
vi.mock("@/lib/automatic-deadlines", () => ({ publishAutomaticDeadlines: vi.fn() }));
vi.mock("@/lib/automatic-events", () => ({ publishAutomaticEvents: vi.fn() }));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.clearAllMocks(); });

test("sports crawl retains ordinary announcements and only OCRs the newest preview after them", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://database.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-only");
  const titles = ["体育场馆开放安排（冬季）", "体测补测通知", "运动队报名通知", "学术讲座及校园活动文化预告（12月14日-12月20日）", "校园活动预告（12月7日-12月13日）"];
  const list = titles.map((title, index) => {
    const href = `../info/1061/${7000 + index}.htm`;
    return `<dl><dt><span>${14 - index}</span>2026-12</dt><dd><h2><a href="${href}" title="${title}">${title}</a></h2><p><a href="${href}">[详情]</a></p></dd></dl>`;
  }).join("");
  const html = (body: string) => new Response(body, { headers: { "content-type": "text/html" } });
  const images: string[] = [];
  let posts: ServerNotice[] = [];
  let candidates: {source_article_title: string}[] = [];
  const request = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === serverSourceConfig["campus-events"].url) return html(list);
    if (url.startsWith("https://pe.scu.edu.cn/info/1061/")) {
      const number = new URL(url).pathname.split("/").pop()!.split(".")[0];
      return html(`<meta name="PubDate" content="2026-12-14 10:00"><div id="vsb_content"><img src="/${number}.jpg"></div>`);
    }
    if (url.endsWith(".jpg")) {
      images.push(url);
      return new Response("sample", { headers: { "content-type": "image/jpeg" } });
    }
    if (url === "https://database.test/rest/v1/rpc/acquire_crawl") return Response.json("test-lease");
    if (url === "https://database.test/rest/v1/rpc/finish_crawl_v2") posts = JSON.parse(String(init?.body)).p_posts;
    else if (url === "https://database.test/rest/v1/rpc/ingest_event_candidates") candidates = JSON.parse(String(init?.body)).p_candidates;
    else throw new Error("unexpected request");
    return Response.json(true);
  });
  vi.stubGlobal("fetch", request);
  expect(await crawlServerSource("campus-events")).toMatchObject({ status: "success", count: 5, eventCandidateCount: 1 });
  expect(posts.map(item => item.title)).toEqual(titles);
  expect(posts.every(item => item.content_kind === "notice")).toBe(true);
  expect(posts[0].summary).toBeUndefined();
  expect(posts[3].summary).toContain("官网海报");
  expect(images).toEqual(["https://pe.scu.edu.cn/7003.jpg"]);
  expect(recognize).toHaveBeenCalledOnce();
  expect(candidates.map(item => item.source_article_title)).toEqual([titles[3]]);
});
