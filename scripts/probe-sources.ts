import { fetchServerSource, fetchOfficialPublication, parseServerSource, serverSourceConfig, enabledSourceIds } from "../src/lib/server-crawler";
import { isBrowserSource } from "../src/lib/browser-source-import";

const sourceIds = enabledSourceIds.filter((id) => !isBrowserSource(id));
async function main() {
  const results = await Promise.allSettled(sourceIds.map(async (sourceId) => {
    const notices = parseServerSource(sourceId, await fetchServerSource(sourceId));
    if (serverSourceConfig[sourceId].kind === "detail-html") {
      for (const notice of notices) {
        if (!await fetchOfficialPublication(sourceId, notice.url)) throw new Error("publication_unavailable");
      }
    }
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
