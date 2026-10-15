import { publishAutomaticEvents, rebuildStoredEventEvidence } from "../src/lib/automatic-events";
import { crawlServerSource } from "../src/lib/server-crawler";

async function main() {
  if (process.argv.includes("--preview")) { console.log(JSON.stringify(await rebuildStoredEventEvidence())); return; }
  if (process.argv.includes("--rebuild-evidence")) console.log(JSON.stringify(await rebuildStoredEventEvidence(true)));
  if (process.argv.includes("--refresh-source")) await crawlServerSource("campus-events");
  console.log(JSON.stringify({ automaticEvents: await publishAutomaticEvents() }));
}
void main().catch(() => { console.error("automatic_event_reconciliation_failed"); process.exitCode = 1; });
