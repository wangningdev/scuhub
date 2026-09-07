export interface DeadlineCandidate { deadlineAt:string; deadlineText:string; confidence:number; }

export function extractDeadline(text:string,publishedAt:string):DeadlineCandidate|null {
  const clean=text.replace(/[\s\u00a0]+/g," ");
  const keyword=/(截止|截至|报名时间|申请时间|申报时间)/g;
  for(const match of clean.matchAll(keyword)){
    const context=clean.slice(match.index,Math.min(clean.length,match.index+100));
    const full=context.match(/(20\d{2})[年\/.\-](\d{1,2})[月\/.\-](\d{1,2})日?(?:\s*(\d{1,2})(?:[:：](\d{1,2}))?)?/);
    const partial=context.match(/(?<!\d)(\d{1,2})月(\d{1,2})日(?:\s*(\d{1,2})(?:[:：](\d{1,2}))?)?/);
    const year=full?Number(full[1]):new Date(publishedAt).getFullYear();
    const month=Number(full?.[2]??partial?.[1]); const day=Number(full?.[3]??partial?.[2]);
    const hour=Number(full?.[4]??partial?.[3]??23); const minute=Number(full?.[5]??partial?.[4]??59);
    if(!month||!day||month>12||day>31||hour>24||minute>59)continue;
    const date=hour===24
      ? new Date(Date.UTC(year,month-1,day,16,0))
      : new Date(Date.UTC(year,month-1,day,hour-8,minute));
    return { deadlineAt:date.toISOString(), deadlineText:context.slice(0,70), confidence:full?0.9:0.72 };
  }
  return null;
}
