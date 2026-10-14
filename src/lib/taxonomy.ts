import type { Category } from "@/types";

// Ordered by display group, independent of the order in which notices arrive.
export const topicCatalog: { label: string; category: Category }[] = [
  { label: "课程培养", category: "教务学习" },
  { label: "考试成绩", category: "教务学习" },
  { label: "教材借阅", category: "教务学习" },
  { label: "奖助评优", category: "校园办事" },
  { label: "费用缴纳", category: "校园办事" },
  { label: "档案手续", category: "校园办事" },
  { label: "学科竞赛", category: "科研竞赛" },
  { label: "科研项目", category: "科研竞赛" },
  { label: "讲座活动", category: "生活服务" },
  { label: "医疗心理", category: "生活服务" },
  { label: "校园服务", category: "生活服务" },
  { label: "就业招聘", category: "就业实习" },
];

// Specific purpose beats generic verbs such as 报名、申报、活动、项目.
const rules: [string, RegExp][] = [
  ["学科竞赛", /竞赛|大赛|比赛|校赛|挑战杯/],
  ["奖助评优", /奖学金|助学|贷款|资助|评优|荣誉|学费减免|优秀学生|优秀毕业生|优秀.*干部/],
  ["教材借阅", /教材|借阅|图书归还|借书|还书|图书馆|馆藏|数据库|文献资源/],
  ["档案手续", /档案.*(?:转递|寄出|查询|接待|利用)|毕业证.*翻译|学历证明|户籍|户口/],
  ["医疗心理", /医保|医疗|门诊|健康|心理|体检/],
  ["费用缴纳", /学费|学杂费|缴费|收费|票据|退费/],
  ["就业招聘", /招聘|就业|实习|双选|宣讲会|人才引进|选调/],
  ["讲座活动", /讲座|论坛|展演|演出|社团|志愿|校园.*活动|文化.*活动/],
  ["课程培养", /选课|课表|课程|培养|学籍|学位|推免|微专业|交换生|留学|海外交流/],
  ["考试成绩", /考试|缓考|补考|成绩|四六级|面试|录取名单/],
  ["科研项目", /科研|课题|科研项目|国家.*基金|科学基金|研发计划|项目申报|科技.*项目|项目.*指南/],
  ["校园服务", /宿舍|食堂|停水|停电|校车|交通|维修|开放|进校|车辆|停车|消防|校园网/],
];

export function primaryTopics(title: string): string[] {
  const found = rules.find(([, pattern]) => pattern.test(title));
  return found ? [found[0]] : [];
}

export function categoryForTitle(title: string, fallback: Category): Category {
  return topicCatalog.find((topic) => topic.label === primaryTopics(title)[0])?.category ?? fallback;
}
