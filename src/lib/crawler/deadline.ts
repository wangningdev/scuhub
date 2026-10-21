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
export function extractDeadline(text: string, publishedAt: string, title = ""): DeadlineCandidate | null {
  const publication = Date.parse(publishedAt);
  if (!Number.isFinite(publication)) return null;
  // These processes address staff or suppliers, rather than a student's next action.
  if (!/学生|本科生|研究生|博士生|硕士生|参赛团队/.test(title) && /教学改革|教改|教师|师资|课程建设|课程建|课程思政|高阶课程|中心建设|实验室建设|基地建设|项目验收|应用场景案例|职务评聘|职称|项目结题|资金项目|研究计划项目|产学研创新基金|采购|比选|项目申报指南/.test(title)) return null;
  const clean = text.normalize("NFKC").replace(/[\s\u00a0]+/g, " ");
  const keywords = /截止(?:日期|时间)?|截至|最迟|(?:报名|申请|申报|提交|报送)(?:时间|期限)/g;
  const dates = [...clean.matchAll(datePattern)];
  const candidates: (DeadlineCandidate & { student: boolean; timestamp: number; index: number })[] = [];
  function addCandidate(date: RegExpMatchArray, parsed: { timestamp: number }, start: number, end: number) {
    const dateStart = date.index!;
    const dateEnd = dateStart + date[0].length;
    const left = clean.slice(Math.max(0, dateStart - 170), dateStart);
    const right = clean.slice(dateEnd, dateEnd + 170);
    // A section or sentence about a later review must not become the subject of
    // an earlier student submission. Preserve Chinese numbering as a boundary.
    const before = left.split(/[。；;]|[（(][一二三四五六七八九十]+[）)]/).at(-1)!;
    const after = right.split(/[。；;]|[（(][一二三四五六七八九十]+[）)]/)[0];
    const clause = `${before}${date[0]}${after}`;
    if (/(?:公示(?:期|时间)|评审阶段|院级评审|校级评审|学院初审|出生|年龄|年满|聘期|任期|合同期限|统计截至|待遇有效期|保险有效期)/.test(clause)) return;
    const institutionBefore = /(?:各(?:二级|教学|开课)?(?:学院|院系|单位|部门|高校)|学院|学校|项目主持单位|申报单位|推荐单位|院级管理员|学院管理员|学校管理员|各学院负责老师|辅导员)(?:[（(][^）)]{0,12}[）)])?(?:务必|必须|应当|应|须|需|可|负责|于|在|将|汇总|统一|组织|报送|提交|审核|上报)[^。；;]{0,110}$/.test(before)
      || /(?:学院|学校|单位)(?:审核|评审|初审|汇总|报送|推荐)(?:截止|时间|期限)/.test(before);
    const institutionAfter = /^(?:[^。；;]{0,40})(?:以学院为单位|以单位为单位|统一报送|汇总表|推荐函|推荐结果公示)/.test(after);
    if (institutionBefore || institutionAfter) return;
    if (/^\s*(?:之前|以前|前|止)?\s*[,，:：]?\s*(?:请|由)?各(?:二级|教学|开课)?(?:学院|院系|单位|部门|高校)/.test(after)) return;
    if (/材料报送|报送截止/.test(before) && /汇总表|推荐名单|推荐结果|学院.*盖章/.test(right)) return;
    // Account preparation and an earlier fee-subsidy window are not the final
    // registration cutoff when the notice explicitly allows later registration.
    if (/^\s*(?:以前|之前|前)?\s*(?:注册通行证|核对个人信息)/.test(after)
      || (/之后报名|此后.*报名|自行承担报名费/.test(right) && /支付|参赛费|择优选拔/.test(after))) return;
    const student = /学生申请|个人申请|作品征集|参赛报名/.test(before)
      || /(?:学生|同学|报名者|参赛者|参赛团队|报名的团队|个人)[^。；;]{0,65}(?:于|在|申请|提交|报送|报名|缴费|上传|填报|上交)/.test(before)
      || /(?:报送作品|提交作品|投稿|完成报名|注册报名|缴费|提交申请)/.test(after);
    const contextStart = Math.max(0, Math.min(start, dateStart) - 45);
    const contextEnd = Math.min(clean.length, Math.max(end, dateEnd) + 85);
    candidates.push({ deadlineAt: new Date(parsed.timestamp).toISOString(), deadlineText: clean.slice(contextStart, contextEnd), confidence: 0.95, student, timestamp: parsed.timestamp, index: dateStart });
  }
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
    addCandidate(selected, parsed, start, end);
  }
  // “请于10月15日18时前提交申请” is also an explicit submission deadline.
  for (const date of dates) {
    const trailing = clean.slice(date.index! + date[0].length, date.index! + date[0].length + 200);
    if (!/^\s*(?:点)?(?:之前|以前|前)[^。；;]{0,160}(?:提交|报送|报名|申请|申报|发送|上传|上交|填报|缴费|完成注册)/.test(trailing)) continue;
    const parsed = parseDate(date, publication);
    if (parsed) addCandidate(date, parsed, date.index!, date.index! + date[0].length);
  }
  const selected = candidates.sort((a, b) => Number(b.student) - Number(a.student) || a.timestamp - b.timestamp || a.index - b.index)[0];
  return selected ? { deadlineAt: selected.deadlineAt, deadlineText: selected.deadlineText, confidence: selected.confidence } : null;
}
