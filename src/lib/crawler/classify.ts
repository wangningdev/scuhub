import type { Audience, Category } from "@/types";
import { categoryForTitle, primaryTopics } from "../taxonomy";

const rules:{category:Category;words:string[]}[]=[
  {category:"就业实习",words:["招聘","就业","实习","双选会","选调生"]},
  {category:"科研竞赛",words:["竞赛","大赛","科研","项目申报","创新创业","基金"]},
  {category:"教务学习",words:["考试","选课","课程","成绩","学籍","教学","培养","学位"]},
  {category:"生活服务",words:["讲座","活动","志愿者","社团","心理","体育","校车"]},
  {category:"校园办事",words:["奖学金","助学","贷款","医保","办理","申请","评优"]},
];
export function classifyPost(title:string,fallback:Category){return categoryForTitle(title, rules.find((rule)=>rule.words.some((word)=>title.includes(word)))?.category??fallback);}
export function inferAudience(title:string,defaults:Audience[]):Audience[]{if(/研究生|硕士|博士/.test(title)&&!/本科/.test(title))return["graduate"];if(/本科生|本科/.test(title)&&!/研究生/.test(title))return["undergraduate"];return defaults;}

export function inferTopics(text: string) {
  return primaryTopics(text);
}

export function inferCampus(text: string) {
  const campuses: ("wangjiang" | "jiangan" | "huaxi")[] = [];
  if (/望江/.test(text)) campuses.push("wangjiang");
  if (/江安/.test(text)) campuses.push("jiangan");
  if (/华西/.test(text)) campuses.push("huaxi");
  return campuses.length ? campuses : ["all" as const];
}
