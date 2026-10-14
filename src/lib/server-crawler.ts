import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { load } from "cheerio";
import { extractDeadline } from "./crawler/deadline";
import { classifyPost, inferAudience, inferCampus, inferTopics } from "./crawler/classify";
import { parseSourceHtml } from "./crawler/parsers";
import type { Audience, Campus, Category } from "@/types";

interface SourceAdapter {
  url: string;
  kind: "strict-html" | "generic-html" | "competition-json" | "detail-html" | "library-json";
  row?: string;
  title?: string;
  date?: string;
  year?: string;
  defaultCategory: Category;
  defaultAudience: Audience[];
  allowEmpty?: boolean;
}

export const serverSourceConfig = {
  jwc: { url: "https://jwc.scu.edu.cn/tzgg.htm", kind: "strict-html", row: ".tz-list li", title: ".text p", date: ".date p", year: ".date span", defaultCategory: "教务学习", defaultAudience: ["undergraduate"] },
  xgb: { url: "https://xgb.scu.edu.cn/index/tzgg.htm", kind: "strict-html", row: "li.news-list", title: "p.title", date: "p.date", year: "p.year-month", defaultCategory: "校园办事", defaultAudience: ["undergraduate", "graduate"] },
  ygb: { url: "https://ygb.scu.edu.cn/tzgg.htm", kind: "strict-html", row: "ul.list li", title: "a", date: "p", year: "p.year-unused", defaultCategory: "校园办事", defaultAudience: ["graduate"] },
  gs: { url: "https://gs.scu.edu.cn/", kind: "strict-html", row: ".notlic.fr > .hd > ul:first-child > li", title: "a", date: "span.fr.gay", year: "span.year-unused", defaultCategory: "教务学习", defaultAudience: ["graduate"] },
  tuanwei: { url: "https://tuanwei.scu.edu.cn/index/gg.htm", kind: "strict-html", row: "main.innerbox > ul > li.hvr-underline-from-left", title: "a", date: "time", year: "span.year-unused", defaultCategory: "生活服务", defaultAudience: ["undergraduate", "graduate"] },
  career: { url: "https://jy.scu.edu.cn/index/index/newslist.html?data=MQ", kind: "generic-html", defaultCategory: "就业实习", defaultAudience: ["undergraduate", "graduate"] },
  kyy: { url: "https://kyy.scu.edu.cn/index/kyxm_tzgg.htm", kind: "generic-html", defaultCategory: "科研竞赛", defaultAudience: ["graduate"] },
  competition: { url: "https://xkjs.scu.edu.cn/prod-api/home/notice/list?pageNum=1&pageSize=30", kind: "competition-json", defaultCategory: "科研竞赛", defaultAudience: ["undergraduate", "graduate"] },
  health: { url: "https://xyy.scu.edu.cn/xsyb/zxzc.htm", kind: "generic-html", defaultCategory: "校园办事", defaultAudience: ["undergraduate", "graduate"] },
  logistics: { url: "https://hqbzb.scu.edu.cn/tzgg/zytz.htm", kind: "generic-html", defaultCategory: "生活服务", defaultAudience: ["undergraduate", "graduate"], allowEmpty: true },
  "campus-events": { url: "https://pe.scu.edu.cn/index/tzgg.htm", kind: "generic-html", defaultCategory: "生活服务", defaultAudience: ["undergraduate", "graduate"] },
  press: { url: "https://press.scu.edu.cn/tzgg.htm", kind: "detail-html", row: "a[href]", defaultCategory: "教务学习", defaultAudience: ["undergraduate"] },
  security: { url: "https://bwc.scu.edu.cn/tzgg.htm", kind: "detail-html", row: "li a[href]", defaultCategory: "生活服务", defaultAudience: ["undergraduate", "graduate"] },
  archives: { url: "https://archives.scu.edu.cn/zxxx.htm", kind: "detail-html", row: ".list_con li a[href]", defaultCategory: "校园办事", defaultAudience: ["undergraduate", "graduate"] },
  "mental-health": { url: "https://xljkjyzx.scu.edu.cn/homePageList.jsp?urltype=tree.TreeTempUrl&wbtreeid=1102", kind: "detail-html", row: ".article_list a[href]", defaultCategory: "生活服务", defaultAudience: ["undergraduate", "graduate"] },
  "library-feed": { url: "https://lib.scu.edu.cn/engine2/general/more?appId=12172124&websiteId=949080&wfwfid=23112&pageId=2299562&typeId=32063411&currentBranch=0", kind: "library-json", defaultCategory: "教务学习", defaultAudience: ["undergraduate", "graduate"] },
  finance: { url: "https://scufd.scu.edu.cn/xwgg.htm", kind: "detail-html", row: ".News ol li a[href]", defaultCategory: "校园办事", defaultAudience: ["undergraduate", "graduate"] },
} satisfies Record<string, SourceAdapter>;

export const enabledSourceIds = Object.keys(serverSourceConfig) as ServerSourceId[];

export type ServerSourceId = keyof typeof serverSourceConfig;
export interface ServerNotice {
  title: string;
  url: string;
  published_at: string;
  published_precision: "date" | "datetime";
  fingerprint: string;
  summary?: string;
  source_view_count?: number;
  deadline_at?: string;
  deadline_text?: string;
  deadline_confidence?: number;
  category?: Category;
  audience?: Audience[];
  campus?: Campus[];
  content_kind?: "notice" | "event";
  topics?: string[];
  event_start_at?: string;
  event_end_at?: string;
  event_location?: string;
  event_organizer?: string;
}

export interface EventCandidate {
  source_article_url: string;
  source_article_title: string;
  source_published_at: string;
  source_image_url?: string;
  raw_text: string;
  name: string;
  event_start_at?: string;
  event_end_at?: string;
  location?: string;
  campus: Campus[];
  organizer?: string;
  event_type: string;
  confidence: number;
  fingerprint: string;
}

export interface OfficialPublication {
  publishedAt: string;
  precision: "date" | "datetime";
}

function normalizeSameHostUrl(href: string, base: string, strictInfo = false) {
  try {
    const url = new URL(href, base);
    const expected = new URL(base);
    if (url.protocol !== "https:" || url.origin !== expected.origin || url.username || url.password) return null;
    if (strictInfo && !/^\/info\/\d+\/\d+\.htm$/.test(url.pathname)) return null;
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) if (/^utm_|^(from|spm|source)$/i.test(key)) url.searchParams.delete(key);
    return url.href;
  } catch { return null; }
}

function parseListDate(id: ServerSourceId, date: string, year: string) {
  let text = id === "jwc" ? `${year.trim()}-${date.trim().replace("/", "-")}` : id === "xgb" ? `${year.trim()}-${date.trim()}` : date.trim();
  if (id === "tuanwei") {
    const chineseDate = text.match(/^(20\d{2})年(\d{1,2})月(\d{1,2})日$/);
    if (chineseDate) text = `${chineseDate[1]}-${chineseDate[2].padStart(2, "0")}-${chineseDate[3].padStart(2, "0")}`;
  }
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(text)) return null;
  const value = new Date(`${text}T00:00:00+08:00`);
  if (!Number.isFinite(value.getTime()) || new Date(value.getTime() + 28_800_000).toISOString().slice(0, 10) !== text) return null;
  return value.toISOString();
}

function parseStrictHtml(id: ServerSourceId, html: string): ServerNotice[] {
  const config = serverSourceConfig[id];
  if (config.kind !== "strict-html") throw new Error("invalid_adapter");
  const $ = load(html);
  const notices = new Map<string, ServerNotice>();
  $(config.row).slice(0, 30).each((_, element) => {
    const row = $(element);
    const anchor = row.find("a").first();
    const url = normalizeSameHostUrl(anchor.attr("href") ?? "", config.url, true);
    const published_at = parseListDate(id, row.find(config.date).first().text(), row.find(config.year).first().text());
    const title = (anchor.attr("title") || row.find(config.title).first().text()).replace(/\s+/g, " ").trim();
    if (!url || !published_at || title.length < 2 || title.length > 500) return;
    notices.set(url, { title, url, published_at, published_precision: "date", fingerprint: createHash("sha256").update(url).digest("hex") });
  });
  if (!$(config.row).length) throw new Error("list_structure_unrecognized");
  if (!notices.size) throw new Error("no_valid_notices");
  return [...notices.values()].sort((a, b) => b.published_at.localeCompare(a.published_at));
}

function parseGenericHtml(id: ServerSourceId, html: string): ServerNotice[] {
  const config = serverSourceConfig[id];
  let parsed = parseSourceHtml(id, html, config.url).flatMap((post) => {
    const url = normalizeSameHostUrl(post.url, config.url);
    return url ? [{ title: post.title, url, published_at: post.publishedAt, published_precision: "date" as const, fingerprint: createHash("sha256").update(url).digest("hex") }] : [];
  });
  if (id === "health") parsed = parsed.filter((post) => /大学生|学生|新生|医保|门诊|参保|报销|医疗|住院|结算/.test(post.title));
  if (id === "logistics") parsed = parsed.filter((post) => /学生|宿舍|食堂|停水|停电|校车|交通|维修|开放|服务/.test(post.title) && !/招聘|采购|遴选|招标|比选|询价|成交|结果|废标|流标|竞聘/.test(post.title));
  if (id === "campus-events") parsed = parsed.filter((post) => /学术讲座.*校园.*活动.*预告|校园活动.*预告/.test(post.title)).slice(0, 3);
  if (!load(html)("a[href]").length) throw new Error("list_structure_unrecognized");
  if (!parsed.length && !(config as SourceAdapter).allowEmpty) throw new Error("no_valid_notices");
  return parsed.sort((a, b) => b.published_at.localeCompare(a.published_at)).slice(0, 30);
}

type CompetitionRow = { competitionId?: unknown; name?: unknown; publishTime?: unknown };
type LibraryRow = {
  id?: unknown;
  title?: unknown;
  publishTime?: unknown;
  typeId?: unknown;
  accessBaseNum?: unknown;
  "4"?: { value?: unknown };
};

function parseCompetitionJson(raw: string): ServerNotice[] {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error("invalid_json"); }
  const rows = (value as { data?: { records?: CompetitionRow[] } })?.data?.records;
  if (!Array.isArray(rows)) throw new Error("list_structure_unrecognized");
  const result = new Map<string, ServerNotice>();
  rows.slice(0, 30).forEach((row) => {
    const id = Number(row.competitionId);
    const title = typeof row.name === "string" ? row.name.replace(/\s+/g, " ").trim() : "";
    const date = typeof row.publishTime === "string" && /^20\d{2}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(row.publishTime) ? new Date(`${row.publishTime.replace(" ", "T")}+08:00`) : null;
    if (!Number.isSafeInteger(id) || id <= 0 || title.length < 2 || title.length > 500 || !date || !Number.isFinite(date.getTime())) return;
    const url = `https://xkjs.scu.edu.cn/home/competition/detail?competitionId=${id}`;
    result.set(url, { title, url, published_at: date.toISOString(), published_precision: "datetime", fingerprint: createHash("sha256").update(url).digest("hex") });
  });
  if (!result.size) throw new Error("no_valid_notices");
  return [...result.values()].sort((a, b) => b.published_at.localeCompare(a.published_at));
}

function parseLibraryJson(raw: string): ServerNotice[] {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error("invalid_json"); }
  const payload = value as {
    data?: { datas?: { datas?: LibraryRow[] } };
    _scu24h?: { appId?: unknown; engineInstanceId?: unknown };
  };
  const rows = payload.data?.datas?.datas;
  const appId = Number(payload._scu24h?.appId);
  const engineInstanceId = Number(payload._scu24h?.engineInstanceId);
  if (!Array.isArray(rows) || !Number.isSafeInteger(appId) || !Number.isSafeInteger(engineInstanceId)) throw new Error("list_structure_unrecognized");
  const result = new Map<string, ServerNotice>();
  rows.slice(0, 30).forEach((row) => {
    const id = Number(row.id);
    const title = typeof row.title === "string" ? row.title.replace(/\s+/g, " ").trim() : "";
    const publication = typeof row.publishTime === "string" ? parseShanghaiPublication(row.publishTime) : undefined;
    if (String(row.typeId) !== "32063411" || !Number.isSafeInteger(id) || id <= 0 || title.length < 2 || title.length > 500 || !publication) return;
    const url = `https://lib.scu.edu.cn/engine2/d/${id}/${engineInstanceId}/0/${appId}?t=32063411&p=1`;
    const description = typeof row["4"]?.value === "string" ? load(`<div>${row["4"].value}</div>`).text() : "";
    const viewCount = Number(row.accessBaseNum);
    result.set(url, {
      title,
      url,
      published_at: publication.publishedAt,
      published_precision: publication.precision,
      fingerprint: createHash("sha256").update(url).digest("hex"),
      summary: summarizeBody(description),
      ...(Number.isSafeInteger(viewCount) && viewCount >= 0 ? { source_view_count: viewCount } : {}),
    });
  });
  if (!result.size) throw new Error("no_valid_notices");
  return [...result.values()].sort((a, b) => b.published_at.localeCompare(a.published_at));
}

export function parseServerSource(id: ServerSourceId, content: string): ServerNotice[] {
  const config = serverSourceConfig[id];
  if (config.kind === "detail-html") return parseDetailList(id, content);
  if (config.kind === "library-json") return parseLibraryJson(content);
  if (config.kind === "competition-json") return parseCompetitionJson(content);
  if (config.kind === "generic-html") return parseGenericHtml(id, content);
  return parseStrictHtml(id, content);
}

export function parseDetailList(id: ServerSourceId, html: string): ServerNotice[] {
  const config = serverSourceConfig[id];
  if (config.kind !== "detail-html") throw new Error("invalid_adapter");
  const $ = load(html);
  if (!$(config.row).length) throw new Error("list_structure_unrecognized");
  const include: Record<string, RegExp> = {
    press: /教材.*(?:领取|选购|订购|结清|缴费|退费)/,
    security: /进校|车辆.*办证|户籍|户口|交通管制|安全提醒|防诈骗/,
    archives: /档案.*(?:寄出|转递|接待|利用|查询)|毕业证.*翻译|学历证明/,
    "mental-health": /心理咨询|咨询服务|预约|招募|讲座/,
    finance: /(?:学生|学费|学杂费).*(?:缴费|收费|退费|票据)|(?:缴费|收费|退费|票据).*(?:学生|学费|学杂费)|(?:财务处|财务系统|财务.*门户).*(?:寒假|暑期|放假|关闭|停服|维护|访问|工作安排)/,
  };
  const notices = new Map<string, ServerNotice>();
  $(config.row).each((_, element) => {
    const anchor = $(element);
    const url = normalizeSameHostUrl(anchor.attr("href") ?? "", config.url, true);
    const title = (anchor.attr("title") || anchor.text()).replace(/\s+/g, " ").trim();
    if (!url || title.length < 8 || title.length > 500 || !include[id].test(title) || /采购|招标|比选|询价|询比价|成交|中标|维保/.test(title)) return;
    // No year is invented for lists that omit dates. Detail enrichment is
    // mandatory before these discovery records can be persisted.
    notices.set(url, { title, url, published_at: "", published_precision: "date", fingerprint: createHash("sha256").update(url).digest("hex") });
  });
  return [...notices.values()].slice(0, 30);
}

export function summarizeBody(text: string) {
  const clean = text.replace(/[\s\u00a0]+/g, " ").replace(/^(通知|公告)[：:]?/, "").trim();
  if (clean.length < 25) return undefined;
  const sentences = clean.split(/(?<=[。！？；])/).map((part) => part.trim()).filter((part) => part.length >= 18 && !/^(附件|联系人|联系电话|地址|邮编)/.test(part));
  let summary = sentences[0] ?? clean;
  for (let index = 1; summary.length < 60 && index < sentences.length; index += 1) summary += sentences[index];
  if (summary.length > 100) summary = `${summary.slice(0, 97).replace(/[，、：；\s]+$/g, "")}…`;
  return summary.length >= 25 ? summary : undefined;
}

export function parseVisibleViewCounter(html: string) {
  const dynamic = html.match(/_showDynClicks\(\s*["']wbnews["']\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/i);
  const withoutScripts = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ");
  const visibleText = load(withoutScripts).text().replace(/[\s\u00a0]+/g, " ");
  const inline = visibleText.match(/(?:浏览次数|访问量|阅读量)\s*[：:]?\s*[（([]?\s*(\d{1,12})/i);
  return {
    inline: inline ? Number(inline[1]) : undefined,
    owner: dynamic?.[1],
    clickId: dynamic?.[2],
  };
}

function parseShanghaiPublication(value: string): OfficialPublication | undefined {
  const match = value.trim().match(/^(20\d{2})[-年/.](\d{1,2})[-月/.](\d{1,2})日?(?:[ T]\s*(\d{1,2})[:：](\d{2})(?::(\d{2}))?)?/);
  if (!match) return undefined;
  const [, year, month, day, hour, minute, second] = match;
  const datePart = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  const hasTime = hour != null && minute != null;
  const timePart = hasTime ? `${hour.padStart(2, "0")}:${minute}:${second ?? "00"}` : "00:00:00";
  const parsed = new Date(`${datePart}T${timePart}+08:00`);
  if (!Number.isFinite(parsed.getTime()) || new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(parsed) !== datePart) return undefined;
  return { publishedAt: parsed.toISOString(), precision: hasTime ? "datetime" : "date" };
}

export function parseOfficialPublication(id: ServerSourceId, html: string): OfficialPublication | undefined {
  const $ = load(html);
  const metaValue = $("meta[name]").filter((_, element) => /^pubdate$/i.test($(element).attr("name") ?? "")).first().attr("content");
  if (metaValue) {
    const publication = parseShanghaiPublication(metaValue);
    if (publication) return publication;
  }
  if (id === "career") {
    const heading = $(".news-content-tit").first().text().replace(/[\s\u00a0]+/g, " ");
    const match = heading.match(/(?:日期|发布时间|发布日期)\s*[：:]\s*(20\d{2}[-年/.]\d{1,2}[-月/.]\d{1,2}日?)/);
    if (match) return parseShanghaiPublication(match[1]);
  }
  return undefined;
}

export function extractHtmlBody(html: string) {
  const $ = load(html);
  $("script,style,nav,header,footer,form.search-form,form[role='search'],.search-form,.nav,.header,.footer,.attachment,.attachments,.fj,.file-list,.breadcrumb,.position").remove();
  const selectors = ["#vsb_content", "[id^='vsb_content_']", "#mycontent", ".v_news_content", ".detail-content", ".detail-text", ".article-content", "article", ".TRS_Editor"];
  let root = $("__missing_content__");
  for (const selector of selectors) {
    const candidate = $(selector).filter((_, element) => $(element).text().replace(/[\s\u00a0]+/g, " ").trim().length >= 25).first();
    if (candidate.length) { root = candidate; break; }
  }
  if (!root.length) return "";
  root.find("script,style,.attachment,.attachments,.fj,.file-list").remove();
  return root.text()
    .replace(/<!--[^]*?-->/g, " ")
    .replace(/[\s\u00a0]+/g, " ")
    .replace(/20\s+(\d{2})/g, "20$1")
    .replace(/\s+([，。！？；：、])/g, "$1")
    .trim().slice(0, 12000);
}

async function fetchWithPolicy(url: string, expectedOrigin: string, expectedKind: "html" | "json") {
  let current = url;
  for (let redirects = 0; redirects <= 3; redirects += 1) {
    const response = await fetch(current, { cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(12_000), headers: { "User-Agent": "SCU24H-Public-Notice-Aggregator/2.0" } });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (!location) throw new Error("invalid_redirect");
      const target = new URL(location, current);
      if (target.origin !== expectedOrigin || target.username || target.password) throw new Error("blocked_redirect");
      current = target.href;
      continue;
    }
    const contentType = response.headers.get("content-type") ?? "";
    if (!response.ok || (expectedKind === "json" ? !contentType.includes("json") : !contentType.includes("text/html"))) {
      await response.body?.cancel();
      throw new Error(`source_http_${response.status}`);
    }
    const length = Number(response.headers.get("content-length") ?? 0);
    if (length > 1_500_000) { await response.body?.cancel(); throw new Error("source_too_large"); }
    const content = await response.text();
    if (content.length > 1_500_000) throw new Error("source_too_large");
    return content;
  }
  throw new Error("too_many_redirects");
}

async function fetchLibraryJson(listHtml: string) {
  const appId = Number(listHtml.match(/\bvar appId\s*=\s*(\d+)\s*;/)?.[1]);
  const engineInstanceId = Number(listHtml.match(/\bvar engineInstanceId\s*=\s*(\d+)\s*;/)?.[1]);
  const sign = listHtml.match(/\bvar sign\s*=\s*["']([a-f0-9]{32})["']\s*;/i)?.[1];
  if (appId !== 12172124 || !Number.isSafeInteger(engineInstanceId) || !sign) throw new Error("list_structure_unrecognized");
  const response = await fetch(`https://lib.scu.edu.cn/engine2/general/${appId}/type/more-datas`, {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(12_000),
    headers: {
      "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
      "User-Agent": "SCU24H-Public-Notice-Aggregator/2.0",
    },
    body: new URLSearchParams({
      engineInstanceId: String(engineInstanceId), sign, pageNum: "1", pageSize: "30", typeId: "32063411",
      topTypeId: "", sw: "", relId: "", startDate: "", endDate: "", typeDataSort: "-4", needViewNum: "false", letter: "",
    }),
  });
  const contentType = response.headers.get("content-type") ?? "";
  if (!response.ok || !contentType.includes("json")) { await response.body?.cancel(); throw new Error(`source_http_${response.status}`); }
  const raw = await response.text();
  if (raw.length > 1_500_000) throw new Error("source_too_large");
  let payload: Record<string, unknown>;
  try { payload = JSON.parse(raw) as Record<string, unknown>; } catch { throw new Error("invalid_json"); }
  return JSON.stringify({ ...payload, _scu24h: { appId, engineInstanceId } });
}

export async function fetchOfficialPublication(id: ServerSourceId, detailUrl: string) {
  const config = serverSourceConfig[id];
  if (config.kind === "competition-json") return undefined;
  const safeUrl = normalizeSameHostUrl(detailUrl, config.url);
  if (!safeUrl) throw new Error("invalid_detail_url");
  const html = await fetchWithPolicy(safeUrl, new URL(config.url).origin, "html");
  return parseOfficialPublication(id, html);
}

async function fetchVisibleViewCount(html: string, detailUrl: string) {
  const counter = parseVisibleViewCounter(html);
  if (Number.isSafeInteger(counter.inline) && counter.inline! >= 0) return counter.inline;
  if (!counter.owner || !counter.clickId) return undefined;
  const origin = new URL(detailUrl).origin;
  const url = `${origin}/system/resource/code/news/click/dynclicks.jsp?clickid=${encodeURIComponent(counter.clickId)}&owner=${encodeURIComponent(counter.owner)}&clicktype=wbnews`;
  try {
    const response = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000), headers: { "User-Agent": "SCU24H-Public-Notice-Aggregator/2.0" } });
    const value = (await response.text()).trim();
    if (!response.ok || !/^\d{1,12}$/.test(value)) return undefined;
    const count = Number(value);
    return Number.isSafeInteger(count) ? count : undefined;
  } catch { return undefined; }
}

function parseEventDate(line: string, publishedAt: string) {
  const full = line.match(/(20\d{2})[年/.\-](\d{1,2})[月/.\-](\d{1,2})日?/);
  const partial = line.match(/(?<!\d)(\d{1,2})月(\d{1,2})日/);
  if (!full && !partial) return null;
  const year = Number(full?.[1] ?? new Intl.DateTimeFormat("en", { timeZone: "Asia/Shanghai", year: "numeric" }).format(new Date(publishedAt)));
  const month = Number(full?.[2] ?? partial?.[1]);
  const day = Number(full?.[3] ?? partial?.[2]);
  const times = [...line.matchAll(/(?<!\d)(\d{1,2})[:：](\d{2})(?!\d)/g)].map((match) => [Number(match[1]), Number(match[2])] as const);
  const [startHour, startMinute] = times[0] ?? [0, 0];
  const [endHour, endMinute] = times[1] ?? [startHour, startMinute];
  const make = (hour: number, minute: number) => new Date(Date.UTC(year, month - 1, day, hour - 8, minute));
  const start = make(startHour, startMinute);
  const end = make(endHour, endMinute);
  if (!Number.isFinite(start.getTime()) || month < 1 || month > 12 || day < 1 || day > 31 || startHour > 23 || endHour > 23) return null;
  return { startAt: start.toISOString(), endAt: times.length > 1 ? end.toISOString() : undefined };
}

function normalizeOcrLine(line: string) {
  return line.replace(/[\u00a0\t]+/g, " ")
    .replace(/(?<=[\p{Script=Han}])\s+(?=[\p{Script=Han}])/gu, "")
    .replace(/\s*([年月日时分：:|｜,，。；;（）()【】\-–—])\s*/g, "$1")
    .replace(/\s+/g, " ").trim();
}

export function extractEventCandidatesFromOcr(text: string, notice: ServerNotice, imageUrl?: string): EventCandidate[] {
  const lines = text.split(/\r?\n/).map(normalizeOcrLine).filter((line) => line.length >= 2);
  const results = new Map<string, EventCandidate>();
  lines.forEach((line, index) => {
    const timing = parseEventDate(line, notice.published_at);
    if (!timing) return;
    const nearby = lines.slice(Math.max(0, index - 2), Math.min(lines.length, index + 4));
    const sameLineTitle = line.split(/20\d{2}年\d{1,2}月\d{1,2}日|(?<!\d)\d{1,2}月\d{1,2}日/)[0]
      .replace(/^[|｜\s]+|[|｜\s]+$/g, "").replace(/^[一二三四五六七八九十]+[、.．]\s*/, "").trim();
    const titleLine = (sameLineTitle.length >= 4 && sameLineTitle.length <= 140 ? sameLineTitle : undefined) ??
      [...lines.slice(Math.max(0, index - 3), index)].reverse()
        .find((value) => value.length >= 4 && value.length <= 120 && !/^(时间|地点|主办|承办|日期)[：:]?/.test(value) && !/20\d{2}年|\d{1,2}月\d{1,2}日/.test(value));
    if (!titleLine) return;
    const locationLine = nearby.find((value) => /(?:地点|校区|体育馆|运动场|报告厅|教室|会议室|活动中心|线上)[：:]?/.test(value));
    const organizerLine = nearby.find((value) => /(?:主办|承办|举办单位)[：:]?/.test(value));
    const explicitLocation = locationLine?.match(/(?:地点)[：:]?\s*([^|｜]{2,80})/)?.[1];
    const campusLocation = locationLine?.match(/((?:望江|江安|华西)校区[^|｜]{0,60})/)?.[1];
    const location = (explicitLocation ?? campusLocation)?.trim().slice(0, 500);
    const organizer = organizerLine?.replace(/^.*?(?:主办|承办|举办单位)[：:]?\s*/, "").slice(0, 300);
    const eventContext = nearby.join(" ");
    const eventType = /讲座|论坛|报告/.test(eventContext) ? "学术讲座" : /比赛|竞赛|运动/.test(eventContext) ? "体育比赛" : /演出|展演|音乐|文化/.test(eventContext) ? "文艺活动" : "校园活动";
    const confidence = Math.min(0.95, 0.58 + (location ? 0.14 : 0) + (organizer ? 0.08 : 0) + (timing.endAt ? 0.06 : 0));
    const campus = inferCampus(`${line} ${location ?? ""}`) as Campus[];
    const fingerprint = createHash("sha256").update([notice.url, titleLine, timing.startAt, location ?? ""].join("|")).digest("hex");
    results.set(fingerprint, {
      source_article_url: notice.url, source_article_title: notice.title, source_published_at: notice.published_at,
      source_image_url: imageUrl, raw_text: nearby.join("\n").slice(0, 20000), name: titleLine,
      event_start_at: timing.startAt, event_end_at: timing.endAt, location, campus, organizer,
      event_type: eventType, confidence, fingerprint,
    });
  });
  return [...results.values()];
}

async function recognizeCampusEventImages(html: string, notice: ServerNotice) {
  const $ = load(html);
  const imageUrls = $("#vsb_content img,.v_news_content img,.detail-content img")
    .toArray().flatMap((element) => {
      const src = $(element).attr("src");
      const url = src ? normalizeSameHostUrl(src, notice.url) : null;
      return url ? [url] : [];
    }).slice(0, 6);
  if (!imageUrls.length) return [];
  const require = createRequire(import.meta.url);
  const languagePackage = require("@tesseract.js-data/chi_sim") as { langPath: string; gzip: boolean };
  const { createWorker, OEM } = await import("tesseract.js");
  const fastLanguagePath = join(dirname(languagePackage.langPath), "4.0.0_best_int");
  const worker = await createWorker("chi_sim", OEM.LSTM_ONLY, { langPath: fastLanguagePath, gzip: true, cacheMethod: "readOnly" });
  const candidates: EventCandidate[] = [];
  try {
    for (const imageUrl of imageUrls) {
      const response = await fetch(imageUrl, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15_000), headers: { "User-Agent": "SCU24H-Public-Notice-Aggregator/2.0" } });
      const length = Number(response.headers.get("content-length") ?? 0);
      if (!response.ok || length > 5_000_000 || !/^image\//.test(response.headers.get("content-type") ?? "")) { await response.body?.cancel(); continue; }
      const image = Buffer.from(await response.arrayBuffer());
      if (image.length > 5_000_000) continue;
      const result = await worker.recognize(image);
      candidates.push(...extractEventCandidatesFromOcr(result.data.text, notice, imageUrl));
    }
  } finally {
    await worker.terminate();
  }
  return candidates;
}

export async function fetchServerSource(id: ServerSourceId) {
  const config = serverSourceConfig[id];
  const origin = new URL(config.url).origin;
  let lastCode = "source_unavailable";
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const content = await fetchWithPolicy(config.url, origin, config.kind === "competition-json" ? "json" : "html");
      return config.kind === "library-json" ? await fetchLibraryJson(content) : content;
    }
    catch (error) {
      lastCode = error instanceof DOMException && error.name === "TimeoutError" ? "source_timeout" : error instanceof Error && /^[a-z_]+(?:\d+)?$/.test(error.message) ? error.message : "source_unavailable";
      // An access restriction cannot be resolved by immediately repeating the
      // same request. Timeout and rate-limit responses remain retryable.
      if (/^source_http_4\d{2}$/.test(lastCode) && lastCode !== "source_http_408" && lastCode !== "source_http_429") break;
    }
  }
  throw new Error(lastCode);
}

async function enrichNotice(id: ServerSourceId, notice: ServerNotice, recognizeEvents = false) {
  let effectiveNotice = notice;
  try {
    let body = "";
    let sourceViewCount: number | undefined;
    let eventCandidates: EventCandidate[] = [];
    if (id === "competition") {
      const competitionId = new URL(notice.url).searchParams.get("competitionId");
      if (!competitionId) return { notice, eventCandidates: [] };
      const raw = await fetchWithPolicy(`https://xkjs.scu.edu.cn/prod-api/home/notice/detail?competitionId=${encodeURIComponent(competitionId)}`, "https://xkjs.scu.edu.cn", "json");
      const detail = JSON.parse(raw) as { data?: { competitionDesc?: string; enrollRequire?: string; enrollEnd?: number; viewCount?: number; clickCount?: number; readCount?: number } };
      body = extractHtmlBody(`${detail.data?.competitionDesc ?? ""}${detail.data?.enrollRequire ?? ""}`);
      const apiCount = detail.data?.viewCount ?? detail.data?.clickCount ?? detail.data?.readCount;
      if (Number.isSafeInteger(apiCount) && apiCount! >= 0) sourceViewCount = apiCount;
      if (detail.data?.enrollEnd) {
        const end = new Date(detail.data.enrollEnd * 1000);
        if (Number.isFinite(end.getTime())) body += ` 报名截止时间 ${new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", year: "numeric", month: "numeric", day: "numeric" }).format(end)}`;
      }
    } else {
      const detailHtml = await fetchWithPolicy(notice.url, new URL(notice.url).origin, "html");
      const officialPublication = parseOfficialPublication(id, detailHtml);
      if (officialPublication) effectiveNotice = { ...notice, published_at: officialPublication.publishedAt, published_precision: officialPublication.precision };
      else if (!(id === "library-feed" || (id === "kyy" && new URL(notice.url).pathname === "/kypt-xq.jsp"))) throw new Error("publication_unavailable");
      body = extractHtmlBody(detailHtml);
      const normalizedTitle = notice.title.replace(/[\s\u00a0]+/g, " ").trim();
      if (body.startsWith(normalizedTitle)) body = body.slice(normalizedTitle.length).trim();
      sourceViewCount = await fetchVisibleViewCount(detailHtml, notice.url);
      if (id === "campus-events" && recognizeEvents) eventCandidates = await recognizeCampusEventImages(detailHtml, effectiveNotice);
    }
    const deadline = extractDeadline(body, effectiveNotice.published_at);
    const config = serverSourceConfig[id];
    const category = classifyPost(effectiveNotice.title, config.defaultCategory);
    const audience = inferAudience(`${effectiveNotice.title} ${body.slice(0, 1000)}`, config.defaultAudience);
    const campus = inferCampus(`${effectiveNotice.title} ${body.slice(0, 1500)}`) as Campus[];
    const bodySummary = summarizeBody(body);
    const eventRange = id === "campus-events" ? effectiveNotice.title.match(/（([^）]+)）/)?.[1] : undefined;
    const summary = bodySummary ?? effectiveNotice.summary ?? (eventRange ? `本期汇总${eventRange}校内学术讲座与校园文化活动，具体场次、时间和地点请查看官网海报。` : undefined);
    const titleTopics = inferTopics(effectiveNotice.title);
    const topics = titleTopics;
    return {
      notice: { ...effectiveNotice, category, audience, campus, topics, content_kind: "notice" as const, summary,
        ...(sourceViewCount == null ? {} : { source_view_count: sourceViewCount }),
        ...(deadline ? { deadline_at: deadline.deadlineAt, deadline_text: deadline.deadlineText, deadline_confidence: deadline.confidence } : {}) },
      eventCandidates,
    };
  } catch (error) {
    // A transient detail-page failure must never replace an already stored
    // minute-level publication time with the less precise list-page date.
    if (id !== "competition" && effectiveNotice === notice && !(id === "library-feed" || (id === "kyy" && new URL(notice.url).pathname === "/kypt-xq.jsp"))) throw error;
    const config = serverSourceConfig[id];
    return { notice: { ...effectiveNotice, category: config.defaultCategory, audience: config.defaultAudience, campus: ["all"] as Campus[], topics: inferTopics(effectiveNotice.title), content_kind: "notice" as const }, eventCandidates: [] };
  }
}

async function enrichNotices(id: ServerSourceId, notices: ServerNotice[]) {
  const enriched: ServerNotice[] = [];
  const eventCandidates: EventCandidate[] = [];
  for (let index = 0; index < notices.length; index += 1) {
    const result = await enrichNotice(id, notices[index], id === "campus-events" && index === 0);
    enriched.push(result.notice);
    eventCandidates.push(...result.eventCandidates);
  }
  return { notices: enriched, eventCandidates };
}

async function rpc(url: string, key: string, name: string, args: Record<string, unknown>) {
  const headers: Record<string, string> = { apikey: key, "Content-Type": "application/json" };
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  const response = await fetch(`${url}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(args), signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`database_${response.status}`);
  return response.json();
}

export { rpc as callCrawlerRpc };

export async function crawlServerSource(id: ServerSourceId) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("server_configuration_missing");
  const token = await rpc(url, key, "acquire_crawl", { p_source_id: id });
  if (!token) return { status: "skipped" as const, count: 0 };
  try {
    const enriched = await enrichNotices(id, parseServerSource(id, await fetchServerSource(id)));
    await rpc(url, key, "finish_crawl_v2", { p_source_id: id, p_token: token, p_posts: enriched.notices, p_publish: true });
    if (enriched.eventCandidates.length) await rpc(url, key, "ingest_event_candidates", { p_source_id: id, p_candidates: enriched.eventCandidates });
    return { status: "success" as const, count: enriched.notices.length, eventCandidateCount: enriched.eventCandidates.length };
  } catch (error) {
    const code = error instanceof Error && /^[a-z_]+(?:\d+)?$/.test(error.message) ? error.message : "crawl_failed";
    await rpc(url, key, "finish_crawl_v2", { p_source_id: id, p_token: token, p_posts: [], p_error: code });
    console.error(JSON.stringify({ source: id, status: "failed", code }));
    throw new Error(code);
  }
}
