import type { Post } from "@/types";
import { daysUntil } from "@/lib/frontend";
import { compareStudentSources } from "@/lib/source-priority";
import { primaryTopics } from "@/lib/taxonomy";

export interface FeaturedPost { post: Post; reason: string; score: number; }
const day = 86_400_000;
const shanghaiOffset = 8 * 3_600_000;
const featureLimit = 24;
const serviceSources = new Set(["security", "archives", "logistics"]);
const administrativeNotice = /采购|招标|教学改革|教改|导师遴选|岗位聘任|教职工(?:年度|岗位)?考核/;
const staffAudience = /教职工|师资/;
const staffHiring = /人事招聘|师资(?:招聘|引进)|内部(?:岗位)?竞聘|(?:招聘|自聘|招录|选聘)[^，。；]{0,10}(?:工作人员|值班员|教职工|教师)|(?:工作人员|值班员|教职工|教师)[^，。；]{0,8}(?:招聘|竞聘|选聘)/;
const studentAudience = /学生(?!宿舍管理(?:服务)?中心|工作部)|新生|毕业生|研究生(?!工作部)|本科生|硕士生|博士生|在校生|同学/;
const studentProcedure = /办理|报名|申请|登记|确认|提交|领取|缴费|查验|转递|调档|入住|退宿|选拔|申报/;
const urgentCampusService = /停水|停电|断水|断电|(?:供水|供电|校园网).*(?:暂停|维护|中断)|(?:校车|食堂).*(?:调整|停运|停供)|安全预警|紧急疏散|极端天气|(?:校园|校区|校门).*(?:交通管制|临时封闭|临时关闭)/;
const departmentReport = /演练|工作会议|经验交流|圆满|顺利(?:开展|举行|完成)|已完成/;
const seasonalService = /缴费|学费|学杂费|退费|医保|医疗保险|参保|体检|疫苗|教材.*(?:领用|领取|选购|订购|征订|发放|结清|补领)/;

const studentRole = "(?:大学生|本科生|硕士研究生|博士研究生|研究生|硕士生|博士生|学生|在校生|同学|师生)";
const studentGroup = `(?:(?:四川大学|我校|本校|全校|符合条件的|非全日制|全日制|在校|在读)\\s*)*${studentRole}(?:本人|团队|个人)?`;
const graduateJobGroup = "(?:(?:四川大学|我校|本校|20\\d{2}届|全日制|应届|普通高校|高校|大学)\\s*)*(?:毕业生|应届生)";
const jobAudience = `(?:${studentGroup}|${graduateJobGroup})`;
const recruitment = /招聘|招募|招录|选聘/;
const studentJobNotice = /双选会|宣讲会|校园招聘|选调生|勤工助学|实习实训|招聘实习生|(?:学生(?:兼职|助理)|实习生)(?:岗位)?(?:招聘|招募|招录|选聘)/;
const studentJobApplicant = new RegExp(
  `(?:面向|仅限|限于|招聘|招募|招录|选聘)\\s*${jobAudience}(?=$|[，。；,;]|(?:公开)?(?:招聘|招募|招录|选聘)|兼职|助理|实习|志愿者|的?(?:通知|公告|启事))`,
);
const studentJobEligibility = new RegExp(
  `(?:招聘|招募|招录|选聘)(?:面向|仅限|限于|(?:对象|范围)(?:为|是|[:：]))\\s*${jobAudience}(?=$|[，。；,;])`,
);

const applicationAction = "申报|申请|报名|参赛";
const researchCall = /申报|申请|报名|参赛|选拔|征集|竞赛|大赛/;
const researchResults = /获奖|结果公示|名单公示|圆满结束|工作总结/;
const eligibilityVerb = "(?:原则上)?(?:(?:须|需|必须|应当|应)?(?:为|是)|仅限|只限|限于|包括|[:：])";
const staffRole = "(?:(?:四川大学|我校|本校|校内|在岗|在编|在职|正式|青年|同行|专任|全职|高校)\\s*)*(?:教师|教职工|导师|工作人员|职工|员工|科研人员|博士后)";
const groupSeparator = "以及|或者|[、和及与或]";
const studentWithOtherApplicants = `${studentRole}(?:本人|团队|个人)?(?:\\s*(?:${groupSeparator})\\s*(?:${studentGroup}|${staffRole}))*`;
const namedApplicants = new RegExp(`(?:${applicationAction})(?:对象|主体|人员|人|者)\\s*${eligibilityVerb}\\s*(.+)$`);
const projectAudience = /(?:^|(?:本|该)(?:项目|课题|计划|专项|基金|赛事|竞赛|大赛|次(?:申报|报名|竞赛|大赛)))\s*面向\s*(.+)$/;
const restrictedAudience = /(?<![不非])(?:仅|只)(?:接受|面向)\s*(.+)$/;
const restrictedResearchAudience = new RegExp(
  `^\\s*(?:(?:本|该|本次|该次)?(?:(?:项目|课题|计划|专项|基金|赛事|竞赛|大赛)(?:\\s*(?:的\\s*)?(?:${applicationAction}))?|${applicationAction})\\s*)?(?:仅|只)(?:接受|面向)\\s*(.+)$`,
);
const openApplication = new RegExp(`(?:面向|限于)\\s*(.+?)\\s*(?:开放|接受)(?:${applicationAction})`);
const projectLeads = new RegExp(`(?:负责人|主持人|牵头人)\\s*(?:${eligibilityVerb}|(?:须|应|必须)?由)\\s*(.+)$`);
const explicitStudentApplication = new RegExp(
  `${studentWithOtherApplicants}\\s*(?:均可|也可|可以|可|应|须|需)\\s*(?:直接|自主|独立)?(?:提交|递交)?(?:${applicationAction})(?!(?:参加)?(?:暑期)?(?:培训|培养|辅导))`,
);
const studentApplicationTitle = new RegExp(`${studentWithOtherApplicants}\\s*(?:${applicationAction})(?!(?:参加)?(?:暑期)?(?:培训|培养|辅导))`);
const studentResearchProgram = new RegExp(`${studentRole}(?:科研创新|学术创新|科研训练|创新训练|创新实践|创新创业|基础研究)`);
const studentCompetition = new RegExp(`${studentRole}(?!培养|教育管理|辅导员|工作部|导师)[^，。；]{0,12}(?:竞赛|大赛|比赛|校赛|挑战杯)`);
const applicantGroupEnding = `\\s*(?:(?:均可|可|开放)?(?:${applicationAction}|参加))?\\s*$`;
const eligibleStudentGroup = new RegExp(`^\\s*${studentGroup}${applicantGroupEnding}`);
const eligibleStaffGroup = new RegExp(`^\\s*${staffRole}${applicantGroupEnding}`);
const explicitStudentParticipation = new RegExp(`${studentWithOtherApplicants}\\s*(?:也可|均可|可以|可)(?:参加|报名)`);
const staffGroup = new RegExp(`^${staffRole}`);
const applicantGroupSeparator = new RegExp(groupSeparator);
const clauseSeparator = /[。！？；;!?，,\n]+/;

function includesStudentApplicants(group: string) {
  return group.split(applicantGroupSeparator).some((part) => eligibleStudentGroup.test(part));
}

function isApplicantGroup(group: string) {
  return group.split(applicantGroupSeparator).every((part) => eligibleStudentGroup.test(part) || eligibleStaffGroup.test(part));
}

function restrictedApplicants(clauses: string[], restriction = restrictedAudience) {
  return clauses.flatMap((clause) => clause.match(restriction)?.[1] ?? []).filter(isApplicantGroup);
}

function isStaffOnly(group: string) {
  return staffGroup.test(group) && !includesStudentApplicants(group);
}

function isStudentResearchOpportunity({ title, summary }: Pick<Post, "title" | "summary">) {
  if (researchResults.test(title)) return false;

  // Check each eligibility clause on its own. The crawler's audience defaults
  // to graduate, and training participants may not be eligible applicants.
  const titleClauses = title.split(clauseSeparator);
  const clauses = [...titleClauses, ...(summary ?? "").split(clauseSeparator)];
  const restricted = restrictedApplicants(clauses, restrictedResearchAudience);
  if (restricted.some((group) => includesStudentApplicants(group) && (researchCall.test(title) || researchCall.test(group)))) return true;
  if (restricted.some(isStaffOnly)) return false;
  const declaredApplicants = clauses.flatMap((clause) => clause.match(namedApplicants)?.[1] ?? []);
  if (declaredApplicants.some(includesStudentApplicants)) return true;
  if (declaredApplicants.some(isStaffOnly)) return false;
  if (clauses.some((clause) => explicitStudentApplication.test(clause))) return true;
  if (clauses.some((clause) => isStaffOnly(clause.match(projectLeads)?.[1] ?? ""))) return false;

  return clauses.some((clause) => includesStudentApplicants(clause.match(openApplication)?.[1] ?? ""))
    || (researchCall.test(title) && clauses.some((clause) => {
      const group = clause.match(projectAudience)?.[1] ?? "";
      return isApplicantGroup(group) && includesStudentApplicants(group);
    }))
    || titleClauses.some((clause) => studentApplicationTitle.test(clause) || (researchCall.test(clause) && studentResearchProgram.test(clause)))
    || (primaryTopics(title)[0] === "学科竞赛" && studentCompetition.test(title));
}

function studentNoticeKind(post: Post, actionable: boolean) {
  const { sourceId, title, summary } = post;
  if (administrativeNotice.test(title)) return null;
  if (sourceId === "kyy") return isStudentResearchOpportunity(post) ? "research" : null;

  const studentJob = studentJobNotice.test(title)
    || (recruitment.test(title) && (studentJobApplicant.test(title) || studentJobEligibility.test(summary ?? "")));
  const directlyAddressesStudents = studentAudience.test(title);
  if (!studentJob && (staffHiring.test(title) || (staffAudience.test(title) && !directlyAddressesStudents))) return null;

  const isServiceSource = serviceSources.has(sourceId);
  const isReport = departmentReport.test(title);
  if (isServiceSource && isReport) return null;
  if (!isReport && urgentCampusService.test(title)) return "service";
  if (isServiceSource) {
    const clauses = `${title}\n${summary ?? ""}`.split(clauseSeparator);
    const restricted = restrictedApplicants(clauses);
    if (restricted.some(isStaffOnly) && !restricted.some(includesStudentApplicants)
      && !clauses.some((clause) => explicitStudentParticipation.test(clause))) return null;
  }
  if (studentJob) return "employment";
  if (actionable && !isReport && studentProcedure.test(title)
    && (directlyAddressesStudents || studentAudience.test(summary ?? ""))) return "procedure";
  return isServiceSource ? null : "general";
}

function getEventEnd(post: Post, start: number) {
  return post.eventEndAt ? Date.parse(post.eventEndAt) : Math.floor((start + shanghaiOffset) / day) * day + day - shanghaiOffset - 1;
}

function comparePublication(a: FeaturedPost, b: FeaturedPost) {
  return Date.parse(b.post.publishedAt) - Date.parse(a.post.publishedAt) || a.post.id.localeCompare(b.post.id);
}

/** Select actionable student information; popularity alone does not imply importance. */
export function selectFeaturedPosts(posts: Post[], now: number): FeaturedPost[] {
  const candidates = posts.flatMap<FeaturedPost>((post) => {
    const published = Date.parse(post.publishedAt);
    if (post.status !== "published" || !Number.isFinite(published) || published > now) return [];
    const title = post.title;

    const cutoff = post.deadlineStatus === "confirmed" && post.deadlineAt ? Date.parse(post.deadlineAt) : NaN;
    if (Number.isFinite(cutoff) && cutoff <= now) return [];
    const isEvent = post.contentKind === "event";
    const eventStart = isEvent ? Date.parse(post.eventStartAt ?? "") : NaN;
    const eventEnd = isEvent ? getEventEnd(post, eventStart) : NaN;
    if (isEvent && (!Number.isFinite(eventStart) || !Number.isFinite(eventEnd) || eventEnd < eventStart || eventEnd < now)) return [];

    const age = now - published;
    const recentEvent = isEvent && eventStart <= now + 14 * day;
    const actionable = Number.isFinite(cutoff) && cutoff <= now + 30 * day;
    if (age > 30 * day && !actionable && !recentEvent) return [];

    const kind = studentNoticeKind(post, actionable);
    if (!kind) return [];

    let reason = "";
    let score = 0;
    if (kind === "service") { reason = "重要服务"; score = 85; }
    else if (recentEvent && eventStart <= now) { reason = "近期活动"; score = 80; }
    else if (/选课|课表|考试报名|四六级|四、六级|四级|六级|补考|缓考|推免|转专业|辅修.*申请|助教.*(?:培训|报名)|课程.*报名|毕业生.*(?:图像|信息|确认)|毕业资格/.test(title)) { reason = "学习安排"; score = 70; }
    else if (kind === "employment") { reason = "就业机会"; score = 55; }
    else if (/奖学金|助学|资助|贷款|学费减免|优秀研究生|优秀学生|优秀毕业生|家庭经济困难/.test(title)) { reason = "奖助评优"; score = 65; }
    else if (seasonalService.test(title)) { reason = "办事提醒"; score = 80; }
    else if (/实习/.test(title)) { reason = "就业机会"; score = 55; }
    else if (kind === "research" || (actionable && /竞赛|大赛|挑战杯|交换生|交流学习|海外交流/.test(title))) { reason = "报名机会"; score = 50; }
    else if (kind === "procedure") { reason = "办事提醒"; score = 70; }
    else if (recentEvent) { reason = "近期活动"; score = 55; }
    if (!score) return [];
    if (actionable && cutoff <= now + 7 * day) { score += 30; reason = "临近截止"; }
    if (age <= 3 * day) score += 8;
    return [{ post, reason, score }];
  });

  // Importance and source preference decide which items fit. The selected timeline keeps its date order.
  return candidates.sort((a, b) => b.score - a.score || compareStudentSources(a.post.sourceId, b.post.sourceId) || comparePublication(a, b))
    .slice(0, featureLimit)
    .sort(comparePublication);
}

export function selectUpcomingDeadlines(posts: Post[], now: number) {
  return posts.filter((post) => post.status === "published" && post.contentKind !== "event"
    && Number.isFinite(Date.parse(post.publishedAt)) && Date.parse(post.publishedAt) <= now
    && post.deadlineStatus === "confirmed" && post.deadlineAt
    && Date.parse(post.deadlineAt) > now && daysUntil(post.deadlineAt, now) <= 14
    && studentNoticeKind(post, true) !== null)
    .sort((a, b) => Date.parse(a.deadlineAt!) - Date.parse(b.deadlineAt!) || Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

export function monthlyEvents(posts: Post[], now: number) {
  const shanghai = new Date(now + shanghaiOffset);
  const monthEnd = Date.UTC(shanghai.getUTCFullYear(), shanghai.getUTCMonth() + 1, 1) - shanghaiOffset;
  return posts.filter((post) => {
    if (post.status !== "published" || post.contentKind !== "event" || !post.eventStartAt) return false;
    const start = Date.parse(post.eventStartAt);
    const end = getEventEnd(post, start);
    return Number.isFinite(start) && Number.isFinite(end) && start < monthEnd && end >= now;
  }).sort((a, b) => Date.parse(a.eventStartAt!) - Date.parse(b.eventStartAt!));
}
