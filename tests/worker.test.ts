import { afterAll, expect, test } from "vitest";
import { Miniflare } from "miniflare";
import { buildSync } from "esbuild";
const bundle=buildSync({stdin:{contents:`import {parseList} from './worker/parser'; export default {async fetch(r){try{return Response.json(await parseList(new URL(r.url).pathname.slice(1),new Response(await r.text())))}catch{return new Response('invalid',{status:422})}}}`,resolveDir:process.cwd()},bundle:true,write:false,format:"esm",platform:"browser"}).outputFiles[0].text;
const runtime=new Miniflare({workers:[{config:{name:"parser-test",type:"worker",compatibilityDate:"2026-09-07",manifest:{mainModule:"index.js",modules:{"index.js":{type:"esm",contents:bundle}}}}}]});
afterAll(()=>runtime.dispose());
const samples = {
 jwc:`<div class="tz-list"><ul><li><a href="info/1069/10787.htm"><div class="date"><p>09/04 </p><span>2026</span></div><div class="text"><p>关于公布四川大学基础学科拔尖学生培养计划新生选拔...</p></div></a></li></ul></div>`,
 xgb:`<li class="news-list"><a href="../info/1003/5836.htm" title="关于2026年秋季学期课程报名的通知"><div class="date-box"><p class="date">07</p><p class="year-month">2026-09</p></div><div class="news-box"><p class="title">课程报名</p></div></a></li>`,
 ygb:`<ul class="list"><li id="line_u9_0"><p>2026-05-15</p><a href="info/1007/3454.htm" title="关于做好毕业生基层就业学费补偿工作的通知">关于做好毕业生...</a></li></ul>`,
};
for(const [source,html] of Object.entries(samples)) {
 test(`${source}: native streaming parser, deduplication and structure failure`,async()=>{
   const run=()=>runtime.dispatchFetch(`http://local/${source}`,{method:"POST",body:html+html});
   const first=await (await run()).json() as {fingerprint:string;published_precision:string}[];
   expect(first).toHaveLength(1);
   expect(first[0].fingerprint).toMatch(/^[a-f0-9]{64}$/);
   expect(first[0].published_precision).toBe("date");
   expect(await (await run()).json()).toEqual(first);
   expect((await runtime.dispatchFetch(`http://local/${source}`,{method:"POST",body:"<html>maintenance</html>"})).status).toBe(422);
 },30000);
}
