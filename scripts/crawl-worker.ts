import { crawlServerSource, enabledSourceIds } from "../src/lib/server-crawler";
import { reconcilePendingDeadlines } from "../src/lib/reconcile-deadlines";
import { publishAutomaticEvents } from "../src/lib/automatic-events";
import { crawlBrowserSources } from "../src/lib/browser-crawler";
import { isBrowserSource } from "../src/lib/browser-source-import";

const sourceIds = enabledSourceIds.filter((id) => !isBrowserSource(id));
async function main() {
  const results = await Promise.allSettled(sourceIds.map(async (sourceId) => {
    const result = await crawlServerSource(sourceId);
    console.log(JSON.stringify({ source: sourceId, ...result, finishedAt: new Date().toISOString() }));
    return result;
  }));

  const decisions = await Promise.allSettled([reconcilePendingDeadlines(true), publishAutomaticEvents()]);
  for (let index = 0; index < decisions.length; index += 1) console.log(JSON.stringify({ automaticDecision: index === 0 ? "deadlines" : "events", status: decisions[index].status }));
  // Start Chromium only after HTTP, OCR, and automatic decisions have finished.
  const browserResults = await crawlBrowserSources();
  for (const result of browserResults) console.log(JSON.stringify({ method: "public_browser", ...result, finishedAt: new Date().toISOString() }));
  if (results.some((result) => result.status === "rejected") || decisions.some((result) => result.status === "rejected") || browserResults.some((result) => result.status === "failed")) process.exitCode = 1;
}

void main().catch(() => { console.error("crawl_worker_failed"); process.exitCode = 1; });
