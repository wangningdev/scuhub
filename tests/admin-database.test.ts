import { afterAll, beforeAll, expect, test } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const db = new PGlite();
const hash = (character: string) => character.repeat(64);
beforeAll(async () => {
  await db.exec("create role anon; create role authenticated; create role service_role;");
  const migration = readFileSync("supabase/migrations/202610150001_admin_feedback_analytics.sql", "utf8");
  await db.exec(migration);
  await db.exec(migration);
}, 30_000);
afterAll(() => db.close());

test("feedback storage and analytics are private to service calls", async () => {
  for (const table of ["feedback_messages", "site_visit_days", "site_visit_paths", "site_daily_visitors", "site_visit_dedup", "site_visit_events", "site_analytics_meta", "admin_login_limits"]) {
    expect((await db.query<{ allowed: boolean }>("select has_table_privilege('anon',$1,'select') as allowed", [`public.${table}`])).rows[0].allowed).toBe(false);
    expect((await db.query<{ enabled: boolean }>("select relrowsecurity as enabled from pg_class where oid=$1::regclass", [`public.${table}`])).rows[0].enabled).toBe(true);
  }
  for (const signature of ["public.submit_feedback(uuid,text,text,text,text)", "public.record_site_visit(uuid,text,text)", "public.consume_admin_login(text)", "public.get_admin_dashboard(integer)"]) {
    expect((await db.query<{ allowed: boolean }>("select has_function_privilege('anon',$1,'execute') as allowed", [signature])).rows[0].allowed).toBe(false);
    expect((await db.query<{ allowed: boolean }>("select has_function_privilege('authenticated',$1,'execute') as allowed", [signature])).rows[0].allowed).toBe(false);
    expect((await db.query<{ allowed: boolean }>("select has_function_privilege('service_role',$1,'execute') as allowed", [signature])).rows[0].allowed).toBe(true);
  }
});

test("new installation has a null start and zero-filled calendar data", async () => {
  const result = (await db.query<{ data: { startedAt: null; series: unknown[]; today: { pageviews: number; visitors: number } } }>("select public.get_admin_dashboard(7) as data")).rows[0].data;
  expect(result.startedAt).toBeNull();
  expect(result.series).toHaveLength(7);
  expect(result.today).toEqual({ pageviews: 0, visitors: 0 });
});

test("feedback submissions atomically limit each daily identity to five and retry idempotently", async () => {
  const id = randomUUID();
  const submit = (requestId: string) => db.query<{ result: string }>("select public.submit_feedback($1,'这是有用的反馈建议','student@example.com','/feedback',$2) as result", [requestId, hash("a")]);
  expect((await submit(id)).rows[0].result).toBe("accepted");
  expect((await submit(id)).rows[0].result).toBe("accepted");
  const results = await Promise.all(Array.from({ length: 10 }, () => submit(randomUUID())));
  expect(results.filter((r) => r.rows[0].result === "accepted")).toHaveLength(4);
  expect((await submit(id)).rows[0].result).toBe("accepted");
  expect((await db.query<{ count: number }>("select count(*)::int as count from feedback_messages")).rows[0].count).toBe(5);
  expect((await db.query("select distinct status,admin_note from feedback_messages")).rows).toEqual([{ status: "new", admin_note: "" }]);
  await expect(db.query("select public.submit_feedback($1,'短',null,null,$2)", [randomUUID(), hash("b")])).rejects.toThrow();
});

test("visits deduplicate events and rapid rerenders while counting one visitor across pages", async () => {
  const event = randomUUID();
  const record = (id: string, path: string, visitor = hash("a")) => db.query<{ ok: boolean }>("select public.record_site_visit($1,$2,$3) as ok", [id, path, visitor]);
  expect((await record(event, "/featured")).rows[0].ok).toBe(true);
  expect((await record(event, "/featured")).rows[0].ok).toBe(false);
  expect((await record(randomUUID(), "/featured")).rows[0].ok).toBe(false);
  expect((await record(randomUUID(), "/timeline")).rows[0].ok).toBe(true);
  expect((await record(randomUUID(), "/featured", hash("b"))).rows[0].ok).toBe(true);
  expect((await db.query("select pageviews::int,visitors::int from site_visit_days")).rows).toEqual([{ pageviews: 3, visitors: 2 }]);
  await db.exec("update site_visit_dedup set last_seen_at=now()-interval '11 seconds'");
  expect((await record(randomUUID(), "/featured")).rows[0].ok).toBe(true);
  const { data } = (await db.query<{ data: { today: { pageviews: number; visitors: number }; totals: { pageviews: number; feedback: number; pending: number }; series: unknown[]; startedAt: string } }>("select public.get_admin_dashboard(30) as data")).rows[0];
  expect(data.today).toEqual({ pageviews: 4, visitors: 2 });
  expect(data.totals).toEqual({ pageviews: 4, feedback: 5, pending: 5 });
  expect(data.series).toHaveLength(30);
  expect(Date.parse(data.startedAt)).not.toBeNaN();
  await expect(record(randomUUID(), "/admin")).rejects.toThrow();
});

test("granular identifiers expire after 30 days while daily aggregates remain", async () => {
  await db.exec("insert into site_daily_visitors values(current_date-40,repeat('f',64)); insert into site_visit_dedup values(current_date-40,repeat('f',64),'/featured',now()-interval '40 days'); insert into site_visit_events values(gen_random_uuid(),now()-interval '40 days'); insert into site_visit_days values(current_date-40,20,3); update site_analytics_meta set last_cleanup='1970-01-01'");
  await db.query("select public.record_site_visit($1,'/sites',$2)", [randomUUID(), hash("c")]);
  expect((await db.query<{ count: number }>("select count(*)::int as count from site_daily_visitors where day<current_date-30")).rows[0].count).toBe(0);
  expect((await db.query<{ count: number }>("select count(*)::int as count from site_visit_events where created_at<now()-interval '30 days'")).rows[0].count).toBe(0);
  expect((await db.query("select pageviews::int from site_visit_days where day=current_date-40")).rows).toEqual([{ pageviews: 20 }]);
});

test("rapid unique visit IDs store only counted events and original IDs remain idempotent", async () => {
  const visitor = hash("e");
  const ids = Array.from({ length: 100 }, () => randomUUID());
  const before = (await db.query<{ count: number }>("select count(*)::int as count from site_visit_events")).rows[0].count;
  const record = (id: string) => db.query<{ ok: boolean }>("select public.record_site_visit($1,'/events',$2) as ok", [id, visitor]);
  const results = await Promise.all(ids.map(record));

  expect(results.filter((result) => result.rows[0].ok)).toHaveLength(1);
  expect((await db.query<{ count: number }>("select count(*)::int as count from site_visit_events")).rows[0].count).toBe(before + 1);
  expect((await db.query("select pageviews::int from site_visit_paths where path='/events'")).rows).toEqual([{ pageviews: 1 }]);

  const countedId = ids[results.findIndex((result) => result.rows[0].ok)];
  await db.query("update site_visit_dedup set last_seen_at=now()-interval '11 seconds' where visitor_hash=$1 and path='/events'", [visitor]);
  expect((await record(countedId)).rows[0].ok).toBe(false);
  expect((await db.query<{ count: number }>("select count(*)::int as count from site_visit_events")).rows[0].count).toBe(before + 1);
  expect((await record(randomUUID())).rows[0].ok).toBe(true);
});

test("login attempt limits are durable and reset only after fifteen minutes", async () => {
  const results = await Promise.all(Array.from({ length: 13 }, () => db.query<{ ok: boolean }>("select public.consume_admin_login($1) as ok", [hash("d")])));
  expect(results.filter((r) => r.rows[0].ok)).toHaveLength(10);
  await db.query("update admin_login_limits set window_started_at=now()-interval '16 minutes' where key_hash=$1", [hash("d")]);
  expect((await db.query<{ ok: boolean }>("select public.consume_admin_login($1) as ok", [hash("d")])).rows[0].ok).toBe(true);
});
