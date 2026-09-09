import "server-only";
import { createClient } from "@supabase/supabase-js";

function client() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("server_configuration_missing");
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function loginAllowed(ipDayHash: string) {
  const since = new Date(Date.now() - 15 * 60000).toISOString();
  const { count, error } = await client().from("admin_login_attempts").select("id", { count: "exact", head: true }).eq("ip_day_hash", ipDayHash).eq("succeeded", false).gte("created_at", since);
  if (error) throw error;
  return (count ?? 0) < 8;
}

export async function recordLoginAttempt(ipDayHash: string, succeeded: boolean) {
  const db = client();
  const { error } = await db.from("admin_login_attempts").insert({ ip_day_hash: ipDayHash, succeeded });
  if (error) throw error;
  await db.from("admin_login_attempts").delete().lt("created_at", new Date(Date.now() - 31 * 86400000).toISOString());
}

export async function getReviewQueue() {
  const db = client();
  const [deadlines, events] = await Promise.all([
    db.from("posts").select("id,title,url,source_name,published_at,deadline_at,deadline_text,deadline_confidence").eq("status", "published").eq("deadline_status", "pending").order("published_at", { ascending: false }).limit(100),
    db.from("event_candidates").select("id,source_article_url,source_article_title,source_published_at,source_image_url,raw_text,name,event_start_at,event_end_at,location,campus,organizer,event_type,confidence").eq("status", "pending").order("source_published_at", { ascending: false }).limit(100),
  ]);
  if (deadlines.error) throw deadlines.error;
  if (events.error) throw events.error;
  return { deadlines: deadlines.data ?? [], events: events.data ?? [] };
}

export async function reviewDeadline(input: { id: string; action: "confirmed" | "rejected"; deadlineAt?: string; deadlineText?: string }) {
  const { data, error } = await client().rpc("review_deadline", { p_post_id: input.id, p_action: input.action, p_deadline_at: input.deadlineAt ?? null, p_deadline_text: input.deadlineText ?? null });
  if (error) throw error;
  return data === true;
}

export async function reviewEvent(input: { id: string; action: "confirmed" | "rejected"; value?: Record<string, unknown> }) {
  const { data, error } = await client().rpc("review_event_candidate", { p_candidate_id: input.id, p_action: input.action, p_value: input.value ?? {} });
  if (error) throw error;
  return data === true;
}
