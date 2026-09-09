import type { Source } from "@/types";

export const sources:Source[]=[
  { id:"press", name:"四川大学出版社教材通知", listUrl:"https://press.scu.edu.cn/tzgg.htm", parser:"press", defaultCategory:"教务学习", defaultAudience:["undergraduate"], enabled:true, accessStatus:"active", consecutiveFailures:0 },
  { id:"security", name:"四川大学保卫处", listUrl:"https://bwc.scu.edu.cn/tzgg.htm", parser:"security", defaultCategory:"生活服务", defaultAudience:["undergraduate","graduate"], enabled:true, accessStatus:"active", consecutiveFailures:0 },
  { id:"archives", name:"四川大学档案馆", listUrl:"https://archives.scu.edu.cn/zxxx.htm", parser:"archives", defaultCategory:"校园办事", defaultAudience:["undergraduate","graduate"], enabled:true, accessStatus:"active", consecutiveFailures:0 },
  { id:"mental-health", name:"四川大学心理健康教育中心", listUrl:"https://xljkjyzx.scu.edu.cn/homePageList.jsp?urltype=tree.TreeTempUrl&wbtreeid=1102", parser:"mental-health", defaultCategory:"生活服务", defaultAudience:["undergraduate","graduate"], enabled:true, accessStatus:"active", consecutiveFailures:0 },
  { id:"jwc", name:"四川大学教务处", listUrl:"https://jwc.scu.edu.cn/tzgg.htm", parser:"jwc", defaultCategory:"教务学习", defaultAudience:["undergraduate"], enabled:true, accessStatus:"active", consecutiveFailures:0 },
  { id:"xgb", name:"四川大学党委学生工作部", listUrl:"https://xgb.scu.edu.cn/index/tzgg.htm", parser:"xgb", defaultCategory:"校园办事", defaultAudience:["undergraduate","graduate"], enabled:true, accessStatus:"active", consecutiveFailures:0 },
  { id:"ygb", name:"四川大学研究生工作部", listUrl:"https://ygb.scu.edu.cn/tzgg.htm", parser:"ygb", defaultCategory:"校园办事", defaultAudience:["graduate"], enabled:true, accessStatus:"active", consecutiveFailures:0 },
  { id:"career", name:"四川大学就业指导中心", listUrl:"https://jy.scu.edu.cn/index/index/newslist.html?data=MQ", parser:"career", defaultCategory:"就业实习", defaultAudience:["undergraduate","graduate"], enabled:true, accessStatus:"active", consecutiveFailures:0 },
  { id:"kyy", name:"四川大学科学技术发展研究院", listUrl:"https://kyy.scu.edu.cn/index/kyxm_tzgg.htm", parser:"kyy", defaultCategory:"科研竞赛", defaultAudience:["graduate"], enabled:true, accessStatus:"active", consecutiveFailures:0 },
  { id:"competition", name:"四川大学学科竞赛管理", listUrl:"https://xkjs.scu.edu.cn/prod-api/home/notice/list?pageNum=1&pageSize=30", parser:"competition-json", defaultCategory:"科研竞赛", defaultAudience:["undergraduate","graduate"], enabled:true, accessStatus:"active", consecutiveFailures:0 },
  { id:"health", name:"四川大学校医院大学生医保", listUrl:"https://xyy.scu.edu.cn/xsyb/zxzc.htm", parser:"health", defaultCategory:"校园办事", defaultAudience:["undergraduate","graduate"], enabled:true, accessStatus:"active", consecutiveFailures:0 },
  { id:"logistics", name:"四川大学后勤保障部", listUrl:"https://hqbzb.scu.edu.cn/tzgg/zytz.htm", parser:"logistics", defaultCategory:"生活服务", defaultAudience:["undergraduate","graduate"], enabled:true, accessStatus:"active", consecutiveFailures:0 },
  { id:"campus-events", name:"四川大学校园活动预告", listUrl:"https://pe.scu.edu.cn/index/tzgg.htm", parser:"campus-events", defaultCategory:"生活服务", defaultAudience:["undergraduate","graduate"], enabled:true, accessStatus:"active", consecutiveFailures:0 },
  { id:"library-feed", name:"四川大学图书馆服务通知", listUrl:"https://lib.scu.edu.cn/", parser:"pending-verification", defaultCategory:"生活服务", defaultAudience:["undergraduate","graduate"], enabled:false, accessStatus:"pending", accessNote:"官网为动态门户，正在验证稳定公开接口；暂不自动聚合。", consecutiveFailures:0 },
  { id:"gs", name:"四川大学研究生院", listUrl:"https://gs.scu.edu.cn/", parser:"restricted", defaultCategory:"教务学习", defaultAudience:["graduate"], enabled:false, accessStatus:"restricted", accessNote:"官方站点当前拒绝自动采集，请直接访问官网。", consecutiveFailures:0 },
  { id:"tuanwei", name:"共青团四川大学委员会", listUrl:"https://tuanwei.scu.edu.cn/", parser:"restricted", defaultCategory:"生活服务", defaultAudience:["undergraduate","graduate"], enabled:false, accessStatus:"restricted", accessNote:"官方站点当前拒绝自动采集，请直接访问官网。", consecutiveFailures:0 },
];
