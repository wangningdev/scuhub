import { crawlBrowserSources } from "../src/lib/browser-crawler";

void crawlBrowserSources({ dryRun: true }).then((results) => {
  for (const result of results) console.log(JSON.stringify({ method: "public_browser", dryRun: true, ...result }));
  if (results.some((result) => result.status !== "success")) process.exitCode = 1;
}).catch(() => { console.error("browser_probe_failed"); process.exitCode = 1; });
