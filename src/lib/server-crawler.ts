import { createHash } from "node:crypto";
import { load } from "cheerio";

export const serverSourceConfig = {
  jwc: { url: "https://jwc.scu.edu.cn/tzgg.htm", row: ".tz-list li", title: ".text p", date: ".date p", year: ".date span" },
  xgb: { url: "https://xgb.scu.edu.cn/index/tzgg.htm", row: "li.news-list", title: "p.title", date: "p.date", year: "p.year-month" },
  ygb: { url: "https://ygb.scu.edu.cn/tzgg.htm", row: "ul.list li", title: "a", date: "p", year: "p.year-unused" },
} as const;

export type ServerSourceId = keyof typeof serverSourceConfig;
export interface ServerNotice {
  title: string;
  url: string;
  published_at: string;
  published_precision: "date";
  fingerprint: string;
}

function normalizeUrl(href: string, base: string) {
  try {
    const url = new URL(href, base);
    if (url.protocol !== "https:" || url.origin !== new URL(base).origin || url.username || url.password || !/^\/info\/\d+\/\d+\.htm$/.test(url.pathname)) return null;
    url.hash = "";
    url.search = "";
    return url.href;
  } catch { return null; }
}

function parseListDate(id: ServerSourceId, date: string, year: string) {
  const text = id === "jwc" ? `${year.trim()}-${date.trim().replace("/", "-")}` : id === "xgb" ? `${year.trim()}-${date.trim()}` : date.trim();
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(text)) return null;
  const value = new Date(`${text}T00:00:00+08:00`);
  if (!Number.isFinite(value.getTime()) || new Date(value.getTime() + 28_800_000).toISOString().slice(0, 10) !== text) return null;
  return value.toISOString();
}

export function parseServerSource(id: ServerSourceId, html: string): ServerNotice[] {
  const config = serverSourceConfig[id];
  const $ = load(html);
  const notices = new Map<string, ServerNotice>();
  $(config.row).slice(0, 30).each((_, element) => {
    const row = $(element);
    const anchor = row.find("a").first();
    const url = normalizeUrl(anchor.attr("href") ?? "", config.url);
    const published_at = parseListDate(id, row.find(config.date).first().text(), row.find(config.year).first().text());
    const title = (anchor.attr("title") || row.find(config.title).first().text()).replace(/\s+/g, " ").trim();
    if (!url || !published_at || title.length < 2 || title.length > 500) return;
    notices.set(url, { title, url, published_at, published_precision: "date", fingerprint: createHash("sha256").update(url).digest("hex") });
  });
  if (!$(config.row).length) throw new Error("list_structure_unrecognized");
  if (!notices.size) throw new Error("no_valid_notices");
  return [...notices.values()].sort((a, b) => b.published_at.localeCompare(a.published_at));
}

export async function fetchServerSource(id: ServerSourceId) {
  const origin = new URL(serverSourceConfig[id].url).origin;
  let lastCode = "source_unavailable";
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      let url: string = serverSourceConfig[id].url;
      const signal = AbortSignal.timeout(12_000);
      for (let redirects = 0; redirects <= 3; redirects++) {
        const response = await fetch(url, { cache: "no-store", redirect: "manual", signal, headers: { "User-Agent": "SCU24H-Public-Notice-Aggregator/1.0" } });
        if (response.status >= 300 && response.status < 400) {
          const location = response.headers.get("location");
          await response.body?.cancel();
          if (!location) throw new Error("invalid_redirect");
          const target = new URL(location, url);
          if (target.origin !== origin || target.username || target.password) throw new Error("blocked_redirect");
          url = target.href;
          continue;
        }
        if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) {
          await response.body?.cancel();
          throw new Error(`source_http_${response.status}`);
        }
        return response.text();
      }
      throw new Error("too_many_redirects");
    } catch (error) {
      lastCode = error instanceof DOMException && error.name === "TimeoutError" ? "source_timeout" : error instanceof Error && /^[a-z_]+(?:\d+)?$/.test(error.message) ? error.message : "source_unavailable";
    }
  }
  throw new Error(lastCode);
}

async function rpc(url: string, key: string, name: string, args: Record<string, unknown>) {
  const headers: Record<string, string> = { apikey: key, "Content-Type": "application/json" };
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  const response = await fetch(`${url}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(args), signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`database_${response.status}`);
  return response.json();
}

export async function crawlServerSource(id: ServerSourceId) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("server_configuration_missing");
  const token = await rpc(url, key, "acquire_crawl", { p_source_id: id });
  if (!token) return { status: "skipped" as const, count: 0 };
  try {
    const notices = parseServerSource(id, await fetchServerSource(id));
    await rpc(url, key, "finish_crawl", { p_source_id: id, p_token: token, p_posts: notices, p_publish: false });
    return { status: "success" as const, count: notices.length };
  } catch (error) {
    const code = error instanceof Error && /^[a-z_]+(?:\d+)?$/.test(error.message) ? error.message : "crawl_failed";
    await rpc(url, key, "finish_crawl", { p_source_id: id, p_token: token, p_posts: [], p_error: code });
    console.error(JSON.stringify({ source: id, status: "failed", code }));
    throw new Error(code);
  }
}
