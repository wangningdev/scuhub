import type { PublicSource, Source } from "@/types";

export const activeSourceIds = [
  "jwc",
  "gs",
  "xgb",
  "ygb",
  "career",
  "tuanwei",
  "kyy",
  "library-feed",
  "health",
  "competition",
] as const;

// Other stopped sources still have public historical posts.
export const excludedPublicSourceId = "campus-events";

export const stoppedSourceIds = [
  excludedPublicSourceId,
  "mental-health",
  "press",
  "logistics",
  "security",
  "archives",
  "finance",
] as const;

export type ActiveSourceId = (typeof activeSourceIds)[number];
type SourceEntry = Omit<Source, "enabled" | "id"> & { id: ActiveSourceId | (typeof stoppedSourceIds)[number] };

const sourceEntries: SourceEntry[] = [
  { id:"jwc", name:"四川大学教务处", listUrl:"https://jwc.scu.edu.cn/tzgg.htm", parser:"jwc", defaultCategory:"教务学习", defaultAudience:["undergraduate"], accessStatus:"active", consecutiveFailures:0 },
  { id:"gs", name:"四川大学研究生院", listUrl:"https://gs.scu.edu.cn/", parser:"gs", defaultCategory:"教务学习", defaultAudience:["graduate"], accessStatus:"pending", accessNote:"命令行访问官网首页返回 HTTP 412 验证页。列表解析沿用存量代码和离线样本结构，当前无法核验该选择器对应正式通知栏目；正常浏览器与手动快照也待复核。", consecutiveFailures:0 },
  { id:"xgb", name:"四川大学党委学生工作部", listUrl:"https://xgb.scu.edu.cn/index/tzgg.htm", parser:"xgb", defaultCategory:"校园办事", defaultAudience:["undergraduate","graduate"], accessStatus:"active", consecutiveFailures:0 },
  { id:"ygb", name:"四川大学研究生工作部", listUrl:"https://ygb.scu.edu.cn/tzgg.htm", parser:"ygb", defaultCategory:"校园办事", defaultAudience:["graduate"], accessStatus:"active", consecutiveFailures:0 },
  { id:"career", name:"四川大学就业指导中心", listUrl:"https://jy.scu.edu.cn/index/index/newslist.html?data=MQ", parser:"career", defaultCategory:"就业实习", defaultAudience:["undergraduate","graduate"], accessStatus:"active", consecutiveFailures:0 },
  { id:"tuanwei", name:"共青团四川大学委员会", listUrl:"https://tuanwei.scu.edu.cn/index/gg.htm", parser:"tuanwei", defaultCategory:"生活服务", defaultAudience:["undergraduate","graduate"], accessStatus:"pending", accessNote:"官网公告可通过浏览器公开读取；服务器直接请求曾返回 HTTP 202 验证页，自动刷新状态仍待核实。", consecutiveFailures:0 },
  { id:"kyy", name:"四川大学科学技术发展研究院", listUrl:"https://kyy.scu.edu.cn/index/kyxm_tzgg.htm", parser:"kyy", defaultCategory:"科研竞赛", defaultAudience:["graduate"], accessStatus:"active", consecutiveFailures:0 },
  { id:"campus-events", name:"四川大学体育学院", listUrl:"https://pe.scu.edu.cn/index/tzgg.htm", parser:"campus-events", defaultCategory:"生活服务", defaultAudience:["undergraduate","graduate"], consecutiveFailures:0 },
  { id:"library-feed", name:"四川大学图书馆服务通知", listUrl:"https://lib.scu.edu.cn/engine2/general/more?appId=12172124&websiteId=949080&wfwfid=23112&pageId=2299562&typeId=32063411&currentBranch=0", parser:"library-json", defaultCategory:"教务学习", defaultAudience:["undergraduate","graduate"], accessStatus:"active", accessNote:"读取官网公开服务通知栏目及其 JSON 数据接口。", consecutiveFailures:0 },
  { id:"health", name:"四川大学校医院学生医保政策", listUrl:"https://xyy.scu.edu.cn/xsyb/zxzc.htm", parser:"health", defaultCategory:"校园办事", defaultAudience:["undergraduate","graduate"], accessStatus:"active", consecutiveFailures:0 },
  { id:"competition", name:"四川大学学科竞赛管理", listUrl:"https://xkjs.scu.edu.cn/prod-api/home/notice/list?pageNum=1&pageSize=30", parser:"competition-json", defaultCategory:"科研竞赛", defaultAudience:["undergraduate","graduate"], accessStatus:"active", consecutiveFailures:0 },
  { id:"mental-health", name:"四川大学心理健康教育中心", listUrl:"https://xljkjyzx.scu.edu.cn/homePageList.jsp?urltype=tree.TreeTempUrl&wbtreeid=1102", parser:"mental-health", defaultCategory:"生活服务", defaultAudience:["undergraduate","graduate"], consecutiveFailures:0 },
  { id:"press", name:"四川大学出版社", listUrl:"https://press.scu.edu.cn/tzgg.htm", parser:"press", defaultCategory:"教务学习", defaultAudience:["undergraduate"], consecutiveFailures:0 },
  { id:"logistics", name:"四川大学后勤保障部", listUrl:"https://hqbzb.scu.edu.cn/tzgg/zytz.htm", parser:"logistics", defaultCategory:"生活服务", defaultAudience:["undergraduate","graduate"], consecutiveFailures:0 },
  { id:"security", name:"四川大学保卫处", listUrl:"https://bwc.scu.edu.cn/tzgg.htm", parser:"security", defaultCategory:"生活服务", defaultAudience:["undergraduate","graduate"], consecutiveFailures:0 },
  { id:"archives", name:"四川大学档案馆", listUrl:"https://archives.scu.edu.cn/zxxx.htm", parser:"archives", defaultCategory:"校园办事", defaultAudience:["undergraduate","graduate"], consecutiveFailures:0 },
  { id:"finance", name:"四川大学财务处学生服务", listUrl:"https://scufd.scu.edu.cn/xwgg.htm", parser:"finance", defaultCategory:"校园办事", defaultAudience:["undergraduate","graduate"], consecutiveFailures:0 },
];

const activeIds = new Set<string>(activeSourceIds);

export function isEnabledSourceId(id: string): id is ActiveSourceId {
  return activeIds.has(id);
}

export const sources: Source[] = sourceEntries.map((source) => ({
  ...source,
  enabled: isEnabledSourceId(source.id),
}));

export const activeSourceNames = new Map(sources.filter(source => source.enabled).map(source => [source.id, source.name]));

export function currentSourceStatuses(rows: PublicSource[]) {
  return rows.filter(row => isEnabledSourceId(row.id))
    .map(row => ({ ...row, name: activeSourceNames.get(row.id) ?? row.name }));
}

export const sourceRegistrationRows = sources.map(({ id, name, listUrl, parser, defaultCategory, defaultAudience, enabled }) => ({
  id,
  name,
  list_url: listUrl,
  parser,
  default_category: defaultCategory,
  default_audience: defaultAudience,
  enabled,
}));
