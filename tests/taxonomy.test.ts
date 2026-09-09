import { expect, test } from "vitest";
import { classifyPost, inferTopics } from "@/lib/crawler/classify";

test.each([
  ["小语种课程报名通知", "课程培养", "教务学习"],
  ["外语能力大赛校内选拔活动报名通知", "学科竞赛", "科研竞赛"],
  ["国家助学贷款项目申请通知", "奖助评优", "校园办事"],
  ["大学生医疗保险缴费通知", "医疗心理", "生活服务"],
  ["秋季学期本科生教材领取通知", "教材借阅", "教务学习"],
  ["关于选派本科生参加海外交换生项目的通知", "课程培养", "教务学习"],
  ["国家重点研发计划项目申报指南", "科研项目", "科研竞赛"],
  ["招聘双选会报名通知", "就业招聘", "就业实习"],
  ["关于毕业生档案转递工作的通知", "档案手续", "校园办事"],
])("one primary topic for %s", (title, topic, category) => {
  expect(inferTopics(title)).toEqual([topic]);
  expect(classifyPost(title, "生活服务")).toBe(category);
});

test("generic action words do not invent topics", () => {
  expect(inferTopics("关于项目报名申请工作的通知")).toEqual([]);
});
