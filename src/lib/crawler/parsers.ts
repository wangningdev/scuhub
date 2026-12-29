import { parse } from "node-html-parser";
import type { RawPost } from "@/types";
import { canonicalizeUrl, normalizeTitle } from "./normalize";

const ignored=/^(首页|上页|下页|尾页|更多|查看更多|通知公告|查看详情)$/;

function parseDate(text:string,now:Date){
  let match=text.match(/(20\d{2})[\/.\-年](\d{1,2})[\/.\-月](\d{1,2})日?/);
  if(match)return new Date(`${match[1]}-${match[2].padStart(2,"0")}-${match[3].padStart(2,"0")}T00:00:00+08:00`).toISOString();
  match=text.match(/(\d{1,2})[\/.](\d{1,2})\s+(20\d{2})/);
  if(match)return new Date(`${match[3]}-${match[1].padStart(2,"0")}-${match[2].padStart(2,"0")}T00:00:00+08:00`).toISOString();
  match=text.match(/(\d{1,2})\s*(20\d{2})[/.\-](\d{1,2})/);
  if(match)return new Date(`${match[2]}-${match[3].padStart(2,"0")}-${match[1].padStart(2,"0")}T00:00:00+08:00`).toISOString();
  match=text.match(/(?<!\d)(\d{1,2})-(\d{1,2})(?!\d)/);
  if(match)return new Date(`${now.getFullYear()}-${match[1].padStart(2,"0")}-${match[2].padStart(2,"0")}T00:00:00+08:00`).toISOString();
  return null;
}

export function parseSourceHtml(sourceId:string,html:string,listUrl:string,now=new Date()):RawPost[]{
  const root=parse(html);const found:RawPost[]=[];const seen=new Set<string>();
  const columnNotice = sourceId === "campus-events" || sourceId === "health";
  for (const anchor of root.querySelectorAll("a[href]")) {
    const titled=normalizeTitle(anchor.getAttribute("title")??"");
    const raw = (columnNotice && (titled || normalizeTitle(anchor.querySelector("h3")?.textContent??""))) ||
      (titled.length >= 8 ? titled : normalizeTitle(anchor.textContent));
    const container=normalizeTitle(anchor.closest("li, dl, article, tr, .list, .news, div")?.textContent??"");
    const nearby=`${raw} ${container} ${normalizeTitle(anchor.parentNode?.previousElementSibling?.textContent??"")}`;
    const dateLabel = sourceId === "campus-events" ? anchor.closest("dl")?.querySelector("dt")?.textContent??"" :
      sourceId === "health" ? anchor.querySelector("font")?.textContent??"" : "";
    const publishedAt=parseDate(dateLabel.trim() || nearby,now);
    const title=normalizeTitle(raw.replace(/(?:20\d{2}[\/.\-年]\d{1,2}[\/.\-月]\d{1,2}日?|\d{1,2}[\/.]\d{1,2}\s+20\d{2}|\d{1,2}\s*20\d{2}[\/.\-]\d{1,2})/g,"").replace(/\[?置顶\]?/g,"").replace(/查看详情\s*>?/g,"")).trim();
    if(!publishedAt||title.length<(columnNotice ? 2 : 8)||title.length>500||ignored.test(title))continue;
    try{const url=canonicalizeUrl(anchor.getAttribute("href")!,listUrl);if(seen.has(url))continue;seen.add(url);found.push({title,url,publishedAt});}catch{}
  }
  return found.slice(0,30);
}
