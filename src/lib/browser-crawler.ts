import type { Browser } from "playwright";
import { publishAutomaticDeadlines } from "./automatic-deadlines";
import { browserSourceIds, prepareBrowserSourceImport, publishBrowserSource, type BrowserSourceId } from "./browser-source-import";
import { callCrawlerRpc, parseServerSource, serverSourceConfig } from "./server-crawler";

const sourceBudgetMs = 120_000;
const bodySelector = ".v_news_content,[id^='vsb_content'],article,.article-content";
type BrowserResult = { source: BrowserSourceId; status: "success" | "failed" | "skipped"; count: number; skipped?: number; code?: string };

/** Normal browser navigation only: no injected verification code, copied credentials, or CAPTCHA solving. */
export async function collectBrowserSource(browser: Browser, id: BrowserSourceId, options: { detailLimit?: number; timeoutMs?: number } = {}) {
  const config = serverSourceConfig[id];
  const origin = new URL(config.url).origin;
  const capturedAt = new Date().toISOString();
  const context = await browser.newContext({ acceptDownloads: false });
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const collect = async () => {
    const page = await context.newPage();
    await context.route("**/*", async (route) => {
      const request = route.request();
      if (request.isNavigationRequest() && request.frame() === page.mainFrame() && new URL(request.url()).origin !== origin) await route.abort();
      else await route.continue();
    });
    const read = async (url: string, selector: string) => {
      let status = 0;
      try {
        const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 25_000 });
        status = response?.status() ?? 0;
        if (status === 429) throw new Error("browser_rate_limited");
        await page.locator(selector).first().waitFor({ state: "attached", timeout: 20_000 });
        const finalUrl = new URL(page.url());
        if (finalUrl.origin !== origin || finalUrl.username || finalUrl.password || (url !== config.url && finalUrl.href !== url)) throw new Error("browser_redirect_blocked");
        const html = await page.content();
        if (html.length > 1_500_000) throw new Error("browser_page_too_large");
        return html;
      } catch (error) {
        if (error instanceof Error && /^browser_[a-z_]+$/.test(error.message)) throw error;
        throw new Error(`browser_page_unavailable_${status}`);
      }
    };
    const listHtml = await read(config.url, config.row);
    const discovered = parseServerSource(id, listHtml).slice(0, Math.min(30, Math.max(1, options.detailLimit ?? 30)));
    const details: { url: string; html: string }[] = [];
    for (const notice of discovered) {
      try {
        details.push({ url: notice.url, html: await read(notice.url, bodySelector) });
      } catch (error) {
        if (error instanceof Error && error.message === "browser_rate_limited") throw error;
        // A missing article must not replace a stored notice with a title-only record.
      }
    }
    const prepared = prepareBrowserSourceImport({ capturedAt, sources: [{ id, listHtml, details }] });
    return prepared.sources[0];
  };
  try {
    return await Promise.race([
      collect(),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => {
          reject(new Error("browser_source_timeout"));
          void context.close().catch(() => {});
        }, Math.min(sourceBudgetMs, options.timeoutMs ?? sourceBudgetMs));
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
    await context.close().catch(() => {});
  }
}

export function browserErrorCode(error: unknown) {
  return error instanceof Error && /^[a-z_]+(?:\d+)?$/.test(error.message) ? error.message : "browser_source_unavailable";
}

export async function crawlBrowserSources(options: { dryRun?: boolean; launch?: () => Promise<Browser> } = {}): Promise<BrowserResult[]> {
  if (!options.dryRun && process.env.BROWSER_CRAWLER_ENABLED !== "true") return browserSourceIds.map((source) => ({ source, status: "skipped", count: 0, code: "browser_crawler_disabled" }));
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!options.dryRun && (!url || !key)) throw new Error("server_configuration_missing");
  let browser: Browser | undefined;
  let launchError: unknown;
  try {
    const launch = options.launch ?? (async () => {
      const { chromium } = await import("playwright");
      return chromium.launch({ channel: "chromium", headless: true, chromiumSandbox: true, timeout: 25_000 });
    });
    try { browser = await launch(); } catch { launchError = new Error("browser_launch_failed"); }
    const results: BrowserResult[] = [];
    for (const id of browserSourceIds) {
      let token: string | undefined;
      let published = false;
      try {
        if (!options.dryRun) {
          token = await callCrawlerRpc(url!, key!, "acquire_crawl", { p_source_id: id });
          if (!token) { results.push({ source: id, status: "skipped", count: 0 }); continue; }
        }
        if (!browser) throw launchError;
        const source = await collectBrowserSource(browser, id, { detailLimit: options.dryRun ? 2 : 30 });
        if (options.dryRun && source.notices.length < 2) throw new Error("browser_probe_insufficient_details");
        if (!options.dryRun) {
          // The lease is finalized before deadline decisions; a later decision error
          // must not attempt to mark the already committed crawl as failed.
          await publishBrowserSource(source, token!);
          published = true;
          await publishAutomaticDeadlines(source.notices);
        }
        results.push({ source: id, status: "success", count: source.notices.length, skipped: source.skipped });
      } catch (error) {
        const code = browserErrorCode(error);
        if (token && !published) await callCrawlerRpc(url!, key!, "finish_crawl_v2", { p_source_id: id, p_token: token, p_posts: [], p_error: code }).catch(() => {});
        results.push({ source: id, status: "failed", count: 0, code });
      }
    }
    return results;
  } finally {
    await browser?.close().catch(() => {});
  }
}
