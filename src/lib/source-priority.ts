interface StudentSourceLink {
  id: string;
  name: string;
  url: string;
  description: string;
}

// Curated by the usefulness of each official source for student tasks.
export const studentSourceLinks = [
  { id: "jwc", name: "教务处", url: "https://jwc.scu.edu.cn/tzgg.htm", description: "本科选课、考试和教学安排" },
  { id: "gs", name: "研究生院", url: "https://gs.scu.edu.cn/pygz.htm", description: "研究生培养、学籍和交流通知" },
  { id: "xgb", name: "学工部", url: "https://xgb.scu.edu.cn/index/tzgg.htm", description: "本科生奖助、贷款和学生事务" },
  { id: "career", name: "就业指导中心", url: "https://jy.scu.edu.cn/index/index/jobfair.html?type=1", description: "线上线下双选会日程与报名" },
  { id: "ygb", name: "研工部", url: "https://ygb.scu.edu.cn/tzgg.htm", description: "研究生奖助、评优和学生事务" },
  { id: "competition", name: "学科竞赛管理", url: "https://xkjs.scu.edu.cn/home/homepage", description: "竞赛通知、赛程和报名入口" },
  { id: "tuanwei", name: "校团委", url: "https://tuanwei.scu.edu.cn/index/gg.htm", description: "团学活动、志愿服务和竞赛通知" },
  { id: "library-feed", name: "图书馆", url: "https://lib.scu.edu.cn/engine2/general/more?appId=12172124&websiteId=949080&wfwfid=23112&pageId=2299562&typeId=32063411&currentBranch=0", description: "图书馆开闭馆和读者服务通知" },
  { id: "campus-events", name: "校园活动预告", url: "https://pe.scu.edu.cn/index/tzgg.htm", description: "校园讲座和文体活动预告" },
  { id: "finance", name: "财务处", url: "https://sf.scu.edu.cn/payment/", description: "学杂费网上缴纳与电子票据" },
  { id: "health", name: "校医院", url: "https://xyy.scu.edu.cn/xsyb/zxzc.htm", description: "大学生医保参保、缴费和报销" },
  { id: "mental-health", name: "心理健康教育中心", url: "https://xljkjyzx.scu.edu.cn/xlzx/yylc.htm", description: "心理咨询预约流程与服务地点" },
  { id: "press", name: "四川大学出版社", url: "https://press.scu.edu.cn/tzgg.htm", description: "本科教材选购、领取和结费通知" },
  { id: "kyy", name: "科研院", url: "https://kyy.scu.edu.cn/index/kyxm_tzgg.htm", description: "科研项目通知和申报要求" },
  { id: "security", name: "保卫处", url: "https://bwc.scu.edu.cn/fwzn.htm", description: "户籍迁移、居住登记和证件办理" },
  { id: "archives", name: "档案馆", url: "https://archives.scu.edu.cn/info/1101/2192.htm", description: "成绩查询及学籍、学历和学位证明办理" },
  { id: "logistics", name: "后勤保障部", url: "https://hqbzb.scu.edu.cn/fwzn/xsss.htm", description: "住宿证明、门禁、调寝和退宿办理" },
] as const satisfies readonly StudentSourceLink[];

const sourceRanks = new Map<string, number>(studentSourceLinks.map(({ id }, index) => [id, index]));

export function compareStudentSources(a: string, b: string): number {
  return (sourceRanks.get(a) ?? sourceRanks.size) - (sourceRanks.get(b) ?? sourceRanks.size);
}
