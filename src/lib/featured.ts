import type { Post } from "@/types";
import { daysUntil } from "@/lib/frontend";

export interface FeaturedPost { post: Post; reason: string; score: number; }
const day = 86_400_000;

/** Select actionable student information; popularity alone does not imply importance. */
export function selectFeaturedPosts(posts: Post[], now: number): FeaturedPost[] {
  return posts.flatMap<FeaturedPost>((post) => {
    if (post.status !== "published" || !Number.isFinite(Date.parse(post.publishedAt)) || Date.parse(post.publishedAt) > now) return [];
    const title = post.title;
    if (/采购|招标|教职工|教师招聘|师资|教学改革|教改|导师遴选|岗位聘任|人事招聘/.test(title)) return [];
    const cutoff = post.deadlineStatus === "confirmed" && post.deadlineAt ? Date.parse(post.deadlineAt) : NaN;
    const eventStart = post.eventStartAt ? Date.parse(post.eventStartAt) : NaN;
    const eventEnd = post.eventEndAt ? Date.parse(post.eventEndAt) : eventStart;
    if ((Number.isFinite(cutoff) && cutoff <= now) || (post.contentKind === "event" && eventEnd < now)) return [];
    const age = now - Date.parse(post.publishedAt);
    const upcoming = post.contentKind === "event" && eventEnd >= now && eventStart <= now + 14 * day;
    const actionable = Number.isFinite(cutoff) && cutoff <= now + 30 * day;
    if (age > 30 * day && !actionable && !upcoming) return [];
    let reason = "";
    let score = 0;
    if (/选课|课表|考试报名|四六级|四、六级|四级|六级|补考|缓考|推免|转专业|助教.*(?:培训|报名)|课程.*报名|毕业生.*(?:图像|信息|确认)|毕业资格/.test(title)) { reason = "学习安排"; score = 70; }
    else if (/奖学金|助学|资助|贷款|学费减免|优秀研究生|优秀学生|优秀毕业生|家庭经济困难/.test(title)) { reason = "奖助评优"; score = 65; }
    else if (/缴费|学费|退费|医保|体检|疫苗/.test(title)) { reason = "办事提醒"; score = 75; }
    else if (/停水|停电|校园网.*(?:维护|中断)|校车.*调整|食堂.*调整|安全预警|紧急|封闭|极端天气/.test(title)) { reason = "重要服务"; score = 85; }
    else if (/实习|双选会|校园招聘|选调生|学生.*招聘|招聘学生/.test(title)) { reason = "就业机会"; score = 55; }
    else if (/竞赛|大赛|挑战杯|交换生|交流学习|海外交流/.test(title) && actionable) { reason = "报名机会"; score = 50; }
    else if (upcoming) { reason = "近期活动"; score = 40; }
    if (!score) return [];
    if (Number.isFinite(cutoff) && cutoff <= now + 7 * day) { score += 30; reason = "临近截止"; }
    if (age <= 3 * day) score += 8;
    return [{ post, reason, score }];
  }).sort((a, b) => Date.parse(b.post.publishedAt) - Date.parse(a.post.publishedAt) || a.post.id.localeCompare(b.post.id)).slice(0, 24);
}

export function selectUpcomingDeadlines(posts: Post[], now: number) {
  return posts.filter((post) => post.status === "published" && post.contentKind !== "event"
    && Number.isFinite(Date.parse(post.publishedAt)) && Date.parse(post.publishedAt) <= now
    && post.deadlineStatus === "confirmed" && post.deadlineAt
    && Date.parse(post.deadlineAt) > now && daysUntil(post.deadlineAt, now) <= 14)
    .sort((a, b) => Date.parse(a.deadlineAt!) - Date.parse(b.deadlineAt!) || Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

export function monthlyEvents(posts: Post[], now: number) {
  const shanghai = new Date(now + 8 * 3_600_000);
  const monthEnd = Date.UTC(shanghai.getUTCFullYear(), shanghai.getUTCMonth() + 1, 1) - 8 * 3_600_000;
  return posts.filter((post) => {
    if (post.status !== "published" || post.contentKind !== "event" || !post.eventStartAt) return false;
    const start = Date.parse(post.eventStartAt);
    const end = post.eventEndAt ? Date.parse(post.eventEndAt) : Math.floor((start + 28_800_000) / day) * day + day - 28_800_000 - 1;
    return Number.isFinite(start) && Number.isFinite(end) && start < monthEnd && end >= now;
  }).sort((a, b) => Date.parse(a.eventStartAt!) - Date.parse(b.eventStartAt!));
}
