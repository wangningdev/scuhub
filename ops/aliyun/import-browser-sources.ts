import { readFile, stat } from "node:fs/promises";
import { prepareBrowserSourceImport } from "../../src/lib/browser-source-import";
import { callCrawlerRpc } from "../../src/lib/server-crawler";
import { publishAutomaticDeadlines } from "../../src/lib/automatic-deadlines";

async function main() {
  const snapshotPath = process.argv[2];
  if (!snapshotPath || process.argv.length !== 3) throw new Error("browser_snapshot_path_required");
  const file = await stat(snapshotPath);
  if (!file.isFile() || file.size > 10 * 1024 * 1024) throw new Error("browser_snapshot_invalid_file");
  const snapshot: unknown = JSON.parse(await readFile(snapshotPath, "utf8"));
  const prepared = prepareBrowserSourceImport(snapshot);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("server_configuration_missing");
  for (const source of prepared.sources) {
    const token = await callCrawlerRpc(url, key, "acquire_crawl", { p_source_id: source.id });
    if (!token) throw new Error(`browser_source_busy_${source.id}`);
    try {
      await callCrawlerRpc(url, key, "finish_crawl_v2", { p_source_id: source.id, p_token: token, p_posts: source.notices, p_publish: true });
    } catch {
      await callCrawlerRpc(url, key, "finish_crawl_v2", { p_source_id: source.id, p_token: token, p_posts: [], p_error: "browser_import_failed" }).catch(() => {});
      throw new Error(`browser_source_import_failed_${source.id}`);
    }
    await publishAutomaticDeadlines(source.notices);
    console.log(JSON.stringify({ method: "public_browser_snapshot", sourceId: source.id, count: source.notices.length, skipped: source.skipped, capturedAt: prepared.capturedAt, status: "success" }));
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error && /^(?:browser_[a-z_]+|server_configuration_missing|database_\d+)$/.test(error.message) ? error.message : "browser_snapshot_import_failed");
  process.exitCode = 1;
});
