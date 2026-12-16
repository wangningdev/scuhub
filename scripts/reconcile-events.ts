import { publishAutomaticEvents, rebuildStoredEventEvidence } from "../src/lib/automatic-events";

async function main() {
  if (process.argv.includes("--refresh-source")) {
    console.log(JSON.stringify({ source: "campus-events", status: "skipped", reason: "source_disabled" }));
    return;
  }
  if (process.argv.includes("--preview")) { console.log(JSON.stringify(await rebuildStoredEventEvidence())); return; }
  if (process.argv.includes("--rebuild-evidence")) console.log(JSON.stringify(await rebuildStoredEventEvidence(true)));
  console.log(JSON.stringify({ automaticEvents: await publishAutomaticEvents() }));
}
void main().catch(() => { console.error("automatic_event_reconciliation_failed"); process.exitCode = 1; });
