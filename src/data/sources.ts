import type { Source } from "@/types";

export const sources:Source[]=[
  { id:"jwc", name:"四川大学教务处", listUrl:"https://jwc.scu.edu.cn/tzgg.htm", parser:"jwc", defaultCategory:"教务学习", defaultAudience:["undergraduate"], enabled:true, consecutiveFailures:0 },
  { id:"xgb", name:"四川大学党委学生工作部", listUrl:"https://xgb.scu.edu.cn/index/tzgg.htm", parser:"xgb", defaultCategory:"校园办事", defaultAudience:["undergraduate","graduate"], enabled:true, consecutiveFailures:0 },
  { id:"ygb", name:"四川大学研究生工作部", listUrl:"https://ygb.scu.edu.cn/tzgg.htm", parser:"ygb", defaultCategory:"校园办事", defaultAudience:["graduate"], enabled:true, consecutiveFailures:0 },
];
