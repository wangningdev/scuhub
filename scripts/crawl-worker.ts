import { crawlServerSource, enabledSourceIds } from "../src/lib/server-crawler";
import { reconcilePendingDeadlines } from "../src/lib/reconcile-deadlines";
import { publishAutomaticEvents } from "../src/lib/automatic-events";

const browserSourceIds = new Set((process.env.SCU24H_BROWSER_SOURCE_IDS ?? "").split(",").map((id) => id.trim()).filter(Boolean));
if ([...browserSourceIds].some((id) => !["gs", "tuanwei", "career"].includes(id))) throw new Error("invalid_browser_source_configuration");
const sourceIds = enabledSourceIds.filter((id) => !browserSourceIds.has(id));
async function main() {
  for (const source of browserSourceIds) console.log(JSON.stringify({ source, status: "delegated_to_local_browser" }));
  const results = await Promise.allSettled(sourceIds.map(async (sourceId) => {
    const result = await crawlServerSource(sourceId);
    console.log(JSON.stringify({ source: sourceId, ...result, finishedAt: new Date().toISOString() }));
    return result;
  }));

  const deadlines = await reconcilePendingDeadlines(true);
  console.log(JSON.stringify({ automaticEvents: await publishAutomaticEvents() }));
  if (deadlines.checked) console.log(JSON.stringify({ automaticDeadlines: deadlines }));
  if (results.every((result) => result.status === "rejected")) throw new Error("all_sources_failed");
  if (results.some((result) => result.status === "rejected")) process.exitCode = 1;
}

void main();
