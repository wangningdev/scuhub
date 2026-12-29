import { expect, test } from "vitest";
import { selectFeaturedPosts, monthlyEvents, selectUpcomingDeadlines } from "@/lib/featured";
import { posts } from "./fixtures/posts";

const now = Date.parse("2026-10-15T12:00:00+08:00");
const base = { ...posts[0], publishedAt: "2026-10-14T09:00:00+08:00", deadlineAt: undefined, deadlineStatus: null, audience: ["all"] as typeof posts[0]["audience"] };

test("featured keeps publication order even when an older item is more urgent", () => {
  const result = selectFeaturedPosts([
    { ...base, id: "older", title: "医保缴费通知", publishedAt: "2026-10-12T09:00:00+08:00", deadlineAt: "2026-10-16T18:00:00+08:00", deadlineStatus: "confirmed" },
    { ...base, id: "newer", title: "关于最美课堂笔记大赛的通知", publishedAt: "2026-10-15T09:00:00+08:00", deadlineAt: "2026-10-29T18:00:00+08:00", deadlineStatus: "confirmed" },
  ], now);
  expect(result.map(({ post }) => post.id)).toEqual(["newer", "older"]);
});

test("the deadline panel sorts actual upcoming student notices and omits unconfirmed, expired and distant dates", () => {
  const notice = { ...base, contentKind: "notice" as const, deadlineStatus: "confirmed" as const, deadlineAt: "2026-10-28T18:00:00+08:00" };
  expect(selectUpcomingDeadlines([
    { ...notice, id: "later" }, { ...notice, id: "soon", deadlineAt: "2026-10-16T12:00:00+08:00" },
    { ...notice, id: "day-15", deadlineAt: "2026-10-29T18:00:00+08:00" },
    { ...notice, id: "expired", deadlineAt: "2026-10-15T12:00:00+08:00" },
    { ...notice, id: "pending", deadlineStatus: "pending" }, { ...notice, id: "far", deadlineAt: "2026-11-01T00:00:00+08:00" },
    { ...notice, id: "event", contentKind: "event" }, { ...notice, id: "future", publishedAt: "2026-10-16T00:00:00+08:00" },
  ], now).map((post) => post.id)).toEqual(["soon", "later"]);
});

test("featured prioritizes actionable student reminders and excludes expired and staff notices", () => {
  const result = selectFeaturedPosts([
    { ...base, id: "aid", title: "关于开展国家助学金申请工作的通知", deadlineStatus: "confirmed", deadlineAt: "2026-10-17T18:00:00+08:00" },
    { ...base, id: "exam", title: "大学英语四、六级考试报名通知" },
    { ...base, id: "staff", title: "四川大学教学改革研究专项申报通知", sourceViewCount: 999999 },
    { ...base, id: "expired", title: "大学生医保缴费通知", deadlineStatus: "confirmed", deadlineAt: "2026-10-14T18:00:00+08:00" },
    { ...base, id: "general", title: "学院举办工作总结会议", sourceViewCount: 999999 },
  ], now);
  expect(result.map(({ post }) => post.id)).toEqual(["aid", "exam"]);
  expect(result[0].reason).toBe("临近截止");
});
test("ongoing exhibitions appear this month while expired and next-month events do not", () => {
  const event = { ...base, contentKind: "event" as const, title: "故宫文物南迁纪念展", eventStartAt: "2026-09-18T09:00:00+08:00", eventEndAt: "2027-01-17T17:00:00+08:00" };
  const result = monthlyEvents([event, { ...event, id: "expired", eventEndAt: "2026-10-10T17:00:00+08:00" }, { ...event, id: "later", eventStartAt: "2026-11-01T09:00:00+08:00" }], now);
  expect(result).toEqual([event]);
});
test("featured does not promote hidden, future-published or stale generic items", () => {
  const title = "大学英语四、六级考试报名通知";
  expect(selectFeaturedPosts([{ ...base, title, status: "hidden" }, { ...base, title, publishedAt: "2026-10-16T09:00:00+08:00" }, { ...base, title, publishedAt: "2026-08-01T09:00:00+08:00" }], now)).toEqual([]);
});

test("featured caps by importance and source preference before displaying by publication date", () => {
  const exams = Array.from({ length: 24 }, (_, i) => ({
    ...base, id: `exam-${String(i).padStart(2, "0")}`, sourceId: "gs", title: "大学英语四六级考试报名通知",
    publishedAt: "2026-10-15T09:00:00+08:00",
  }));
  const higherSource = { ...exams[0], id: "jwc-exam", sourceId: "jwc", publishedAt: "2026-10-13T09:00:00+08:00" };
  const olderDeadline = {
    ...base, id: "dues", sourceId: "finance", title: "学生学费缴费通知", publishedAt: "2026-09-10T09:00:00+08:00",
    deadlineStatus: "confirmed" as const, deadlineAt: "2026-10-18T18:00:00+08:00",
  };
  const activeEvent = {
    ...base, id: "exhibition", sourceId: "campus-events", title: "校史主题展", contentKind: "event" as const,
    publishedAt: "2026-08-15T09:00:00+08:00", eventStartAt: "2026-09-18T09:00:00+08:00", eventEndAt: "2026-10-30T17:00:00+08:00",
  };
  const textbooks = { ...base, id: "textbooks", sourceId: "press", title: "秋季学期本科生教材领取通知", publishedAt: "2026-10-10T09:00:00+08:00" };

  const result = selectFeaturedPosts([...exams, higherSource, olderDeadline, activeEvent, textbooks], now);
  expect(result).toHaveLength(24);
  expect(result.map(({ post }) => post.id)).toEqual([
    ...exams.slice(0, 20).map(({ id }) => id), "jwc-exam", "textbooks", "dues", "exhibition",
  ]);
  expect(result.find(({ post }) => post.id === "dues")?.reason).toBe("临近截止");
});

test("featured keeps current seasonal notices and valid all-day events", () => {
  const notice = { ...base, sourceId: "health", title: "关于缴纳2027年大学生医疗保险费的通知" };
  const sameDayEvent = {
    ...base, id: "today", title: "校园开放日", contentKind: "event" as const, eventStartAt: "2026-10-15T09:00:00+08:00",
  };
  const result = selectFeaturedPosts([
    { ...notice, id: "seasonal" },
    { ...notice, id: "last-cycle", title: "关于缴纳2026年大学生医疗保险费的通知", publishedAt: "2025-10-15T09:00:00+08:00" },
    { ...notice, id: "expired", deadlineStatus: "confirmed", deadlineAt: "2026-10-15T10:00:00+08:00" },
    sameDayEvent,
    { ...sameDayEvent, id: "yesterday", eventStartAt: "2026-10-14T09:00:00+08:00" },
    { ...sameDayEvent, id: "invalid", eventStartAt: "invalid", title: "医保缴费咨询活动" },
  ], now);
  expect(result.map(({ post, reason }) => [post.id, reason])).toEqual([["seasonal", "办事提醒"], ["today", "近期活动"]]);
});

test("featured keeps essential service disruptions and explicit student procedures from lower-priority sources", () => {
  const detail = { ...base, summary: undefined };
  const due = { deadlineStatus: "confirmed" as const, deadlineAt: "2026-10-17T18:00:00+08:00" };
  const result = selectFeaturedPosts([
    { ...detail, id: "a-outage", sourceId: "logistics", title: "江安校区学生宿舍紧急停水停电通知" },
    { ...detail, ...due, id: "b-archives", sourceId: "archives", title: "毕业生档案转递信息确认通知" },
    { ...detail, ...due, id: "c-residence", sourceId: "security", title: "学生居住登记集中办理通知" },
    { ...detail, id: "archived", sourceId: "archives", title: "暑期档案接待安排通知" },
    { ...detail, id: "security-news", sourceId: "security", title: "保卫处安全预警应急演练顺利完成" },
    { ...detail, id: "menu", sourceId: "logistics", title: "食堂新菜品开放品尝活动", contentKind: "event", eventStartAt: "2026-10-18T09:00:00+08:00" },
    { ...detail, ...due, id: "purchase", sourceId: "logistics", title: "学生宿舍生活服务用品采购公告" },
  ], now);
  expect(result.map(({ post, reason }) => [post.id, reason])).toEqual([
    ["a-outage", "重要服务"], ["b-archives", "临近截止"], ["c-residence", "临近截止"],
  ]);
});

test("research titles and confirmed deadlines need affirmative student eligibility", () => {
  const research = { ...base, sourceId: "kyy", summary: undefined, audience: ["graduate"] as typeof base.audience };
  const due = { deadlineStatus: "confirmed" as const, deadlineAt: "2026-10-17T18:00:00+08:00" };
  const notices = [
    { ...research, ...due, id: "teacher", title: "关于申报2026年四川大学青年教师科技创新能力提升计划项目的通知" },
    { ...research, ...due, id: "department", title: "关于组织2027年度中国工程科技发展战略四川研究院战略研究与咨询‘揭榜挂帅’项目的通知" },
    { ...research, ...due, id: "training", title: "关于研究生培养质量提升项目申报工作的通知" },
    { ...research, id: "a-competition", title: "关于举办四川大学研究生科技创新大赛的通知" },
    { ...research, ...due, id: "b-research", title: "关于开展研究生科研创新项目申报工作的通知" },
    { ...research, ...due, id: "c-eligibility", title: "关于创新实践项目申报的通知", summary: "本项目面向我校全日制本科生，符合条件的同学可提交申报材料。" },
  ];
  expect(selectFeaturedPosts(notices, now).map(({ post }) => post.id)).toEqual(["a-competition", "b-research", "c-eligibility"]);
  expect(selectUpcomingDeadlines(notices, now).map(({ id }) => id)).toEqual(["b-research", "c-eligibility"]);
});

test("both featured panels retain student work opportunities and omit staff hiring and purchasing from cached notices", () => {
  const replayAt = Date.parse("2026-10-02T12:00:00+08:00");
  const cached = {
    ...base, publishedAt: "2026-09-28T11:52:00+08:00", deadlineStatus: "confirmed" as const,
    deadlineAt: "2026-10-08T18:00:00+08:00", summary: undefined,
  };
  const notices = [
    { ...cached, id: "staff", sourceId: "logistics", url: "https://hqbzb.scu.edu.cn/info/1024/13166.htm",
      title: "四川大学后勤保障部学生宿舍管理服务中心自聘工作人员公开招聘公告",
      summary: "我校学生宿舍管理服务中心主要负责学生的住宿安排。招聘岗位：值班员。" },
    { ...cached, id: "staff-role", sourceId: "logistics", title: "后勤保障部招聘工作人员",
      summary: "这些岗位提供的宿舍服务面向在校学生。" },
    { ...cached, id: "staff-benefit", sourceId: "health", title: "关于全校教职工年度体检报名的通知" },
    { ...cached, id: "purchase", sourceId: "security", title: "学生宿舍安全设备采购项目报名通知" },
    { ...cached, id: "department", sourceId: "logistics", title: "宿舍管理服务中心部门联络员登记通知" },
    { ...cached, id: "teaching", sourceId: "jwc", title: "四川大学教学改革研究专项申报通知" },
    { ...cached, id: "student-job", sourceId: "logistics", title: "后勤保障部面向在校学生招聘兼职值班员",
      publishedAt: "2026-09-29T10:00:00+08:00" },
    { ...cached, id: "graduate-job", sourceId: "archives", title: "档案馆面向2027届高校毕业生招聘工作人员",
      deadlineAt: "2026-10-09T18:00:00+08:00" },
    { ...cached, id: "job-fair", sourceId: "ygb", title: "2027届毕业生秋季双选会报名通知",
      deadlineAt: "2026-10-07T18:00:00+08:00" },
    { ...cached, id: "outage", sourceId: "logistics", title: "江安校区紧急停水通知",
      deadlineAt: undefined, deadlineStatus: null },
  ];
  expect(selectUpcomingDeadlines(notices, replayAt).map(({ id }) => id)).toEqual(["job-fair", "student-job", "graduate-job"]);
  expect(selectFeaturedPosts(notices, replayAt).map(({ post }) => post.id)).toEqual(["student-job", "graduate-job", "job-fair", "outage"]);
});

test("both featured panels retain a confirmed archive transfer deadline for graduates", () => {
  const replayAt = Date.parse("2026-06-15T12:00:00+08:00");
  const notice = {
    ...base, id: "archive-transfer", sourceId: "archives", url: "https://archives.scu.edu.cn/info/1012/3878.htm",
    title: "关于开展2026年毕业生档案转递工作的通知", publishedAt: "2026-06-10T00:00:00+08:00",
    summary: "各学院须提醒毕业生在学校就业系统填写档案寄送信息。",
    deadlineStatus: "confirmed" as const, deadlineAt: "2026-06-18T00:00:00+08:00",
  };
  expect(selectFeaturedPosts([notice], replayAt).map(({ post }) => post.id)).toEqual([notice.id]);
  expect(selectUpcomingDeadlines([notice], replayAt)).toEqual([notice]);
});

test.each([
  ["unrelated training and staff application in the same sentence", "面向研究生的暑期培养工作由课题组安排，申报人须为在岗教师。", false],
  ["unrelated training and application in different sentences", "面向研究生开展暑期培训。课题申报截止时间为10月17日。", false],
  ["training participants with a faculty lead", "本项目面向四川大学在读硕士研究生开展科研训练。项目负责人必须为在岗教师。", false],
  ["student project beneficiaries with a faculty lead", "本项目面向在读研究生。项目负责人须为在岗教师。", false],
  ["student beneficiaries and a designated faculty lead", "本项目面向在读研究生，项目负责人由校内在职教师担任。", false],
  ["training signup with faculty project eligibility", "研究生可报名参加暑期培训。项目负责人须为在岗教师。", false],
  ["enrolled master's students as the project's target", "本项目面向四川大学在读硕士研究生，申请截止时间为10月17日。", true],
  ["a standalone statement of eligible master's students", "面向四川大学在读硕士研究生，申请截止时间为10月17日。", true],
  ["an unrelated mixed training audience before the cutoff", "面向研究生、青年教师的暑期培养工作由课题组安排，项目申请截止时间为10月17日。", false],
  ["teachers and students explicitly invited to apply", "四川大学青年教师和在读博士研究生均可申报。", true],
  ["students and teachers named in the opposite order", "全日制在读研究生和在岗教师均可申请。", true],
  ["teachers listed before graduate students", "同行教师和研究生可报名。", true],
  ["graduate students listed before teachers", "研究生和同行教师可报名。", true],
  ["faculty-only applications despite graduate beneficiaries", "本项目面向在读研究生。项目仅接受在岗教师申报。", false],
  ["an application limit explicitly including faculty and graduate students", "项目只接受在岗教师和在读研究生申报。", true],
  ["a project application restricted to faculty despite graduate beneficiaries", "本项目面向在读研究生。本项目申报仅面向在岗教师", false],
  ["a project application open to faculty and graduate students", "本项目申报只接受在岗教师和在读研究生", true],
  ["graduate-only training with faculty-only applications", "暑期申报培训仅面向在读研究生。申报人须为在岗教师", false],
  ["faculty-only Q&A with graduate students eligible to apply", "在读研究生可申报。项目答疑会仅面向在岗教师", true],
  ["mixed roles in the application requirements", "申报对象为在岗教师、四川大学全日制在读硕士研究生。", true],
  ["open registration naming students and teachers", "面向四川大学全日制在读硕士研究生和青年教师开放报名。", true],
] as const)("both featured panels check research applicant eligibility for %s", (_, summary, eligible) => {
  const notice = {
    ...base, id: "research", sourceId: "kyy", title: "关于2027年度科技攻关项目申报工作的通知", summary,
    deadlineStatus: "confirmed" as const, deadlineAt: "2026-10-17T18:00:00+08:00",
  };
  expect(selectFeaturedPosts([notice], now).map(({ post }) => post.id)).toEqual(eligible ? [notice.id] : []);
  expect(selectUpcomingDeadlines([notice], now)).toEqual(eligible ? [notice] : []);
});

test("a research title explicitly asking both teachers and graduate students to apply is eligible", () => {
  const notice = {
    ...base, id: "mixed-title", sourceId: "kyy", title: "关于组织青年教师和在读研究生申报科研创新项目的通知",
    summary: undefined, deadlineStatus: "confirmed" as const, deadlineAt: "2026-10-17T18:00:00+08:00",
  };
  expect(selectFeaturedPosts([notice], now).map(({ post }) => post.id)).toEqual([notice.id]);
  expect(selectUpcomingDeadlines([notice], now)).toEqual([notice]);
});

test.each([
  ["security", "本次活动仅面向在岗教职工", false],
  ["logistics", "本次活动仅面向在岗教职工", false],
  ["security", "本次活动只面向在岗教职工和在校学生。", true],
  ["logistics", "本次活动仅面向在岗教职工，在校学生也可参加。", true],
] as const)("both featured panels respect the volunteer audience from %s: %s", (sourceId, summary, eligible) => {
  const notice = {
    ...base, id: "volunteer", sourceId, title: "关于学生宿舍消防志愿服务人员报名的通知", summary,
    deadlineStatus: "confirmed" as const, deadlineAt: "2026-10-17T18:00:00+08:00",
  };
  expect(selectFeaturedPosts([notice], now).map(({ post }) => post.id)).toEqual(eligible ? [notice.id] : []);
  expect(selectUpcomingDeadlines([notice], now)).toEqual(eligible ? [notice] : []);
});
