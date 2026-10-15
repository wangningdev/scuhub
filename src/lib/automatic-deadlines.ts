import { createClient } from "@supabase/supabase-js";
import type { ServerNotice } from "./server-crawler";

/** Publish system decisions without adding manual overrides or requiring an admin session. */
export async function publishAutomaticDeadlines(notices: ServerNotice[]) {
  const checked = notices.filter((notice) => notice.deadline_checked);
  if (!checked.length) return 0;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("server_configuration_missing");
  const db = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await db.from("posts")
    .select("id,fingerprint,deadline_at,deadline_status,deadline_text,manual_overrides")
    .in("fingerprint", checked.map((notice) => notice.fingerprint))
    .abortSignal(AbortSignal.timeout(15_000));
  if (error) throw new Error("automatic_deadline_read_failed");
  let updated = 0;
  for (const post of data ?? []) {
    if (post.manual_overrides?.some((field: string) => field === "deadlineAt" || field === "deadlineStatus") || post.deadline_status === "rejected") continue;
    const notice = checked.find((item) => item.fingerprint === post.fingerprint)!;
    const deadlineAt = notice.deadline_at ?? null;
    const status = deadlineAt ? "confirmed" : null;
    if (post.deadline_status === status && (deadlineAt ? Date.parse(post.deadline_at) === Date.parse(deadlineAt) : !post.deadline_at) && (post.deadline_text ?? null) === (notice.deadline_text ?? null)) continue;
    const { error: updateError } = await db.from("posts").update({
      deadline_at: deadlineAt,
      deadline_status: status,
      deadline_text: notice.deadline_text ?? null,
      deadline_confidence: notice.deadline_confidence ?? null,
      deadline_confirmed_at: deadlineAt ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    }).eq("id", post.id).not("manual_overrides", "ov", "{deadlineAt,deadlineStatus}")
      .or("deadline_status.is.null,deadline_status.neq.rejected")
      .abortSignal(AbortSignal.timeout(15_000));
    if (updateError) throw new Error("automatic_deadline_publish_failed");
    updated += 1;
  }
  return updated;
}
