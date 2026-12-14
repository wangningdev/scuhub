import type { Site } from "@/types";
import { studentSourceLinks } from "@/lib/source-priority";

const verifiedAt = "2026-09-03";
const studentLinksVerifiedAt = "2026-12-10";
const studentUrls = Object.fromEntries(studentSourceLinks.map(({ id, url }) => [id, url])) as Record<(typeof studentSourceLinks)[number]["id"], string>;
const all = ["all"] as const;

const siteRows: Omit<Site, "capabilities">[] = [
  { id:"scu", name:"四川大学官网", alias:["川大官网"], url:"https://www.scu.edu.cn/", description:"学校新闻、概况与公共信息", category:"校园办事", keywords:["学校","官网","新闻"], audience:[...all], campus:[...all], isHot:true, verifiedAt, verificationStatus:"needs-manual" },
  { id:"ehall", name:"网上办事大厅", alias:["微服务大厅","办事大厅"], url:"https://wfw.scu.edu.cn/", description:"校内服务与办事应用统一入口", category:"校园办事", keywords:["微服务","办事","认证"], audience:[...all], campus:[...all], isHot:true, verifiedAt, verificationStatus:"needs-manual" },
  { id:"jwc", name:"教务处", url:studentUrls.jwc, description:"本科选课、考试和教学通知", category:"教务学习", keywords:["教务","本科","考试","校历"], audience:["undergraduate"], campus:[...all], isHot:true, verifiedAt:studentLinksVerifiedAt },
  { id:"zhjw", name:"综合教务系统", alias:["选课系统","查成绩"], url:"https://zhjw.scu.edu.cn/login", description:"选课、课表、考试与成绩查询", category:"教务学习", keywords:["选课","课表","成绩","考试"], audience:["undergraduate"], campus:[...all], isHot:true, verifiedAt, verificationStatus:"needs-manual" },
  { id:"library", name:"四川大学图书馆", alias:["图书馆"], url:"https://lib.scu.edu.cn/", description:"馆藏检索、数据库与读者服务", category:"教务学习", keywords:["图书","论文","数据库","借阅"], audience:[...all], campus:[...all], isHot:true, verifiedAt },
  { id:"mail", name:"四川大学邮箱", alias:["川大邮箱"], url:"https://mail.scu.edu.cn/", description:"学校电子邮箱登录入口", category:"校园办事", keywords:["邮件","邮箱","mail"], audience:[...all], campus:[...all], isHot:true, verifiedAt, verificationStatus:"needs-manual" },
  { id:"gs", name:"研究生院", url:studentUrls.gs, description:"研究生院首页通知公告", category:"教务学习", keywords:["研究生","培养","学位"], audience:["graduate"], campus:[...all], isHot:true, verifiedAt:studentLinksVerifiedAt, verificationStatus:"needs-manual" },
  { id:"gs-training", name:"研究生培养工作", url:"https://gs.scu.edu.cn/pygz.htm", description:"研究生培养、学籍和交流信息", category:"教务学习", keywords:["研究生","培养","学籍"], audience:["graduate"], campus:[...all], isHot:false, verifiedAt:studentLinksVerifiedAt },
  { id:"ygb", name:"研究生工作部", url:studentUrls.ygb, description:"研究生事务、资助与评奖通知", category:"校园办事", keywords:["研究生","奖学金","资助"], audience:["graduate"], campus:[...all], isHot:true, verifiedAt:studentLinksVerifiedAt },
  { id:"xgb", name:"学生工作部", alias:["学工部"], url:studentUrls.xgb, description:"学生事务、奖助与贷款通知", category:"校园办事", keywords:["学工","奖学金","贷款","学生事务"], audience:["undergraduate","graduate"], campus:[...all], isHot:true, verifiedAt:studentLinksVerifiedAt },
  { id:"career", name:"就业指导中心", alias:["就业网"], url:"https://jy.scu.edu.cn/index/index/jobfair.html?type=1", description:"线上线下双选会日程与报名", category:"就业实习", keywords:["招聘","就业","实习","双选会"], audience:["undergraduate","graduate"], campus:[...all], isHot:true, verifiedAt:studentLinksVerifiedAt },
  { id:"iclass", name:"爱课堂", url:"https://iclass.scu.edu.cn/", description:"在线课程与教学互动平台", category:"教务学习", keywords:["课程","课堂","在线学习"], audience:["undergraduate"], campus:[...all], isHot:true, verifiedAt, verificationStatus:"needs-manual" },
  { id:"ecourse", name:"大川学堂", url:"https://ecourse.scu.edu.cn/", description:"四川大学在线课程平台", category:"教务学习", keywords:["网课","课程","慕课"], audience:["undergraduate","graduate"], campus:[...all], isHot:false, verifiedAt },
  { id:"jxyw", name:"教学业务管理系统", url:"https://jxyw.scu.edu.cn/cas/login", description:"教学业务与培养过程管理", category:"教务学习", keywords:["教学","业务","管理"], audience:["undergraduate"], campus:[...all], isHot:false, verifiedAt, verificationStatus:"needs-manual" },
  { id:"cir", name:"教室查询", url:"https://cir.scu.edu.cn/", description:"查询校内教室使用情况", category:"教务学习", keywords:["空教室","教室","自习"], audience:[...all], campus:["wangjiang","jiangan","huaxi"], isHot:false, verifiedAt },
  { id:"fanya", name:"学习通", url:"https://fanya.scu.edu.cn/", description:"课程学习与教学资源入口", category:"教务学习", keywords:["超星","学习通","课程"], audience:["undergraduate"], campus:[...all], isHot:false, verifiedAt },
  { id:"competition", name:"学科竞赛管理", url:studentUrls.competition, description:"校内学科竞赛报名与管理", category:"科研竞赛", keywords:["竞赛","比赛","报名"], audience:["undergraduate","graduate"], campus:[...all], isHot:false, verifiedAt:studentLinksVerifiedAt },
  { id:"kyy", name:"科学技术发展研究院", alias:["科研院"], url:studentUrls.kyy, description:"科研项目通知和申报要求", category:"科研竞赛", keywords:["科研","项目","基金","申报"], audience:["graduate"], campus:[...all], isHot:false, verifiedAt:studentLinksVerifiedAt },
  { id:"tuanwei", name:"校团委", url:studentUrls.tuanwei, description:"校园活动、志愿服务与团学通知", category:"生活服务", keywords:["团委","活动","志愿","社团"], audience:["undergraduate","graduate"], campus:[...all], isHot:false, verifiedAt:studentLinksVerifiedAt },
  { id:"zs", name:"本科招生网", url:"https://zs.scu.edu.cn/", description:"本科招生政策与录取信息", category:"教务学习", keywords:["本科","招生","录取"], audience:["undergraduate"], campus:[...all], isHot:false, verifiedAt },
  { id:"yz", name:"研究生招生信息网", url:"https://yz.scu.edu.cn/", description:"硕博招生、考试与录取公告", category:"教务学习", keywords:["考研","硕士","博士","招生"], audience:["graduate"], campus:[...all], isHot:false, verifiedAt },
  { id:"global", name:"国际合作与交流处", url:"https://global.scu.edu.cn/", description:"海外交流、国际项目与留学信息", category:"教务学习", keywords:["国际","交换","留学","海外"], audience:["undergraduate","graduate"], campus:[...all], isHot:false, verifiedAt, verificationStatus:"needs-manual" },
  { id:"cc", name:"信息化建设与管理办公室", alias:["信息中心"], url:"https://cc.scu.edu.cn/", description:"校园网、信息服务与技术支持", category:"校园办事", keywords:["校园网","VPN","网络","信息化"], audience:[...all], campus:[...all], isHot:false, verifiedAt, verificationStatus:"needs-manual" },
  { id:"cwc", name:"财务处", url:studentUrls.finance, description:"学杂费网上缴纳与电子票据", category:"校园办事", keywords:["财务","缴费","学费","票据"], audience:[...all], campus:[...all], isHot:false, verifiedAt:studentLinksVerifiedAt },
  { id:"bwc", name:"保卫处", url:studentUrls.security, description:"户籍迁移、居住登记和证件办理", category:"校园办事", keywords:["安全","保卫","户籍","进校"], audience:[...all], campus:["wangjiang","jiangan","huaxi"], isHot:false, verifiedAt:studentLinksVerifiedAt },
  { id:"hq", name:"后勤保障部", url:"https://hqbzb.scu.edu.cn/", description:"宿舍、餐饮、维修与交通服务", category:"生活服务", keywords:["后勤","宿舍","食堂","维修","校车"], audience:[...all], campus:["wangjiang","jiangan","huaxi"], isHot:false, verifiedAt },
  { id:"hospital", name:"四川大学校医院", url:"https://xyy.scu.edu.cn/", description:"门诊、医保与健康服务", category:"生活服务", keywords:["医院","门诊","医保","健康"], audience:[...all], campus:["wangjiang","jiangan"], isHot:false, verifiedAt },
  { id:"mental-health", name:"心理健康教育中心", url:studentUrls["mental-health"], description:"心理咨询预约流程与服务地点", category:"生活服务", keywords:["心理","咨询","健康"], audience:["undergraduate","graduate"], campus:[...all], isHot:false, verifiedAt:studentLinksVerifiedAt },
  { id:"pe", name:"体育学院", url:"https://pe.scu.edu.cn/", description:"体测、体育课程与场馆信息", category:"生活服务", keywords:["体育","体测","场馆","锻炼"], audience:["undergraduate","graduate"], campus:["wangjiang","jiangan","huaxi"], isHot:false, verifiedAt },
  { id:"archives", name:"档案馆", url:"https://archives.scu.edu.cn/", description:"档案查询、校史与证明服务", category:"校园办事", keywords:["档案","校史","证明"], audience:[...all], campus:["wangjiang"], isHot:false, verifiedAt },
  { id:"alumni", name:"校友总会", url:"https://alumni.scu.edu.cn/", description:"校友服务与校友活动信息", category:"生活服务", keywords:["校友","毕业生","活动"], audience:[...all], campus:[...all], isHot:false, verifiedAt },
  { id:"press", name:"四川大学出版社", url:studentUrls.press, description:"本科教材选购、领取和结费通知", category:"教务学习", keywords:["教材","出版","书店"], audience:["undergraduate","graduate"], campus:[...all], isHot:false, verifiedAt:studentLinksVerifiedAt },
  { id:"rsc", name:"人事处", url:"https://rsc.scu.edu.cn/", description:"校内招聘与人事服务信息", category:"就业实习", keywords:["招聘","人事","岗位"], audience:["graduate"], campus:[...all], isHot:false, verifiedAt },
  { id:"xcb", name:"党委宣传部", url:"https://xcb.scu.edu.cn/", description:"校园文化、宣传与公告通知", category:"生活服务", keywords:["宣传","文化","活动","公告"], audience:[...all], campus:[...all], isHot:false, verifiedAt },
  { id:"gzc", name:"实验室及设备管理处", url:"https://gzc.scu.edu.cn/", description:"实验室安全与设备管理服务", category:"科研竞赛", keywords:["实验室","设备","安全"], audience:["undergraduate","graduate"], campus:[...all], isHot:false, verifiedAt, verificationStatus:"needs-manual" },
  { id:"wcums", name:"华西医学中心", url:"https://wcums.scu.edu.cn/", description:"华西医学教育与校园资讯", category:"教务学习", keywords:["华西","医学","医学生"], audience:["undergraduate","graduate"], campus:["huaxi"], isHot:false, verifiedAt },
  { id:"job-calendar", name:"就业日历", url:"https://jy.scu.edu.cn/index/index/employ.html", description:"近期校园宣讲会的时间、地点与安排", category:"就业实习", keywords:["宣讲会","招聘会","日历"], audience:["undergraduate","graduate"], campus:["wangjiang","jiangan","huaxi"], isHot:false, verifiedAt:studentLinksVerifiedAt },
];

export const sites: Site[] = siteRows.map((site) => ({
  ...site,
  capabilities: site.keywords.slice(0, 4),
}));
