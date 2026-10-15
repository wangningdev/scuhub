import fs from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const sourceRoot = await fs.realpath(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."));
const allowedParent = path.join(sourceRoot, "build", "aliyun-deploy");

async function main() {
  const [argument, ...extra] = process.argv.slice(2);
  if (!argument || extra.length || !path.isAbsolute(argument)) {
    throw new Error("Usage: node ops/aliyun/package-portable.mjs <absolute-new-portable-release-directory>");
  }
  const output = path.resolve(argument);
  if (path.dirname(output) !== allowedParent || !/^portable-release(?:-[A-Za-z0-9_-]+)?$/.test(path.basename(output))) {
    throw new Error("Output must be a new portable-release directory inside build/aliyun-deploy.");
  }
  if (await fs.realpath(allowedParent) !== allowedParent) throw new Error("Output parent must not redirect outside the workspace.");
  try {
    await fs.lstat(output);
    throw new Error("Output directory already exists; choose a new path.");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  const standalone = path.join(sourceRoot, ".next", "standalone");
  await Promise.all([
    fs.access(path.join(standalone, "server.js")),
    fs.access(path.join(standalone, ".next", "server")),
    fs.access(path.join(sourceRoot, ".next", "static")),
    fs.access(path.join(sourceRoot, "package.json")),
    fs.access(path.join(sourceRoot, "package-lock.json")),
  ]);
  await fs.mkdir(output);

  async function copyTree(source, target) {
    try {
      await fs.mkdir(target);
    } catch (error) {
      if (error.code !== "EEXIST" || !(await fs.lstat(target)).isDirectory()) throw error;
    }
    for (const entry of await fs.readdir(source, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name.startsWith(".env")) continue;
      const input = path.join(source, entry.name);
      const destination = path.join(target, entry.name);
      if (entry.isSymbolicLink()) throw new Error("Unexpected symbolic link in build assets.");
      if (entry.isDirectory()) await copyTree(input, destination);
      else if (entry.isFile()) await fs.copyFile(input, destination, constants.COPYFILE_EXCL);
      else throw new Error("Unexpected special file in build assets.");
    }
  }

  // Keep compiled application output, while reinstalling native packages on Linux.
  await copyTree(standalone, output);
  await fs.copyFile(path.join(sourceRoot, "package.json"), path.join(output, "package.json"));
  await fs.copyFile(path.join(sourceRoot, "package-lock.json"), path.join(output, "package-lock.json"));
  await copyTree(path.join(sourceRoot, ".next", "static"), path.join(output, ".next", "static"));
  try {
    await fs.access(path.join(sourceRoot, "public"));
    await copyTree(path.join(sourceRoot, "public"), path.join(output, "public"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  const bundleOptions = {
    absWorkingDir: sourceRoot,
    bundle: true,
    platform: "node",
    target: "node22",
    format: "cjs",
    logLevel: "warning",
  };
  const crawlerBundleOptions = {
    ...bundleOptions,
    external: ["tesseract.js", "@tesseract.js-data/chi_sim", "playwright"],
    define: { "import.meta.url": "__SCU24H_IMPORT_META_URL__" },
    banner: { js: "const __SCU24H_IMPORT_META_URL__ = require('node:url').pathToFileURL(__filename).href;" },
  };
  await build({
    ...crawlerBundleOptions,
    entryPoints: ["scripts/crawl-worker.ts"],
    outfile: path.join(output, "crawler.cjs"),
  });
  await build({
    ...crawlerBundleOptions,
    entryPoints: ["scripts/probe-browser-sources.ts"],
    outfile: path.join(output, "probe-browser-sources.cjs"),
  });
  await build({
    ...crawlerBundleOptions,
    entryPoints: ["scripts/reconcile-deadlines.ts"],
    outfile: path.join(output, "reconcile-deadlines.cjs"),
  });
  await build({
    ...crawlerBundleOptions,
    entryPoints: ["scripts/reconcile-events.ts"],
    outfile: path.join(output, "reconcile-events.cjs"),
  });
  await build({
    ...crawlerBundleOptions,
    entryPoints: ["ops/aliyun/import-browser-sources.ts"],
    outfile: path.join(output, "import-browser-sources.cjs"),
  });
  await build({
    ...bundleOptions,
    entryPoints: ["ops/aliyun/register-sources.ts"],
    outfile: path.join(output, "register-sources.cjs"),
  });

  async function verifyTree(directory) {
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name.startsWith(".env")) throw new Error("Unexpected dependency or environment file in package.");
      if (entry.isSymbolicLink()) throw new Error("Unexpected symbolic link in portable package.");
      if (entry.isDirectory()) await verifyTree(path.join(directory, entry.name));
    }
  }
  await verifyTree(output);
  console.log(`Portable package ready: ${output}`);
  console.log("On Linux: npm ci --omit=dev --no-audit --no-fund, then start server.js with the service environment.");
  console.log("Verify /api/health, /api/posts, page/static assets, and local chi_sim OCR worker initialization before enabling the crawler timer.");
}

await main();
