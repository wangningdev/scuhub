import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { build } from "esbuild";

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
process.chdir(project);
const args = process.argv.slice(2);
const checkOnly = args[0] === "--check";
const input = checkOnly ? args[1] : args[0];
if (!input || args.length !== (checkOnly ? 2 : 1)) throw new Error("用法：node ops/browser-source-helper/import-snapshot.mjs [--check] <公开通知JSON路径>");
const file = await fs.stat(input);
if (!file.isFile() || file.size > 10 * 1024 * 1024) throw new Error("快照文件必须小于10MB。");
const snapshot = JSON.parse(await fs.readFile(input, "utf8"));
const runtime = path.join(project, "build", "browser-source-helper");
await fs.mkdir(runtime, { recursive: true });
await build({
  absWorkingDir: project, entryPoints: ["ops/browser-source-helper/bridge.mjs"],
  outfile: path.join(runtime, "import-bridge.cjs"), bundle: true, platform: "node", target: "node22", format: "cjs",
  external: ["tesseract.js", "@tesseract.js-data/chi_sim"],
  define: { "import.meta.url": "__SCU24H_IMPORT_META_URL__" },
  banner: { js: "const __SCU24H_IMPORT_META_URL__ = require('node:url').pathToFileURL(__filename).href;" },
});
const require = createRequire(path.join(runtime, "package.json"));
const { prepareBrowserSourceImport, publishSnapshot } = require("./import-bridge.cjs");
const prepared = prepareBrowserSourceImport(snapshot);
if (checkOnly) {
  for (const source of prepared.sources) console.log(JSON.stringify({ source: source.id, status: "validated_only", count: source.notices.length, skipped: source.skipped }));
} else {
  process.loadEnvFile(".env.local");
  for (const result of await publishSnapshot(snapshot)) console.log(JSON.stringify(result));
}
