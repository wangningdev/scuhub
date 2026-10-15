import { extractHtmlBody, parseOfficialPublication, parseServerSource, parseVisibleViewCounter, serverSourceConfig, summarizeBody, callCrawlerRpc, type ServerNotice } from "./server-crawler";
import { classifyPost, inferAudience, inferCampus, inferTopics } from "./crawler/classify";
import { extractDeadline } from "./crawler/deadline";

export const browserSourceIds = ["gs", "tuanwei"] as const;
export type BrowserSourceId = typeof browserSourceIds[number];

export function isBrowserSource(id: string): id is BrowserSourceId {
  return (browserSourceIds as readonly string[]).includes(id);
}

export interface PreparedBrowserSnapshot {
  capturedAt: string;
  sources: { id: BrowserSourceId; notices: ServerNotice[]; skipped: number }[];
}

const maximumHtmlLength = 1_500_000;
const maximumSnapshotAge = 30 * 60_000;

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function officialDetailUrl(value: unknown, origin: string) {
  if (typeof value !== "string") return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.origin === origin && !url.username && !url.password && !url.hash && !url.search && /^\/info\/\d+\/\d+\.htm$/.test(url.pathname) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** Prepare only fresh public browser snapshots; this does not fetch or bypass a source's access checks. */
export function prepareBrowserSourceImport(value: unknown, now = new Date()): PreparedBrowserSnapshot {
  const snapshot = record(value);
  const capturedAt = snapshot?.capturedAt;
  if (typeof capturedAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(capturedAt)) throw new Error("browser_snapshot_invalid_time");
  const capturedTime = new Date(capturedAt);
  if (!Number.isFinite(capturedTime.getTime()) || capturedTime.toISOString().replace(".000Z", "Z") !== capturedAt.replace(".000Z", "Z")) throw new Error("browser_snapshot_invalid_time");
  const age = now.getTime() - capturedTime.getTime();
  if (!Number.isFinite(age) || age < 0 || age >= maximumSnapshotAge) throw new Error("browser_snapshot_expired");
  if (!Array.isArray(snapshot?.sources) || snapshot.sources.length < 1 || snapshot.sources.length > 2) throw new Error("browser_snapshot_invalid_sources");
  const seenSources = new Set<BrowserSourceId>();
  const prepared = snapshot.sources.map<PreparedBrowserSnapshot["sources"][number]>((input) => {
    const source = record(input);
    if (source?.id !== "gs" && source?.id !== "tuanwei") throw new Error("browser_snapshot_invalid_source");
    const id = source.id;
    if (seenSources.has(id)) throw new Error("browser_snapshot_duplicate_source");
    seenSources.add(id);
    if (typeof source.listHtml !== "string" || source.listHtml.length > maximumHtmlLength || !Array.isArray(source.details) || source.details.length > 30) throw new Error("browser_snapshot_invalid_source_content");
    const config = serverSourceConfig[id];
    const origin = new URL(config.url).origin;
    const details = new Map<string, string>();
    const duplicateUrls = new Set<string>();
    for (const inputDetail of source.details) {
      const detail = record(inputDetail);
      const url = officialDetailUrl(detail?.url, origin);
      if (!url || typeof detail?.html !== "string" || detail.html.length > maximumHtmlLength) continue;
      if (details.has(url) || duplicateUrls.has(url)) {
        details.delete(url);
        duplicateUrls.add(url);
      } else {
        details.set(url, detail.html);
      }
    }
    let discovered: ServerNotice[];
    try {
      discovered = parseServerSource(id, source.listHtml);
    } catch {
      throw new Error(`browser_source_invalid_list_${id}`);
    }
    const notices: ServerNotice[] = [];
    for (const notice of discovered) {
      const url = officialDetailUrl(notice.url, origin);
      const html = url && details.get(url);
      if (!html) continue;
      const publication = parseOfficialPublication(id, html);
      if (!publication || Date.parse(publication.publishedAt) > capturedTime.getTime()) continue;
      const body = extractHtmlBody(html);
      if (body.length < 25) continue;
      const deadline = extractDeadline(body, publication.publishedAt);
      const viewCount = parseVisibleViewCounter(html).inline;
      notices.push({
        ...notice,
        published_at: publication.publishedAt,
        published_precision: publication.precision,
        category: classifyPost(notice.title, config.defaultCategory),
        audience: inferAudience(`${notice.title} ${body.slice(0, 1000)}`, config.defaultAudience),
        campus: inferCampus(`${notice.title} ${body.slice(0, 1500)}`),
        topics: inferTopics(notice.title),
        content_kind: "notice",
        summary: summarizeBody(body),
        deadline_checked: true,
        ...(viewCount == null ? {} : { source_view_count: viewCount }),
        ...(deadline ? { deadline_at: deadline.deadlineAt, deadline_text: deadline.deadlineText, deadline_confidence: deadline.confidence } : {}),
      });
    }
    if (!notices.length) throw new Error(`browser_source_no_valid_notices_${id}`);
    return { id, notices, skipped: discovered.length - notices.length };
  });
  return { capturedAt: capturedTime.toISOString(), sources: prepared };
}

export async function publishBrowserSource(source: PreparedBrowserSnapshot["sources"][number], token: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("server_configuration_missing");
  await callCrawlerRpc(url, key, "finish_crawl_v2", { p_source_id: source.id, p_token: token, p_posts: source.notices, p_publish: true });
}
