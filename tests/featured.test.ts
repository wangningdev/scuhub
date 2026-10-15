import { expect, test } from "vitest";
import { selectFeaturedPosts, monthlyEvents } from "@/lib/featured";
import { posts } from "@/data/posts";

const now = Date.parse("2026-10-15T12:00:00+08:00");
const base = { ...posts[0], publishedAt: "2026-10-14T09:00:00+08:00", deadlineAt: undefined, deadlineStatus: null, audience: ["all"] as typeof posts[0]["audience"] };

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
