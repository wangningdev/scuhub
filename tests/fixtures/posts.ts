import type { Post } from "@/types";

export const postsLastUpdatedAt = "2026-09-03T08:00:00+08:00";

const postRows: Omit<Post, "clickCount7d" | "contentKind" | "topics">[] = [
  { id:"jwc-ai-education-2026", title:"关于举办2026“AI＋教育”创新应用技能大赛四川大学校赛的通知", url:"https://jwc.scu.edu.cn/index.htm", source:"四川大学教务处", sourceId:"jwc", category:"科研竞赛", audience:["undergraduate","graduate"], campus:["all"], publishedAt:"2026-08-31T10:00:00+08:00", summary:"面向校内师生开展的人工智能与教育创新应用技能赛事。", isHot:true, status:"published", fingerprint:"manual-jwc-ai-education-2026", firstSeenAt:"2026-08-31T12:00:00+08:00", updatedAt:"2026-08-31T12:00:00+08:00" },
  { id:"xgb-financial-aid-2026", title:"关于开展2026—2027学年校园地国家助学贷款新贷申请工作的通知", url:"https://xgb.scu.edu.cn/index/tzgg.htm", source:"四川大学党委学生工作部", sourceId:"xgb", category:"校园办事", audience:["undergraduate","graduate"], campus:["all"], publishedAt:"2026-08-25T09:00:00+08:00", summary:"符合条件的家庭经济困难全日制学生可按通知要求办理。", isHot:true, status:"published", fingerprint:"manual-xgb-financial-aid-2026", firstSeenAt:"2026-08-25T12:00:00+08:00", updatedAt:"2026-08-25T12:00:00+08:00", deadlineAt:"2026-09-15T23:59:00+08:00", deadlineStatus:"confirmed", deadlineText:"申请办理截止时间：2026年9月15日", deadlineConfidence:1, manualOverrides:["deadlineAt","deadlineStatus"] },
  { id:"xgb-loan-receipt-2026", title:"关于开展大二及以上学生生源地信用助学贷款回执录入工作的通知", url:"https://xgb.scu.edu.cn/index/tzgg.htm", source:"四川大学党委学生工作部", sourceId:"xgb", category:"校园办事", audience:["undergraduate","graduate"], campus:["all"], publishedAt:"2026-08-23T09:00:00+08:00", summary:"申请生源地信用助学贷款的高年级学生需在微服务中录入回执。", isHot:false, status:"published", fingerprint:"manual-xgb-loan-receipt-2026", firstSeenAt:"2026-08-23T12:00:00+08:00", updatedAt:"2026-08-23T12:00:00+08:00", deadlineAt:"2026-09-15T23:59:00+08:00", deadlineStatus:"confirmed", deadlineText:"9月15日24点前", deadlineConfidence:1, manualOverrides:["deadlineAt","deadlineStatus"] },
  { id:"jwc-makeup-exam-2026", title:"关于2026—2027学年秋季学期本科生开学缓、补考与结业生返校考试的通知", url:"https://jwc.scu.edu.cn/index.htm", source:"四川大学教务处", sourceId:"jwc", category:"教务学习", audience:["undergraduate"], campus:["all"], publishedAt:"2026-08-12T10:00:00+08:00", summary:"秋季学期开学考试安排，具体时间与要求以教务处原文为准。", isHot:false, status:"published", fingerprint:"manual-jwc-makeup-exam-2026", firstSeenAt:"2026-08-12T12:00:00+08:00", updatedAt:"2026-08-12T12:00:00+08:00" },
  { id:"ygb-employment-compensation-2026", title:"关于做好毕业生基层就业学费补偿国家助学贷款代偿复核、申请及在职在岗确认有关工作的通知", url:"https://ygb.scu.edu.cn/tzgg.htm", source:"四川大学研究生工作部", sourceId:"ygb", category:"就业实习", audience:["graduate"], campus:["all"], publishedAt:"2026-05-15T09:00:00+08:00", summary:"研究生基层就业相关补偿代偿事项说明。", isHot:false, status:"published", fingerprint:"manual-ygb-employment-compensation-2026", firstSeenAt:"2026-05-15T12:00:00+08:00", updatedAt:"2026-05-15T12:00:00+08:00" },
];

export const posts: Post[] = postRows.map((post) => ({
  ...post,
  clickCount7d: 0,
  contentKind: "notice",
  topics: [],
}));
