import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { setTimeout as pause } from "node:timers/promises";

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const runtime = path.join(project, "build", "browser-source-helper");
const require = createRequire(path.join(runtime, "package.json"));
const { chromium } = require("playwright-core");
const { parseServerSource } = require("./bridge.cjs");
const allowed = new Set(["PATH", "SYSTEMROOT", "WINDIR", "TEMP", "TMP", "USERPROFILE", "LOCALAPPDATA", "APPDATA", "HOMEDRIVE", "HOMEPATH", "COMSPEC", "PROGRAMFILES", "PROGRAMFILES(X86)", "SYSTEMDRIVE", "USERNAME", "USERDOMAIN", "NUMBER_OF_PROCESSORS", "PROCESSOR_ARCHITECTURE"]);
const env = Object.fromEntries(Object.entries(process.env).filter(([name, value]) => value !== undefined && allowed.has(name.toUpperCase())));
const context = await chromium.launchPersistentContext(path.join(runtime, "diagnostics-profile"), {
  channel: "msedge", headless: false, env, viewport: { width: 1200, height: 800 },
});
const report = [];
function publicPath(value) {
  try { const url = new URL(value); return `${url.origin}${url.pathname}`; } catch { return "unknown"; }
}
try {
  for (const [id, url] of Object.entries({ gs: "https://gs.scu.edu.cn/", tuanwei: "https://tuanwei.scu.edu.cn/index/gg.htm" })) {
    const page = await context.newPage();
    const errors = [];
    const failedRequests = [];
    const responses = [];
    page.on("pageerror", (error) => errors.push(error.message.slice(0, 400)));
    page.on("requestfailed", (request) => failedRequests.push({ url: publicPath(request.url()), error: request.failure()?.errorText }));
    page.on("response", (response) => {
      if (["document", "script"].includes(response.request().resourceType())) responses.push({ url: publicPath(response.url()), status: response.status() });
    });
    let navigationError;
    try { await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20000 }); }
    catch (error) { navigationError = error.message.split("\n")[0]; }
    await pause(8000);
    const html = await page.content();
    await fs.writeFile(path.join(runtime, `${id}-diagnostic.html`), html);
    let noticeCount = 0;
    let parseError;
    try { noticeCount = parseServerSource(id, html).length; } catch (error) { parseError = error.message; }
    const item = { id, title: await page.title(), finalUrl: publicPath(page.url()), noticeCount, parseError, navigationError,
      visibleText: (await page.locator("body").innerText().catch(() => "")).slice(0, 300), errors, failedRequests, responses };
    report.push(item);
    console.log(JSON.stringify(item));
    await page.close();
  }
} finally {
  await fs.writeFile(path.join(runtime, "blank-page-diagnostics.json"), JSON.stringify({ capturedAt: new Date().toISOString(), readOnly: true, report }, null, 2));
  await context.close();
}
