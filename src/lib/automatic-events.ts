import { createClient } from "@supabase/supabase-js";
import { activeSourceIds, isEnabledSourceId, sources } from "@/data/sources";
import { extractEventCandidatesFromOcr, isCampusEventPreview, meaningfulEventName } from "./crawler/events";
import type { EventCandidate } from "./server-crawler";

export interface StoredEventCandidate extends EventCandidate { id: string; source_id: string; }

export function rebuildAutomaticEventCandidates(rows: StoredEventCandidate[]) {
  const rebuilt = new Map<string, { sourceId: string; value: EventCandidate }>();
  for (const row of rows) {
    if (!isEnabledSourceId(row.source_id)) continue;
    const extracted = extractEventCandidatesFromOcr(row.raw_text, { title: row.source_article_title, url: row.source_article_url, published_at: row.source_published_at, published_precision: "date", fingerprint: row.fingerprint }, row.source_image_url);
    for (const value of extracted) {
      if (automaticEventDecision({ ...value, id: row.id, source_id: row.source_id })) rebuilt.set(value.fingerprint, { sourceId: row.source_id, value });
    }
  }
  return [...rebuilt.values()];
}

/** One-time upgrade for evidence produced by the previous OCR parser. */
export async function rebuildStoredEventEvidence(apply = false) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("server_configuration_missing");
  const db = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await db.from("event_candidates").select("*").eq("status", "pending")
    .in("source_id", activeSourceIds).limit(200).abortSignal(AbortSignal.timeout(15_000));
  if (error) throw new Error("automatic_event_read_failed");
  const rebuilt = rebuildAutomaticEventCandidates((data ?? []) as StoredEventCandidate[]);
  if (apply) {
    for (const sourceId of new Set(rebuilt.map((row) => row.sourceId))) {
      const { error: writeError } = await db.rpc("ingest_event_candidates", { p_source_id: sourceId, p_candidates: rebuilt.filter((row) => row.sourceId === sourceId).map((row) => row.value) }).abortSignal(AbortSignal.timeout(15_000));
      if (writeError) throw new Error("automatic_event_rebuild_failed");
    }
  }
  return { rebuilt: rebuilt.length, applied: apply, events: rebuilt.map(({ value }) => ({ name: value.name, startAt: value.event_start_at, endAt: value.event_end_at, location: value.location })) };
}

export function automaticEventDecision(candidate: StoredEventCandidate) {
  const source = sources.find((item) => item.id === candidate.source_id);
  if (!source?.enabled || !meaningfulEventName(candidate.name)) return null;
  if (source.id === "campus-events" && !isCampusEventPreview(candidate.source_article_title)) return null;
  try {
    if (new URL(candidate.source_article_url).origin !== new URL(source.listUrl).origin) return null;
  } catch { return null; }
  const parsed = extractEventCandidatesFromOcr(candidate.raw_text, { title: candidate.source_article_title, url: candidate.source_article_url, published_at: candidate.source_published_at, published_precision: "date", fingerprint: candidate.fingerprint }, candidate.source_image_url)
    .find((event) => event.name.replace(/\s+/g, "") === candidate.name.normalize("NFKC").replace(/\s+/g, ""));
  if (!parsed || parsed.confidence < 0.72 || !parsed.location || !parsed.event_start_at) return null;
  return { canonicalFingerprint: parsed.fingerprint, name: parsed.name, eventStartAt: parsed.event_start_at, ...(parsed.event_end_at ? { eventEndAt: parsed.event_end_at } : {}),
    location: parsed.location, organizer: parsed.organizer ?? "", eventType: parsed.event_type, campus: parsed.campus,
    summary: `${parsed.name}，地点：${parsed.location}。具体安排请查看官网原文。` };
}

/** The historical RPC is service-only; automatic publication never needs an admin login. */
export async function publishAutomaticEvents() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("server_configuration_missing");
  const db = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await db.from("event_candidates").select("*").eq("status", "pending")
    .in("source_id", activeSourceIds)
    .order("source_published_at", { ascending: false }).limit(200).abortSignal(AbortSignal.timeout(15_000));
  if (error) throw new Error("automatic_event_read_failed");
  let published = 0;
  let omitted = 0;
  for (const candidate of (data ?? []) as StoredEventCandidate[]) {
    const value = automaticEventDecision(candidate);
    if (!value) { omitted += 1; continue; }
    const { canonicalFingerprint, ...eventValue } = value;
    // Rebuilt evidence uses the current identity; do not publish a legacy alias as a second event.
    if (candidate.fingerprint !== canonicalFingerprint) { omitted += 1; continue; }
    const { data: ok, error: publishError } = await db.rpc("review_event_candidate", { p_candidate_id: candidate.id, p_action: "confirmed", p_value: { ...eventValue, eventType: "讲座活动" } }).abortSignal(AbortSignal.timeout(15_000));
    if (publishError) throw new Error("automatic_event_publish_failed");
    if (ok) published += 1;
  }
  return { checked: data?.length ?? 0, published, omitted };
}
