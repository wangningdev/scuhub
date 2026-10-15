export interface DeadlineCandidate { deadlineAt: string; deadlineText: string; confidence: number; }

const day = 86_400_000;
const shanghaiOffset = 8 * 3_600_000;
const datePattern = /(?<!\d)(?:(20\d{2})[年/.-])?(\d{1,2})[月/.-](\d{1,2})(?:日|号)?(?:\s*[（(](?:周|星期)[一二三四五六日天][）)])?(?:\s*(凌晨|早上|上午|中午|下午|晚上|晚))?(?:\s*(\d{1,2})(?:(?:[:：](\d{1,2})(?:[:：](\d{1,2}))?)|(?:点|时)(?:(\d{1,2})分?)?))?/g;

function parseDate(match: RegExpMatchArray, publishedAt: number, inheritedYear?: number, inheritedMonth?: number, allowPast = false) {
  // Short numeric dates are ambiguous; yearless dates must use Chinese month notation.
  if (!match[1] && !match[0].includes("月")) return null;
  const published = new Date(publishedAt + shanghaiOffset);
  let year = Number(match[1] ?? inheritedYear ?? published.getUTCFullYear());
  const month = Number(match[2]);
  const date = Number(match[3]);
  if (!match[1] && ((inheritedMonth === 12 && month === 1) || (!inheritedYear && published.getUTCMonth() === 11 && month === 1))) year += 1;
  const dayPart = match[4];
  let hour = Number(match[5] ?? 23);
  const minute = Number(match[6] ?? match[8] ?? (match[5] ? 0 : 59));
  const second = Number(match[7] ?? (match[5] ? 0 : 59));
  if (dayPart && !match[5]) return null;
  if (dayPart && /下午|晚上|晚/.test(dayPart) && hour < 12) hour += 12;
  if (dayPart === "中午" && hour < 11) hour += 12;
  if (dayPart === "凌晨" && hour === 12) hour = 0;
  const calendar = new Date(Date.UTC(year, month - 1, date));
  if (month < 1 || month > 12 || date < 1 || calendar.getUTCMonth() !== month - 1 || calendar.getUTCDate() !== date || hour > 24 || minute > 59 || second > 59 || (hour === 24 && (minute !== 0 || second !== 0))) return null;
  const timestamp = Date.UTC(year, month - 1, date, hour - 8, minute, second);
  const publishedDay = Math.floor((publishedAt + shanghaiOffset) / day);
  if ((!allowPast && Math.floor((timestamp + shanghaiOffset) / day) < publishedDay) || timestamp > publishedAt + 370 * day) return null;
  return { timestamp, year, month };
}

/** Use an explicit cutoff or the end of an application window, never its start. */
export function extractDeadline(text: string, publishedAt: string): DeadlineCandidate | null {
  const publication = Date.parse(publishedAt);
  if (!Number.isFinite(publication)) return null;
  const clean = text.normalize("NFKC").replace(/[\s\u00a0]+/g, " ");
  const keywords = /截止(?:日期|时间)?|截至|最迟|(?:报名|申请|申报|提交|报送)(?:时间|期限)/g;
  const dates = [...clean.matchAll(datePattern)];
  for (const keyword of clean.matchAll(keywords)) {
    const start = keyword.index!;
    const prefix = clean.slice(Math.max(0, start - 30), start);
    // Age, employment and historical statistics do not describe an application cutoff.
    if (/(?:年龄|出生|年满|聘期|任期|合同期限|工作期限|统计)[^。；;]{0,20}$/.test(prefix)) continue;
    const end = start + keyword[0].length;
    const after = dates.find((date) => date.index! >= end && date.index! - end <= 35 && !/[。；;]/.test(clean.slice(end, date.index)));
    const before = dates.findLast((date) => date.index! + date[0].length <= start && /^(?:\s|前|之前|以前|为止|止|报名)*$/.test(clean.slice(date.index! + date[0].length, start)));
    // For “10月15日截止”, do not accidentally take a later date in the next clause.
    let selected = before ?? after;
    if (!selected) continue;
    const gap = clean.slice(end, selected.index);
    if (!before && /^后|之后|届时|年龄|出生|评审|公示|去年|前年|往年/.test(gap)) continue;
    let parsed = parseDate(selected, publication, undefined, undefined, true);
    if (!parsed) continue;
    const next = dates.find((date) => date.index! >= selected!.index! + selected![0].length);
    const range = next && /^\s*(?:至|到|[-—–~～]+)\s*$/.test(clean.slice(selected.index! + selected[0].length, next.index));
    if (range) {
      const last = parseDate(next, publication, parsed.year, parsed.month);
      if (!last || last.timestamp < parsed.timestamp) continue;
      selected = next;
      parsed = last;
    } else if (!parseDate(selected, publication)) continue;
    else if (!/截止|截至|最迟/.test(keyword[0]) && !before) {
      const trailing = clean.slice(selected.index! + selected[0].length, selected.index! + selected[0].length + 8);
      if (!/至|到|截止|截至/.test(gap) && !/^\s*(?:点)?(?:前|止|结束)/.test(trailing)) continue;
    }
    const contextStart = Math.max(0, Math.min(start, selected.index!) - 25);
    const contextEnd = Math.min(clean.length, Math.max(end, selected.index! + selected[0].length) + 35);
    return { deadlineAt: new Date(parsed.timestamp).toISOString(), deadlineText: clean.slice(contextStart, contextEnd), confidence: 0.95 };
  }
  // “请于10月15日18时前提交申请” is also an explicit submission deadline.
  for (const date of dates) {
    const trailing = clean.slice(date.index! + date[0].length, date.index! + date[0].length + 30);
    if (!/^\s*(?:之前|以前|前)[^。；;]{0,10}(?:提交|报送|报名|申请|申报|发送)/.test(trailing)) continue;
    const parsed = parseDate(date, publication);
    if (parsed) return { deadlineAt: new Date(parsed.timestamp).toISOString(), deadlineText: clean.slice(Math.max(0, date.index! - 20), date.index! + date[0].length + 35), confidence: 0.95 };
  }
  return null;
}
