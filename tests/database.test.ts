import { afterAll,beforeAll,expect,test } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { sourceRegistrationRows, stoppedSourceIds } from "@/data/sources";
const db=new PGlite();
const scopeMigration = readFileSync("supabase/migrations/202612140001_collection_source_scope.sql", "utf8");
const sportsMigration = readFileSync("supabase/migrations/202612150001_disable_campus_events.sql", "utf8");
async function installPreviousSchema(database: PGlite) {
  await database.exec("create role anon; create role authenticated; create role service_role;");
  for (const migration of [
    "202609030001_initial", "202609070001_production_safety", "202609080001_workspace_redesign",
    "202609090001_content_deepening", "202609090002_public_service_sources", "202609090003_more_student_sources",
    "202610150001_admin_feedback_analytics",
  ]) {
    await database.exec(readFileSync(`supabase/migrations/${migration}.sql`, "utf8").replace("create extension if not exists pgcrypto;", ""));
  }
}
beforeAll(async () => {
  await installPreviousSchema(db);
  await db.exec(scopeMigration);
  await db.exec(sportsMigration);
}, 30000);
afterAll(()=>db.close());
test("anonymous role cannot execute privileged functions",async()=>{
  const {rows}=await db.query<{allowed:boolean}>("select has_function_privilege('anon','public.submit_link_report(text,text,text,text)','execute') as allowed");
  expect(rows[0].allowed).toBe(false);
  const clicks=await db.query<{allowed:boolean}>("select has_table_privilege('anon','public.post_clicks','select') as allowed");
  expect(clicks.rows[0].allowed).toBe(false);
  expect((await db.query<{allowed:boolean}>("select has_table_privilege('anon','public.event_candidates','select') as allowed")).rows[0].allowed).toBe(false);
  expect((await db.query<{allowed:boolean}>("select has_function_privilege('anon','public.review_deadline(uuid,text,timestamptz,text)','execute') as allowed")).rows[0].allowed).toBe(false);
});
test("candidate staging stays private until service-side validated publication",async()=>{
  const token=(await db.query<{token:string}>("select public.acquire_crawl('health') as token")).rows[0].token;
  const record={title:"关于大学生医保缴费的通知",url:"https://xyy.scu.edu.cn/info/1093/2999.htm",published_at:"2026-09-08T00:00:00+08:00",published_precision:"date",fingerprint:"1".repeat(64),deadline_at:"2026-09-20T23:59:00+08:00",deadline_text:"9月20日截止",deadline_confidence:0.9,category:"校园办事",audience:["undergraduate","graduate"],campus:["all"],content_kind:"notice",topics:["医保健康"]};
  await db.query("select public.finish_crawl_v2('health',$1,$2::jsonb,null,true)",[token,JSON.stringify([record])]);
  const post=(await db.query<{id:string;deadline_status:string}>("select id,deadline_status from posts where fingerprint=$1",[record.fingerprint])).rows[0];
  expect(post.deadline_status).toBe("pending");
  expect((await db.query<{ok:boolean}>("select public.review_deadline($1,'confirmed',$2,'人工核对') as ok",[post.id,"2026-09-20T23:59:00+08:00"])).rows[0].ok).toBe(true);
  const candidate={source_article_url:"https://pe.scu.edu.cn/info/1061/5999.htm",source_article_title:"校园活动预告",source_published_at:"2026-09-08T00:00:00+08:00",raw_text:"讲座 9月12日 19:00 望江校区",name:"人工智能学术讲座",event_start_at:"2026-09-12T19:00:00+08:00",location:"望江校区",campus:["wangjiang"],organizer:"图书馆",event_type:"学术讲座",confidence:0.8,fingerprint:"2".repeat(64)};
  await db.query("select public.ingest_event_candidates('campus-events',$1::jsonb)",[JSON.stringify([candidate])]);
  const event=(await db.query<{id:string}>("select id from event_candidates where fingerprint=$1",[candidate.fingerprint])).rows[0];
  expect((await db.query<{count:number}>("select count(*)::int as count from posts where fingerprint=$1",[candidate.fingerprint])).rows[0].count).toBe(0);
  expect((await db.query<{ok:boolean}>("select public.review_event_candidate($1,'confirmed',$2::jsonb) as ok",[event.id,JSON.stringify({name:candidate.name,eventStartAt:candidate.event_start_at,eventType:"学术讲座",campus:["wangjiang"]})])).rows[0].ok).toBe(true);
  expect((await db.query<{kind:string}>("select content_kind as kind from posts where fingerprint=$1",[candidate.fingerprint])).rows[0].kind).toBe("event");
  await db.query("delete from posts where fingerprint in ($1,$2)",[record.fingerprint,candidate.fingerprint]);
  await db.query("delete from event_candidates where id=$1",[event.id]);
});
test("clicks deduplicate per day and reject hidden posts",async()=>{
  const token=(await db.query<{token:string}>("select public.acquire_crawl('jwc') as token")).rows[0].token;
  const record={title:"点击统计测试通知",url:"https://jwc.scu.edu.cn/info/1069/11999.htm",published_at:new Date().toISOString(),published_precision:"datetime",fingerprint:"d".repeat(64)};
  await db.query("select public.finish_crawl('jwc',$1,$2::jsonb,null,true)",[token,JSON.stringify([record])]);
  const post=(await db.query<{id:string}>("select id from posts where fingerprint=$1",[record.fingerprint])).rows[0];
  expect((await db.query<{ok:boolean}>("select public.record_post_click($1,$2) as ok",[post.id,"e".repeat(64)])).rows[0].ok).toBe(true);
  await db.query("insert into post_clicks(post_id,clicked_on,visitor_day_hash) values($1,(now() at time zone 'Asia/Shanghai')::date-31,$2)",[post.id,"f".repeat(64)]);
  await db.query("select public.record_post_click($1,$2)",[post.id,"e".repeat(64)]);
  expect((await db.query<{click_count:number}>("select click_count from public.get_public_post_click_counts() where post_id=$1",[post.id])).rows[0].click_count).toBe(1);
  expect((await db.query<{count:number}>("select count(*)::int as count from post_clicks where clicked_on < (now() at time zone 'Asia/Shanghai')::date-30")).rows[0].count).toBe(0);
  await db.query("insert into post_clicks(post_id,clicked_on,visitor_day_hash) values ($1,(now() at time zone 'Asia/Shanghai')::date-1,$2),($1,(now() at time zone 'Asia/Shanghai')::date-6,$3),($1,(now() at time zone 'Asia/Shanghai')::date-7,$4)",[post.id,"e".repeat(64),"a".repeat(64),"b".repeat(64)]);
  expect((await db.query<{click_count:number}>("select click_count from public.get_public_post_click_counts() where post_id=$1",[post.id])).rows[0].click_count).toBe(3);
  await db.query("update posts set status='hidden' where id=$1",[post.id]);
  expect((await db.query<{ok:boolean}>("select public.record_post_click($1,$2) as ok",[post.id,"f".repeat(64)])).rows[0].ok).toBe(false);
  await db.query("delete from posts where id=$1",[post.id]);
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

async function verifyScope(database: PGlite) {
  const { rows } = await database.query<(typeof sourceRegistrationRows)[number]>(`select id,name,list_url,parser,default_category,default_audience,enabled
    from sources where id <> 'unrelated' order by id`);
  expect(rows).toEqual([...sourceRegistrationRows].sort((a,b) => a.id.localeCompare(b.id)));
  expect(rows.filter(row => row.enabled)).toHaveLength(10);
  for (const id of stoppedSourceIds) {
    expect((await database.query("select public.acquire_crawl($1) as token", [id])).rows).toEqual([{ token: null }]);
  }
  for (const id of ["gs", "tuanwei"]) {
    expect((await database.query<{token: string | null}>("select public.acquire_crawl($1) as token", [id])).rows[0].token).toBeTruthy();
  }
}

test("fresh installation applies the complete migration chain including the restored restricted adapters", async () => {
  await verifyScope(db);
});

test("upgrading a live 17-source catalog is repeatable and preserves history and unrelated rows", async () => {
  const legacy = new PGlite();
  try {
    await installPreviousSchema(legacy);
    await legacy.exec("update sources set enabled=true, consecutive_failures=3, last_success_at='2026-09-01T00:00:00Z'");
    expect((await legacy.query("select id from sources where enabled")).rows).toHaveLength(17);
    await legacy.exec(`insert into sources(id,name,list_url,parser,default_category,enabled)
      values('unrelated','其他来源','https://example.test/','custom','生活服务',true);
      insert into posts(title,url,source_id,source_name,category,audience,published_at,fingerprint,manual_overrides)
      select '历史通知',list_url,id,name,default_category,default_audience,now(),repeat(md5(id),2),array['title'] from sources;
      insert into crawl_runs(source_id,started_at,finished_at,status,discovered_count)
      select id,now()-interval '1 hour',now(),'success',1 from sources;`);
    const history = async () => ({
      posts: (await legacy.query<{source_id:string; source_name:string}>("select * from posts order by source_id")).rows,
      runs: (await legacy.query("select * from crawl_runs order by source_id")).rows,
      unrelated: (await legacy.query("select * from sources where id='unrelated'")).rows,
      status: (await legacy.query("select id,last_success_at,consecutive_failures from sources order by id")).rows,
    });
    const before = await history();
    expect(before.posts.find(post => post.source_id === "campus-events")?.source_name).toBe("四川大学校园活动预告");
    await legacy.exec(scopeMigration);
    const registered = await legacy.query("select * from sources order by id");
    await legacy.exec(scopeMigration);
    expect((await legacy.query("select * from sources order by id")).rows).toEqual(registered.rows);
    const otherSources = () => legacy.query("select * from sources where id <> 'campus-events' order by id");
    const others = await otherSources();
    await legacy.exec(sportsMigration);
    const once = await legacy.query("select * from sources order by id");
    expect((await otherSources()).rows).toEqual(others.rows);
    await legacy.exec(sportsMigration);
    expect((await legacy.query("select * from sources order by id")).rows).toEqual(once.rows);
    expect(await history()).toEqual(before);
    await verifyScope(legacy);
  } finally {
    await legacy.close();
  }
}, 30000);
