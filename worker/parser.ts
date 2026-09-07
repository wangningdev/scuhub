import type { HTMLRewriter as Rewriter } from "@cloudflare/workers-types";
declare const HTMLRewriter: typeof Rewriter;

export const sourceConfig = {
  jwc: { url: "https://jwc.scu.edu.cn/tzgg.htm", row: ".tz-list li", title: ".text p", date: ".date p", year: ".date span" },
  xgb: { url: "https://xgb.scu.edu.cn/index/tzgg.htm", row: "li.news-list", title: "p.title", date: "p.date", year: "p.year-month" },
  ygb: { url: "https://ygb.scu.edu.cn/tzgg.htm", row: "ul.list li", title: "a", date: "p", year: "p.year-unused" },
} as const;
export type SourceId = keyof typeof sourceConfig;
export interface Notice { title: string; url: string; published_at: string; published_precision: "date"; fingerprint: string }

export function normalizeNoticeUrl(href: string, base: string): string | null {
  try {
    const url = new URL(href, base);
    if (url.protocol !== "https:" || url.origin !== new URL(base).origin || url.username || url.password || !/^\/info\/\d+\/\d+\.htm$/.test(url.pathname)) return null;
    url.hash = "";
    url.search = "";
    return url.href;
  } catch { return null; }
}
export function listDate(id: SourceId, date: string, year: string): string | null {
  const text = id === "jwc" ? `${year.trim()}-${date.trim().replace("/", "-")}` : id === "xgb" ? `${year.trim()}-${date.trim()}` : date.trim();
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(text)) return null;
  const value = new Date(`${text}T00:00:00+08:00`);
  if (!Number.isFinite(value.getTime()) || new Date(value.getTime()+28800000).toISOString().slice(0,10) !== text) return null;
  return value.toISOString();
}

// Independent selectors verified against each source's public list. Text chunks can split anywhere.
export async function parseList(id: SourceId, response: Response): Promise<Notice[]> {
  const cfg = sourceConfig[id];
  const rows: { title: string; href: string; date: string; year: string; attributeTitle: string }[] = [];
  let current: (typeof rows)[number] | undefined;
  let seen = 0;
  const rewrite = new HTMLRewriter().on(cfg.row, { element(element) {
    seen++;
    current = seen <= 30 ? { title: "", href: "", date: "", year: "", attributeTitle: "" } : undefined;
    if (current) rows.push(current);
    element.onEndTag(() => { current = undefined; });
  }}).on(`${cfg.row} a`, { element(element) {
    if (current) { current.href = element.getAttribute("href") ?? ""; current.attributeTitle = element.getAttribute("title") ?? ""; }
  }});
  for (const field of ["title", "date", "year"] as const) {
    rewrite.on(`${cfg.row} ${cfg[field]}`, { text(chunk) { if (current) current[field] += chunk.text; } });
  }
  // Consume the transformed stream without retaining the original page or body text.
  const transformed = rewrite.transform(response as unknown as Parameters<Rewriter["transform"]>[0]);
  const reader = transformed.body!.getReader();
  while (!(await reader.read()).done) { /* drive streaming parser */ }
  if (!seen) throw new Error("list_structure_unrecognized");
  const unique = new Map<string, Omit<Notice,"fingerprint">>();
  for (const row of rows) {
    const url = normalizeNoticeUrl(row.href, cfg.url);
    const published_at = listDate(id,row.date,row.year);
    const title = (row.attributeTitle || row.title).replace(/\s+/g," ").trim();
    if (url && published_at && title.length >= 2 && title.length <= 500) unique.set(url,{ title,url,published_at,published_precision:"date" });
  }
  if (!unique.size) throw new Error("no_valid_notices");
  return Promise.all([...unique.values()].sort((a,b)=>b.published_at.localeCompare(a.published_at)).map(async notice => ({
    ...notice,
    fingerprint: [...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(notice.url)))].map(n=>n.toString(16).padStart(2,"0")).join(""),
  })));
}
