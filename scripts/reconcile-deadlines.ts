import { reconcilePendingDeadlines } from "../src/lib/reconcile-deadlines";

void reconcilePendingDeadlines(process.argv.includes("--apply"), process.argv.includes("--all")).then((summary) => {
  console.log(JSON.stringify({ automaticDeadlines: summary }));
}).catch(() => {
  console.error("automatic_deadline_reconciliation_failed");
  process.exitCode = 1;
});
