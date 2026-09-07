import { fetchServerSource, parseServerSource, serverSourceConfig, type ServerSourceId } from "../src/lib/server-crawler";

const sourceIds: ServerSourceId[] = ["jwc", "xgb", "ygb"];
async function main() {
  const results = await Promise.allSettled(sourceIds.map(async (sourceId) => {
    const notices = parseServerSource(sourceId, await fetchServerSource(sourceId));
    console.log(`${sourceId} OK ${notices.length} ${serverSourceConfig[sourceId].url}`);
    return notices.length;
  }));

  if (results.some((result) => result.status === "rejected")) {
    results.forEach((result, index) => {
      if (result.status === "rejected") console.error(`${sourceIds[index]} FAIL ${result.reason instanceof Error ? result.reason.message : "source_unavailable"}`);
    });
    process.exitCode = 1;
  }
}

void main();
