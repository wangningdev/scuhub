import { crawlServerSource, type ServerSourceId } from "../src/lib/server-crawler";

const sourceIds: ServerSourceId[] = ["jwc", "xgb", "ygb"];
async function main() {
  const results = await Promise.allSettled(sourceIds.map(async (sourceId) => {
    const result = await crawlServerSource(sourceId);
    console.log(JSON.stringify({ source: sourceId, ...result, finishedAt: new Date().toISOString() }));
    return result;
  }));

  if (results.every((result) => result.status === "rejected")) throw new Error("all_sources_failed");
  if (results.some((result) => result.status === "rejected")) process.exitCode = 1;
}

void main();
