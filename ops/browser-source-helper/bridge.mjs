import { prepareBrowserSourceImport } from "../../src/lib/browser-source-import";
import { parseServerSource, serverSourceConfig, callCrawlerRpc, crawlServerSource } from "../../src/lib/server-crawler";
import { publishAutomaticDeadlines } from "../../src/lib/automatic-deadlines";

export { prepareBrowserSourceImport, parseServerSource, serverSourceConfig, crawlServerSource };

export async function publishSnapshot(snapshot) {
  const prepared = prepareBrowserSourceImport(snapshot);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("server_configuration_missing");
  const results = [];
  for (const source of prepared.sources) {
    const token = await callCrawlerRpc(url, key, "acquire_crawl", { p_source_id: source.id });
    if (!token) { results.push({ source: source.id, status: "busy" }); continue; }
    try {
      await callCrawlerRpc(url, key, "finish_crawl_v2", {
        p_source_id: source.id, p_token: token, p_posts: source.notices, p_publish: true,
      });
    } catch {
      await callCrawlerRpc(url, key, "finish_crawl_v2", {
        p_source_id: source.id, p_token: token, p_posts: [], p_error: "browser_import_failed",
      }).catch(() => {});
      throw new Error(`browser_source_import_failed_${source.id}`);
    }
    await publishAutomaticDeadlines(source.notices);
    results.push({ source: source.id, status: "success", count: source.notices.length, skipped: source.skipped });
  }
  return results;
}
