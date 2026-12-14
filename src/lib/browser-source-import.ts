import { extractHtmlBody, parseOfficialPublication, parseServerSource, serverSourceConfig, summarizeBody, type ServerNotice } from "./server-crawler";
import { classifyPost, inferAudience, inferCampus, inferTopics } from "./crawler/classify";
import { extractDeadline } from "./crawler/deadline";

export type BrowserSourceId = "gs" | "tuanwei" | "career";

export function parseBrowserList(id: BrowserSourceId, listUrl: unknown, listHtml: string) {
  // The graduate school's training page shares the homepage origin.
  // Check the actual page before requesting details or accepting a snapshot.
  if ((id === "gs" || listUrl !== undefined) && listUrl !== serverSourceConfig[id].url) {
    throw new Error(`browser_source_invalid_list_${id}`);
  }
  return parseServerSource(id, listHtml);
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

function officialDetailUrl(value: unknown, origin: string, id: BrowserSourceId) {
  if (typeof value !== "string") return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.origin !== origin || url.username || url.password || url.hash) return undefined;
    if (id === "career") {
      const keys = [...url.searchParams.keys()];
      return url.pathname === "/index/index/newsdetail.html" && keys.length === 1 && keys[0] === "data" && /^[A-Za-z0-9_+/=-]{1,256}$/.test(url.searchParams.get("data") ?? "") ? url.href : undefined;
    }
    return !url.search && /^\/info\/\d+\/\d+\.htm$/.test(url.pathname) ? url.href : undefined;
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
  if (!Array.isArray(snapshot?.sources) || snapshot.sources.length < 1 || snapshot.sources.length > 3) throw new Error("browser_snapshot_invalid_sources");
  const seenSources = new Set<BrowserSourceId>();
  const prepared = snapshot.sources.map<PreparedBrowserSnapshot["sources"][number]>((input) => {
    const source = record(input);
    if (source?.id !== "gs" && source?.id !== "tuanwei" && source?.id !== "career") throw new Error("browser_snapshot_invalid_source");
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
      const url = officialDetailUrl(detail?.url, origin, id);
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
      discovered = parseBrowserList(id, source.listUrl, source.listHtml);
    } catch {
      throw new Error(`browser_source_invalid_list_${id}`);
    }
    const notices: ServerNotice[] = [];
    for (const notice of discovered) {
      const url = officialDetailUrl(notice.url, origin, id);
      const html = url && details.get(url);
      if (!html) continue;
      const publication = parseOfficialPublication(id, html);
      if (!publication || Date.parse(publication.publishedAt) > capturedTime.getTime()) continue;
      const body = extractHtmlBody(html);
      if (body.length < 25) continue;
      const deadline = extractDeadline(body, publication.publishedAt, notice.title);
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
        ...(deadline ? { deadline_at: deadline.deadlineAt, deadline_text: deadline.deadlineText, deadline_confidence: deadline.confidence } : {}),
      });
    }
    if (!notices.length) throw new Error(`browser_source_no_valid_notices_${id}`);
    return { id, notices, skipped: discovered.length - notices.length };
  });
  return { capturedAt: capturedTime.toISOString(), sources: prepared };
}
