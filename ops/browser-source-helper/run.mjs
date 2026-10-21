import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { setTimeout as pause } from "node:timers/promises";
import { build } from "esbuild";

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
process.chdir(project);
const systemVariables = new Set(["PATH", "SYSTEMROOT", "WINDIR", "TEMP", "TMP", "USERPROFILE", "LOCALAPPDATA", "APPDATA", "HOMEDRIVE", "HOMEPATH", "COMSPEC", "PROGRAMFILES", "PROGRAMFILES(X86)", "SYSTEMDRIVE", "USERNAME", "USERDOMAIN", "NUMBER_OF_PROCESSORS", "PROCESSOR_ARCHITECTURE"]);
const browserEnv = Object.fromEntries(Object.entries(process.env).filter(([name, value]) => value !== undefined && systemVariables.has(name.toUpperCase())));
const runtime = path.join(project, "build", "browser-source-helper");
await fs.mkdir(runtime, { recursive: true });
const logFile = path.join(runtime, "last-run.log");
async function log(value) {
  const line = `${new Date().toISOString()} ${typeof value === "string" ? value : JSON.stringify(value)}`;
  console.log(line);
  await fs.appendFile(logFile, `${line}\n`);
}
const require = createRequire(path.join(runtime, "package.json"));
let chromium;
try { ({ chromium } = require("playwright-core")); }
catch {
  console.log("首次启动：安装浏览器连接组件，不修改你的默认浏览器或登录信息。");
  const code = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(path.dirname(process.execPath), "node_modules/npm/bin/npm-cli.js"),
      "install", "--prefix", runtime, "--no-audit", "--no-fund", "playwright-core"], { stdio: "inherit", env: browserEnv });
    child.on("error", reject);
    child.on("close", resolve);
  });
  if (code !== 0) throw new Error("浏览器连接组件安装失败。");
  ({ chromium } = require("playwright-core"));
}
await build({
  absWorkingDir: project, entryPoints: ["ops/browser-source-helper/bridge.mjs"],
  outfile: path.join(runtime, "bridge.cjs"), bundle: true, platform: "node", target: "node22", format: "cjs",
  external: ["tesseract.js", "@tesseract.js-data/chi_sim"],
  define: { "import.meta.url": "__SCU24H_IMPORT_META_URL__" },
  banner: { js: "const __SCU24H_IMPORT_META_URL__ = require('node:url').pathToFileURL(__filename).href;" },
});
const { parseServerSource, serverSourceConfig, publishSnapshot } = require("./bridge.cjs");
process.loadEnvFile(".env.local");
if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("缺少本机 .env.local 数据库配置。");
const supportedIds = ["gs", "tuanwei", "career"];
const sourceArgument = process.argv.find((argument) => argument.startsWith("--sources="));
const ids = sourceArgument ? [...new Set(sourceArgument.slice("--sources=".length).split(","))] : supportedIds;
if (!ids.length || ids.some((id) => !supportedIds.includes(id))) throw new Error("只支持 gs、tuanwei、career 来源。");
const context = await chromium.launchPersistentContext(path.join(runtime, "browser-profile"), {
  channel: "msedge", headless: false, env: browserEnv, viewport: { width: 1200, height: 800 },
});
const pages = new Map();
const labels = { gs: "研究生院", tuanwei: "校团委", career: "就业指导中心" };
let browserClosed = false;
context.on("close", () => { browserClosed = true; });
const prompt = createInterface({ input: process.stdin, output: process.stdout });
try {
  for (const id of ids) {
    const page = await context.newPage();
    pages.set(id, page);
    await page.goto(serverSourceConfig[id].url, { waitUntil: "domcontentloaded", timeout: 30000 }).catch(() => {});
    const html = await page.content();
    await fs.writeFile(path.join(runtime, `${id}-list.html`), html);
    try {
      if (new URL(page.url()).origin !== new URL(serverSourceConfig[id].url).origin) throw new Error("blocked_redirect");
      const notices = parseServerSource(id, html);
      await log({ source: id, phase: "read_only_preflight", status: "ready", count: notices.length, title: await page.title() });
    } catch {
      await log({ source: id, phase: "read_only_preflight", status: "not_ready", title: await page.title() });
    }
  }
  console.log(`本次只采集：${ids.map((id) => labels[id]).join("、")}。请确认所选页面正常显示公开通知。需要的验证由你手动完成；不要输入校园账号或个人密码。`);
  await prompt.question("确认可以公开浏览后，回到此窗口按回车开始采集：");
  prompt.close();
  let first = true;
  do {
    for (const id of ids) {
      let detailPage;
      try {
        if (browserClosed) break;
        const page = pages.get(id);
        if (!first) await page.reload({ waitUntil: "domcontentloaded", timeout: 30000 });
        if (new URL(page.url()).origin !== new URL(serverSourceConfig[id].url).origin) throw new Error("blocked_redirect");
        const capturedAt = new Date().toISOString();
        const listHtml = await page.content();
        const notices = parseServerSource(id, listHtml).slice(0, 10);
        const details = [];
        detailPage = await context.newPage();
        for (const notice of notices) {
          await pause(1000);
          try {
            await detailPage.goto(notice.url, { waitUntil: "domcontentloaded", timeout: 20000 });
            if (detailPage.url() !== notice.url) continue;
            details.push({ url: notice.url, html: await detailPage.content() });
          } catch { /* An unreadable detail cannot be published. */ }
        }
        const results = await publishSnapshot({ capturedAt, sources: [{ id, listHtml, details }] });
        for (const result of results) await log({ ...result, name: labels[id] });
      } catch (error) {
        const code = error instanceof Error && /^[a-z_]+(?:\d+)?$/.test(error.message) ? error.message : "browser_collection_failed";
        await log({ source: id, name: labels[id], status: "failed", code });
      } finally { await detailPage?.close().catch(() => {}); }
    }
    first = false;
    if (!process.argv.includes("--watch") || browserClosed) break;
    console.log("本轮结束，30 分钟后再次采集。请保持电脑、浏览器和此窗口开启；关闭窗口即可停止。");
    for (let seconds = 0; seconds < 1800 && !browserClosed; seconds += 1) await pause(1000);
  } while (!browserClosed);
} finally {
  prompt.close();
  await context.close();
}
