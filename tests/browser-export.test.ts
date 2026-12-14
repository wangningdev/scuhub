// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Blob as NodeBlob } from "node:buffer";
import { afterEach, expect, test, vi } from "vitest";
import { prepareBrowserSourceImport } from "@/lib/browser-source-import";

const source = readFileSync(resolve("ops/browser-source-helper/export-public-notices.js"), "utf8");
const body = "现面向全体本科生和研究生公布校园志愿服务活动安排，请认真阅读申请条件，并按官方通知参加活动。";
const detail = `<meta name="PubDate" content="2026-10-13 09:30"><div class="v_news_content">${body}<script>privateScript()</script><form><input value="private-form-value"></form></div>`;
const gsItem = (href = "info/1092/6459.htm") => `<li><span class="fr gay">2026-10-13</span><a href="${href}" title="关于开展研究生志愿服务活动的通知">志愿服务活动通知</a></li>`;
const gsList = (items = gsItem()) => `<div class="notlic fr"><div class="hd"><ul>${items}</ul></div></div>`;

afterEach(() => { document.body.innerHTML = ""; vi.restoreAllMocks(); });

async function runExport(html: string, url = "https://gs.scu.edu.cn/", detailHtml = detail) {
  document.body.innerHTML = html;
  let output: NodeBlob | undefined;
  const DownloadURL = Object.assign(function (value: string, base?: string) { return new URL(value, base); }, {
    createObjectURL(blob: NodeBlob) { output = blob; return "blob:public-notices"; },
    revokeObjectURL() {}
  });
  const alert = vi.fn();
  const fetch = vi.fn(async (url: string) => ({ ok: true, url, headers: new Headers({ "content-type": "text/html; charset=utf-8" }), text: async () => detailHtml }));
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  const timer = (callback: () => void, delay: number) => { if (delay < 60_000) callback(); return 1; };
  const execute = new Function("location", "document", "fetch", "Blob", "URL", "alert", "setTimeout", "DOMParser", "AbortSignal", `return (${source})();`);
  await execute(new URL(url), document, fetch, NodeBlob, DownloadURL, alert, timer, DOMParser, AbortSignal);
  return { snapshot: output ? JSON.parse(await output.text()) : undefined, fetch, click, alert };
}

test("graduate bookmark export produces a snapshot accepted by the real importer and removes scripts and forms", async () => {
  const result = await runExport(gsList());
  expect(result.click).toHaveBeenCalledOnce();
  expect(result.snapshot.sources[0].listUrl).toBe("https://gs.scu.edu.cn/");
  const prepared = prepareBrowserSourceImport(result.snapshot);
  expect(prepared.sources[0].notices[0]).toMatchObject({ url: "https://gs.scu.edu.cn/info/1092/6459.htm", published_at: "2026-10-13T01:30:00.000Z" });
  expect(result.snapshot.sources[0].details[0].html).not.toMatch(/privateScript|private-form-value/);
  expect(result.fetch).toHaveBeenCalledWith("https://gs.scu.edu.cn/info/1092/6459.htm", expect.objectContaining({ credentials: "same-origin", redirect: "error" }));
});

test("graduate export checks the exact home page and ignores other tabs before fetching details", async () => {
  const wrong = await runExport(gsList(), "https://gs.scu.edu.cn/pygz.htm");
  expect(wrong.fetch).not.toHaveBeenCalled();
  expect(wrong.snapshot).toBeUndefined();
  const result = await runExport(gsList().replace("</ul>", `</ul><ul>${gsItem("info/1092/6460.htm")}</ul>`));
  expect(result.fetch).toHaveBeenCalledOnce();
  expect(prepareBrowserSourceImport(result.snapshot).sources[0].notices).toHaveLength(1);
});

test("youth-league bookmark export preserves its list structure and relative detail links", async () => {
  const result = await runExport('<main class="innerbox"><ul><li class="hvr-underline-from-left"><time>2026年10月13日</time><a href="../info/1004/28674.htm" title="关于开展校园志愿服务活动的通知">志愿服务活动通知</a></li></ul></main>', "https://tuanwei.scu.edu.cn/index/gg.htm");
  expect(prepareBrowserSourceImport(result.snapshot).sources[0]).toMatchObject({ id: "tuanwei", skipped: 0 });
});

test("bookmark export fetches at most ten distinct canonical official detail URLs", async () => {
  const items = gsItem("https://evil.example/info/1092/1.htm") + gsItem("info/1092/1.htm?redirect=evil") + gsItem() + Array.from({ length: 13 }, (_, i) => gsItem(`info/1092/${6459 + i}.htm`)).join("");
  const result = await runExport(gsList(items));
  expect(result.fetch).toHaveBeenCalledTimes(10);
  expect(new Set(result.fetch.mock.calls.map(([url]) => url)).size).toBe(10);
  expect(result.snapshot.sources[0].details).toHaveLength(10);
});

test.each([
  ["https://gs.scu.edu.cn/", gsList(), "<html><script>verification()</script></html>"],
  ["https://gs.scu.edu.cn/", gsList(), `<article>${body}</article>`],
  ["https://gs.scu.edu.cn/", "", detail],
  ["https://evil.example/", gsList(), detail],
])("unreadable content or unsupported pages do not create downloadable snapshots: %s", async (url, html, detailHtml) => {
  const result = await runExport(html, url, detailHtml);
  expect(result.snapshot).toBeUndefined();
  expect(result.click).not.toHaveBeenCalled();
  expect(result.alert).toHaveBeenCalledOnce();
});
