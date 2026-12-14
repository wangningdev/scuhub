import { createHash } from "node:crypto";
import { inferCampus } from "./classify";
import type { EventCandidate, ServerNotice } from "../server-crawler";
import type { Campus } from "@/types";

export function isCampusEventPreview(title: string) {
  return /(?:学术讲座|校园).*活动.{0,12}预告|^[【[]?活动预告/.test(title.trim());
}

const dates = /(?<!\d)(?:(20\d{2})[年/.\-])?(\d{1,2})[月/.\-](\d{1,2})(?:日|号)?/g;

function eventTiming(line: string, publication: string) {
  const matches = [...line.matchAll(dates)];
  if (!matches.length || !Number.isFinite(Date.parse(publication))) return null;
  const first = matches[0];
  const next = matches[1];
  const range = next && /^\s*[-—–~～至到]+\s*$/.test(line.slice(first.index! + first[0].length, next.index));
  const year = Number(first[1] ?? new Date(Date.parse(publication) + 28_800_000).getUTCFullYear());
  const month = Number(first[2]);
  const date = Number(first[3]);
  const endYear = range ? Number(next[1] ?? (month === 12 && Number(next[2]) === 1 ? year + 1 : year)) : year;
  const endMonth = range ? Number(next[2]) : month;
  const endDate = range ? Number(next[3]) : date;
  const times = [...line.matchAll(/(?<!\d)(\d{1,2})[:：](\d{2})(?!\d)/g)];
  if (!times.length && !range) return null;
  const calendarValid = (y: number, m: number, d: number) => {
    const value = new Date(Date.UTC(y, m - 1, d));
    return m >= 1 && m <= 12 && d >= 1 && value.getUTCMonth() === m - 1 && value.getUTCDate() === d;
  };
  if (!calendarValid(year, month, date) || !calendarValid(endYear, endMonth, endDate)) return null;
  if (times.some((time) => Number(time[1]) > 23 || Number(time[2]) > 59)) return null;
  const start = Date.UTC(year, month - 1, date, Number(times[0]?.[1] ?? 0) - 8, Number(times[0]?.[2] ?? 0));
  const finish = range || times.length > 1 ? Date.UTC(endYear, endMonth - 1, endDate, Number(times[1]?.[1] ?? (range ? 23 : times[0]?.[1])) - 8, Number(times[1]?.[2] ?? (range ? 59 : times[0]?.[2])), range && times.length < 2 ? 59 : 0) : undefined;
  if (finish != null && finish < start) return null;
  if (start > Date.parse(publication) + 370 * 86_400_000) return null;
  return { startAt: new Date(start).toISOString(), endAt: finish != null ? new Date(finish).toISOString() : undefined };
}

function normalizeLine(line: string) {
  return line.normalize("NFKC").replace(/[\u00a0\t]+/g, " ")
    .replace(/(?<=[\p{Script=Han}])\s+(?=[\p{Script=Han}])/gu, "")
    .replace(/\s*([年月日时分：:|｜,，。；;（）()【】\-–—])\s*/g, "$1")
    .replace(/\s+/g, " ").trim();
}

export function meaningfulEventName(value: string) {
  const compact = value.normalize("NFKC").replace(/\s+/g, "");
  if (value.length < 4 || value.length > 140 || /^(?:[一二三四五六七八九十]+[、.．]?)?(?:校园文化活动|学术讲座论坛|学术讲座|活动预告|时间|地点|主办|日期)[:：]?$/.test(compact)) return false;
  if (/周[一二三四五六日天].*(?:闭馆|开放)|正常开放/.test(compact)) return false;
  if (/(?:博物馆|图书馆)[负\d]+层|临展\d+厅/.test(compact)) return false;
  if (/20\d{2}年\d{1,2}月|\d{1,2}月\d{1,2}|^(?:时间|地点|主办|承办|日期)[：:]/.test(value)) return false;
  if (/^(?:and|or|of)\b/i.test(value)) return false;
  const chinese = value.match(/\p{Script=Han}/gu)?.length ?? 0;
  const englishWords = value.match(/[A-Za-z]{3,}/g) ?? [];
  return chinese >= 6 || (chinese >= 4 && /讲座|比赛|展览|演出|音乐会|分享会/.test(value)) || englishWords.filter((word) => /[a-z]{3,}/.test(word)).length >= 3;
}

/** Extract only named events with a real time or an explicit calendar date range. */
export function extractEventCandidatesFromOcr(text: string, notice: ServerNotice, imageUrl?: string): EventCandidate[] {
  const lines = text.split(/\r?\n/).map(normalizeLine).filter((line) => line.length >= 2);
  const results = new Map<string, EventCandidate>();
  lines.forEach((line, index) => {
    if (!/\d{1,2}月\d{1,2}|20\d{2}[/.-]\d{1,2}/.test(line)) return;
    const following: string[] = [];
    for (const next of lines.slice(index + 1, index + 4)) {
      if (/\d{1,2}月\d{1,2}|20\d{2}[/.-]\d{1,2}/.test(next)) break;
      following.push(next);
    }
    const timing = eventTiming([line, ...following].join(" "), notice.published_at);
    if (!timing) return;
    const cleanName = (value: string) => value.split(/20\d{2}年\d{1,2}月\d{1,2}日?|(?<!\d)\d{1,2}月\d{1,2}日?|日?\d{1,2}[:：]\d{2}/)[0].replace(/^[|｜\s]+|[|｜\s]+$/g, "").replace(/^[一二三四五六七八九十]+[、.．]\s*/, "").trim();
    const sameLine = cleanName(line);
    const lineDates = [...line.matchAll(dates)];
    const noticeDates = [...notice.title.matchAll(dates)];
    if (!meaningfulEventName(sameLine) && lineDates.length >= 2 && noticeDates.length >= 2 && lineDates.slice(0, 2).every((date, position) => date[2] === noticeDates[position][2] && date[3] === noticeDates[position][3])) return;
    const prior = [...lines.slice(Math.max(0, index - 2), index)].reverse().map(cleanName).find(meaningfulEventName);
    const after = following.map(cleanName).find((value) => meaningfulEventName(value) && /展|讲座|论坛|比赛|音乐|观影|大赛|活动|讲堂/.test(value));
    const name = meaningfulEventName(sameLine) ? sameLine : after ?? prior;
    if (!name) return;
    const nearby = [line, ...following];
    const locationLine = nearby.find((value) => /地点|校区|体育馆|运动场|报告厅|教室|会议室|活动中心|博物馆|线上/.test(value));
    const explicit = locationLine?.match(/地点[：:]?\s*([^|｜]{2,100})/)?.[1];
    const campus = locationLine?.match(/((?:望江|江安|华西)校区[^|｜]{0,70})/)?.[1];
    const rawLocation = (explicit ?? campus)?.replace(/[()]/g, "").trim();
    const location = (rawLocation?.match(/^.*?(?:会议室|报告厅|教室|展厅|\d+室)/)?.[0] ?? rawLocation?.match(/^.*?(?:博物馆|图书馆|体育馆|运动场|广场|活动中心)/)?.[0] ?? rawLocation)?.slice(0, 500);
    const organizerLine = nearby.find((value) => /主办|承办|举办单位/.test(value));
    const organizer = organizerLine?.replace(/^.*?(?:主办|承办|举办单位)[：:]?\s*/, "").slice(0, 300);
    const eventType = /观影|展|演出|音乐|文化/.test(name) ? "文艺活动" : /比赛|竞赛|运动|健身/.test(name) ? "体育比赛" : "学术讲座";
    const confidence = Math.min(0.95, 0.58 + (location ? 0.14 : 0) + (organizer ? 0.08 : 0) + (timing.endAt ? 0.06 : 0));
    const fingerprint = createHash("sha256").update([notice.url, name, timing.startAt, location ?? ""].join("|")).digest("hex");
    results.set(fingerprint, { source_article_url: notice.url, source_article_title: notice.title, source_published_at: notice.published_at,
      source_image_url: imageUrl, raw_text: [name, ...nearby].join("\n").slice(0, 20000), name,
      event_start_at: timing.startAt, event_end_at: timing.endAt, location, campus: inferCampus(`${line} ${location ?? ""}`) as Campus[], organizer, event_type: eventType, confidence, fingerprint });
  });
  return [...results.values()];
}
