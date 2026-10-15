begin;

create table if not exists public.feedback_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique,
  message text not null check (length(message) between 5 and 2000),
  email text check (length(email) <= 254),
  page_path text check (length(page_path) <= 200),
  ip_day_hash text not null check (ip_day_hash ~ '^[a-f0-9]{64}$'),
  status text not null default 'new' check (status in ('new','in_progress','resolved','dismissed')),
  admin_note text not null default '' check (length(admin_note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists feedback_messages_created_idx on public.feedback_messages(created_at desc, id);
create index if not exists feedback_messages_rate_idx on public.feedback_messages(ip_day_hash);

create table if not exists public.site_visit_days (
  day date primary key,
  pageviews bigint not null default 0,
  visitors bigint not null default 0
);
create table if not exists public.site_visit_paths (
  day date not null,
  path text not null,
  pageviews bigint not null default 0,
  primary key(day,path)
);
create table if not exists public.site_daily_visitors (
  day date not null,
  visitor_hash text not null check (visitor_hash ~ '^[a-f0-9]{64}$'),
  primary key(day,visitor_hash)
);
create table if not exists public.site_visit_dedup (
  day date not null,
  visitor_hash text not null,
  path text not null,
  last_seen_at timestamptz not null default now(),
  primary key(day,visitor_hash,path)
);
create table if not exists public.site_visit_events (
  event_id uuid primary key,
  created_at timestamptz not null default now()
);
create table if not exists public.site_analytics_meta (
  id boolean primary key default true check (id),
  started_at timestamptz,
  last_cleanup date not null default '1970-01-01'
);
insert into public.site_analytics_meta(id) values(true) on conflict do nothing;
create table if not exists public.admin_login_limits (
  key_hash text primary key check(key_hash ~ '^[a-f0-9]{64}$'),
  window_started_at timestamptz not null default now(),
  attempts integer not null default 0
);

alter table public.feedback_messages enable row level security;
alter table public.site_visit_days enable row level security;
alter table public.site_visit_paths enable row level security;
alter table public.site_daily_visitors enable row level security;
alter table public.site_visit_dedup enable row level security;
alter table public.site_visit_events enable row level security;
alter table public.site_analytics_meta enable row level security;
alter table public.admin_login_limits enable row level security;
revoke all on public.feedback_messages,public.site_visit_days,public.site_visit_paths,public.site_daily_visitors,public.site_visit_dedup,public.site_visit_events,public.site_analytics_meta,public.admin_login_limits from public,anon,authenticated;
grant select,insert,update,delete on public.feedback_messages,public.site_visit_days,public.site_visit_paths,public.site_daily_visitors,public.site_visit_dedup,public.site_visit_events,public.site_analytics_meta,public.admin_login_limits to service_role;

create or replace function public.submit_feedback(p_request_id uuid,p_message text,p_email text,p_page_path text,p_ip_day_hash text)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if p_request_id is null or length(btrim(p_message)) not between 5 and 2000 or length(coalesce(p_email,''))>254
     or length(coalesce(p_page_path,''))>200 or p_ip_day_hash !~ '^[a-f0-9]{64}$' or p_ip_day_hash is null then
    raise exception 'invalid feedback';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_ip_day_hash, 0));
  if exists(select 1 from public.feedback_messages where request_id=p_request_id) then return 'accepted'; end if;
  if (select count(*) from public.feedback_messages where ip_day_hash=p_ip_day_hash)>=5 then return 'rate_limited'; end if;
  insert into public.feedback_messages(request_id,message,email,page_path,ip_day_hash)
    values(p_request_id,btrim(p_message),nullif(p_email,''),nullif(p_page_path,''),p_ip_day_hash)
    on conflict(request_id) do nothing;
  return 'accepted';
end $$;

create or replace function public.record_site_visit(p_event_id uuid,p_path text,p_visitor_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_day date := (now() at time zone 'Asia/Shanghai')::date;
  v_event uuid; v_visitor text; v_last timestamptz; v_cleanup boolean;
begin
  if p_event_id is null or p_visitor_hash is null or p_visitor_hash !~ '^[a-f0-9]{64}$' or not(p_path=any(array['/','/featured','/timeline','/sections','/ranking','/sites','/favorites','/events','/feedback'])) then
    raise exception 'invalid visit';
  end if;
  if exists(select 1 from public.site_analytics_meta where id and last_cleanup<v_day) then
    update public.site_analytics_meta set last_cleanup=v_day where id and last_cleanup<v_day returning true into v_cleanup;
    if v_cleanup then
      delete from public.site_daily_visitors where day<v_day-30;
      delete from public.site_visit_dedup where day<v_day-30;
      delete from public.site_visit_events where created_at<now()-interval '30 days';
      delete from public.admin_login_limits where window_started_at<now()-interval '2 days';
    end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_day::text||p_visitor_hash, 1));
  select last_seen_at into v_last from public.site_visit_dedup where day=v_day and visitor_hash=p_visitor_hash and path=p_path;
  if v_last>now()-interval '10 seconds' then return false; end if;
  insert into public.site_visit_events(event_id) values(p_event_id) on conflict do nothing returning event_id into v_event;
  if v_event is null then return false; end if;
  insert into public.site_visit_dedup(day,visitor_hash,path,last_seen_at) values(v_day,p_visitor_hash,p_path,now())
    on conflict(day,visitor_hash,path) do update set last_seen_at=excluded.last_seen_at;
  insert into public.site_daily_visitors(day,visitor_hash) values(v_day,p_visitor_hash)
    on conflict do nothing returning visitor_hash into v_visitor;
  insert into public.site_visit_days(day,pageviews,visitors) values(v_day,1,case when v_visitor is null then 0 else 1 end)
    on conflict(day) do update set pageviews=public.site_visit_days.pageviews+1,visitors=public.site_visit_days.visitors+excluded.visitors;
  insert into public.site_visit_paths(day,path,pageviews) values(v_day,p_path,1)
    on conflict(day,path) do update set pageviews=public.site_visit_paths.pageviews+1;
  update public.site_analytics_meta set started_at=now() where id and started_at is null;
  return true;
end $$;

create or replace function public.consume_admin_login(p_key_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_attempts integer;
begin
  if p_key_hash is null or p_key_hash !~ '^[a-f0-9]{64}$' then raise exception 'invalid key'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_key_hash, 2));
  insert into public.admin_login_limits(key_hash,attempts) values(p_key_hash,1)
    on conflict(key_hash) do update set
      attempts=case when public.admin_login_limits.window_started_at<now()-interval '15 minutes' then 1 else public.admin_login_limits.attempts+1 end,
      window_started_at=case when public.admin_login_limits.window_started_at<now()-interval '15 minutes' then now() else public.admin_login_limits.window_started_at end
    returning attempts into v_attempts;
  return v_attempts<=10;
end $$;

create or replace function public.get_admin_dashboard(p_days integer default 7)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_day date := (now() at time zone 'Asia/Shanghai')::date; v_result jsonb;
begin
  if p_days not in(7,30) then raise exception 'invalid range'; end if;
  select jsonb_build_object(
    'today',jsonb_build_object('pageviews',coalesce((select pageviews from public.site_visit_days where day=v_day),0),'visitors',coalesce((select visitors from public.site_visit_days where day=v_day),0)),
    'totals',jsonb_build_object('pageviews',coalesce((select sum(pageviews) from public.site_visit_days),0),'feedback',(select count(*) from public.feedback_messages),'pending',(select count(*) from public.feedback_messages where status in('new','in_progress'))),
    'series',(select jsonb_agg(jsonb_build_object('date',d.day::date,'pageviews',coalesce(s.pageviews,0),'visitors',coalesce(s.visitors,0)) order by d.day) from generate_series(v_day-p_days+1,v_day,interval '1 day') d(day) left join public.site_visit_days s on s.day=d.day::date),
    'pages',coalesce((select jsonb_agg(jsonb_build_object('path',p.path,'pageviews',p.views) order by p.views desc,p.path) from (select path,sum(pageviews) views from public.site_visit_paths where day>=v_day-p_days+1 group by path) p),'[]'::jsonb),
    'startedAt',(select started_at from public.site_analytics_meta where id)
  ) into v_result;
  return v_result;
end $$;

revoke all on function public.submit_feedback(uuid,text,text,text,text),public.record_site_visit(uuid,text,text),public.consume_admin_login(text),public.get_admin_dashboard(integer) from public,anon,authenticated;
grant execute on function public.submit_feedback(uuid,text,text,text,text),public.record_site_visit(uuid,text,text),public.consume_admin_login(text),public.get_admin_dashboard(integer) to service_role;
commit;
