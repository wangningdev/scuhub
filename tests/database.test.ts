import { afterAll,beforeAll,expect,test } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
const db=new PGlite();
beforeAll(async()=>{
  await db.exec("create role anon; create role authenticated; create role service_role;");
  await db.exec(readFileSync("supabase/migrations/202609030001_initial.sql","utf8").replace("create extension if not exists pgcrypto;",""));
  await db.exec(readFileSync("supabase/migrations/202609070001_production_safety.sql","utf8"));
},30000);
afterAll(()=>db.close());
test("anonymous role cannot execute privileged functions",async()=>{
  const {rows}=await db.query<{allowed:boolean}>("select has_function_privilege('anon','public.submit_link_report(text,text,text,text)','execute') as allowed");
  expect(rows[0].allowed).toBe(false);
});
test("concurrent feedback is limited to five",async()=>{
  const result=await Promise.all(Array.from({length:12},()=>db.query<{ok:boolean}>("select public.submit_link_report('jwc','其他','test',$1) as ok",["a".repeat(64)])));
  expect(result.filter(r=>r.rows[0].ok)).toHaveLength(5);
});
test("lease isolation, idempotency and manual edits survive ingestion",async()=>{
  const acquire=async(id="jwc")=>(await db.query<{token:string}>("select public.acquire_crawl($1) as token",[id])).rows[0].token;
  const token=await acquire();
  expect(await acquire()).toBeNull();
  expect(await acquire("xgb")).toBeTruthy();
  const record={title:"官方测试通知",url:"https://jwc.scu.edu.cn/info/1069/10787.htm",published_at:"2026-09-04T00:00:00+08:00",published_precision:"date",fingerprint:"b".repeat(64)};
  const finish=(key:string)=>db.query("select public.finish_crawl('jwc',$1,$2::jsonb,null,false)",[key,JSON.stringify([record])]);
  await finish(token);
  const first=(await db.query<{updated_at:string}>("select updated_at from posts")).rows[0].updated_at;
  await finish(await acquire());
  expect((await db.query<{updated_at:string}>("select updated_at from posts")).rows[0].updated_at).toEqual(first);
  await db.exec("update posts set category='科研竞赛',title='人工修正标题',manual_overrides=array['title'],summary='已核对',status='hidden'");
  await finish(await acquire());
  expect((await db.query("select title,category,summary,status from posts")).rows).toEqual([{title:"人工修正标题",category:"科研竞赛",summary:"已核对",status:"hidden"}]);
  await db.query("select public.finish_crawl('jwc',$1,'[]'::jsonb,'source_unavailable')",[await acquire()]);
  expect((await db.query<{consecutive_failures:number}>("select consecutive_failures from sources where id='jwc'")).rows[0].consecutive_failures).toBe(1);
});
test("new validated notices can be published by the production crawler",async()=>{
  const token=(await db.query<{token:string}>("select public.acquire_crawl('xgb') as token")).rows[0].token;
  const record={title:"公开测试通知",url:"https://xgb.scu.edu.cn/info/1003/5838.htm",published_at:"2026-09-05T00:00:00+08:00",published_precision:"date",fingerprint:"c".repeat(64)};
  await db.query("select public.finish_crawl('xgb',$1,$2::jsonb,null,true)",[token,JSON.stringify([record])]);
  expect((await db.query<{status:string}>("select status from posts where fingerprint=$1",[record.fingerprint])).rows[0].status).toBe("published");
});
