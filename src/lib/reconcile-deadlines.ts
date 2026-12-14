import { createClient } from "@supabase/supabase-js";
import { publishAutomaticDeadlines } from "./automatic-deadlines";
import { enabledSourceIds, fetchNoticeDeadline, type ServerSourceId } from "./server-crawler";

/** Retry legacy or interrupted automatic decisions using the original official article. */
export async function reconcilePendingDeadlines(apply = false, all = false) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("server_configuration_missing");
  const db = createClient(url, key, { auth: { persistSession: false } });
  async function readPage(start: number) {
    let query = db.from("posts")
      .select("id,source_id,title,url,published_at,published_precision,fingerprint,manual_overrides")
      .in("source_id", enabledSourceIds)
      .eq("status", "published");
    if (!all) query = query.eq("deadline_status", "pending");
    const { data, error } = await query.order("published_at", { ascending: false }).order("id").range(start, start + 199)
      .abortSignal(AbortSignal.timeout(15_000));
    if (error) throw new Error("automatic_deadline_read_failed");
    return data ?? [];
  }
  const posts = await readPage(0);
  if (all) {
    for (let start = 200; posts.length === start; start += 200) {
      const page = await readPage(start);
      posts.push(...page);
      if (page.length < 200) break;
    }
  }
  const summary = { checked: 0, confirmed: 0, omitted: 0, unavailable: 0, updated: 0 };
  for (let index = 0; index < posts.length; index += 4) {
    await Promise.all(posts.slice(index, index + 4).map(async (post) => {
      if (!enabledSourceIds.includes(post.source_id as ServerSourceId) || post.manual_overrides?.some((field: string) => field === "deadlineAt" || field === "deadlineStatus")) return;
      summary.checked += 1;
      try {
        const notice = await fetchNoticeDeadline(post.source_id as ServerSourceId, { title: post.title, url: post.url, published_at: post.published_at, published_precision: post.published_precision, fingerprint: post.fingerprint });
        if (apply) {
          const updated = await publishAutomaticDeadlines([notice]);
          summary.updated += updated;
        }
        if (notice.deadline_at) summary.confirmed += 1;
        else summary.omitted += 1;
        console.log(JSON.stringify({ id: post.id, title: post.title, decision: notice.deadline_at ? "confirmed" : "omitted", deadlineAt: notice.deadline_at ?? null, evidence: notice.deadline_text ?? null, applied: apply }));
      } catch {
        summary.unavailable += 1;
        console.log(JSON.stringify({ id: post.id, decision: "source_unavailable" }));
      }
    }));
  }
  return summary;
}
