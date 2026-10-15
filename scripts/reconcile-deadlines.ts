import { reconcilePendingDeadlines } from "../src/lib/reconcile-deadlines";

void reconcilePendingDeadlines(process.argv.includes("--apply")).then((summary) => {
  console.log(JSON.stringify({ automaticDeadlines: summary }));
}).catch(() => {
  console.error("automatic_deadline_reconciliation_failed");
  process.exitCode = 1;
});
