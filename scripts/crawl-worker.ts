import { crawlServerSource, enabledSourceIds } from "../src/lib/server-crawler";
import { reconcilePendingDeadlines } from "../src/lib/reconcile-deadlines";
import { publishAutomaticEvents } from "../src/lib/automatic-events";

const sourceIds = enabledSourceIds;
async function main() {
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
