import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { setTimeout as pause } from "node:timers/promises";
import { build } from "esbuild";

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
process.chdir(project);
const args = process.argv.slice(2);
if (args.length > 1 || args.some((argument) => !["--watch", "--once"].includes(argument))) throw new Error("只支持 --once 或 --watch。");
const runtime = path.join(project, "build", "browser-source-helper");
await fs.mkdir(runtime, { recursive: true });
const pidFile = path.join(runtime, "career-local.pid");
async function lock() {
  for (let attempt = 0; attempt < 2; attempt++) {
    let handle;
    try { handle = await fs.open(pidFile, "wx"); }
    catch (error) {
      if (error.code !== "EEXIST") throw error;
      const pid = Number((await fs.readFile(pidFile, "utf8")).trim());
      if (!Number.isSafeInteger(pid) || pid <= 0) throw new Error("career_local_invalid_pid_file");
      try { process.kill(pid, 0); throw new Error("career_local_already_running"); }
      catch (error) { if (error.code !== "ESRCH") throw error; }
      await fs.unlink(pidFile);
      continue;
    }
    try { await handle.writeFile(String(process.pid)); }
    finally { await handle.close(); }
    return;
  }
  throw new Error("career_local_lock_failed");
}
await lock();
const shutdown = new AbortController();
process.on("SIGINT", () => shutdown.abort());
process.on("SIGTERM", () => shutdown.abort());
async function log(value) {
  const line = JSON.stringify({ at: new Date().toISOString(), source: "career", ...value });
  console.log(line);
  await fs.appendFile(path.join(runtime, "career-local.log"), `${line}\n`);
}
try {
  await build({
    absWorkingDir: project, entryPoints: ["ops/browser-source-helper/bridge.mjs"],
    outfile: path.join(runtime, "career-local-bridge.cjs"), bundle: true, platform: "node", target: "node22", format: "cjs",
    external: ["tesseract.js", "@tesseract.js-data/chi_sim"],
    define: { "import.meta.url": "__SCU24H_IMPORT_META_URL__" },
    banner: { js: "const __SCU24H_IMPORT_META_URL__ = require('node:url').pathToFileURL(__filename).href;" },
  });
  const require = createRequire(path.join(runtime, "package.json"));
  const { crawlServerSource } = require("./career-local-bridge.cjs");
  process.loadEnvFile(".env.local");
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("server_configuration_missing");
  await log({ phase: "started", intervalMinutes: args.includes("--watch") ? 30 : null, pid: process.pid });
  do {
    try { await log(await crawlServerSource("career")); }
    catch (error) {
      const code = error instanceof Error && /^[a-z_]+(?:\d+)?$/.test(error.message) ? error.message : "career_local_collection_failed";
      await log({ status: "failed", code });
      if (!args.includes("--watch")) process.exitCode = 1;
    }
    if (!args.includes("--watch") || shutdown.signal.aborted) break;
    await pause(30 * 60_000, undefined, { signal: shutdown.signal }).catch((error) => { if (error.name !== "AbortError") throw error; });
  } while (!shutdown.signal.aborted);
} finally {
  if ((await fs.readFile(pidFile, "utf8")).trim() === String(process.pid)) await fs.unlink(pidFile);
}
