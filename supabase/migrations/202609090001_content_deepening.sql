begin;

alter table public.posts add column if not exists content_kind text not null default 'notice'
  check (content_kind in ('notice','event'));
alter table public.posts add column if not exists topics text[] not null default array[]::text[];
alter table public.posts add column if not exists event_start_at timestamptz;
alter table public.posts add column if not exists event_end_at timestamptz;
alter table public.posts add column if not exists event_location text;
alter table public.posts add column if not exists event_organizer text;
alter table public.posts add column if not exists source_view_count_updated_at timestamptz;

create index if not exists posts_kind_published_idx on public.posts(content_kind,status,published_at desc);
create index if not exists posts_event_start_idx on public.posts(event_start_at) where content_kind='event' and status='published';

insert into public.sources(id,name,list_url,parser,default_category,default_audience,enabled,updated_at)
values
 ('health','四川大学校医院大学生医保','https://xyy.scu.edu.cn/xsyb/zxzc.htm','health','校园办事',array['undergraduate','graduate'],true,now()),
 ('logistics','四川大学后勤保障部','https://hqbzb.scu.edu.cn/tzgg/zytz.htm','logistics','生活服务',array['undergraduate','graduate'],true,now()),
 ('campus-events','四川大学校园活动预告','https://pe.scu.edu.cn/index/tzgg.htm','campus-events','生活服务',array['undergraduate','graduate'],true,now()),
 ('library-feed','四川大学图书馆服务通知','https://lib.scu.edu.cn/','pending-verification','生活服务',array['undergraduate','graduate'],false,now())
on conflict(id) do update set
 name=excluded.name,list_url=excluded.list_url,parser=excluded.parser,
 default_category=excluded.default_category,default_audience=excluded.default_audience,
 enabled=excluded.enabled,updated_at=now();

create table if not exists public.event_candidates (
  id uuid primary key default gen_random_uuid(),
  source_id text not null references public.sources(id) on update cascade,
  source_article_url text not null,
  source_article_title text not null,
  source_published_at timestamptz not null,
  source_image_url text,
  raw_text text not null check (char_length(raw_text) <= 20000),
  name text not null check (char_length(name) between 2 and 500),
  event_start_at timestamptz,
  event_end_at timestamptz,
  location text,
  campus text[] not null default array['all']::text[],
  organizer text,
  event_type text not null default '校园活动',
  confidence numeric(4,3) not null check (confidence between 0 and 1),
  status text not null default 'pending' check (status in ('pending','confirmed','rejected')),
  fingerprint text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index if not exists event_candidates_review_idx on public.event_candidates(status,source_published_at desc);
alter table public.event_candidates enable row level security;

create table if not exists public.admin_login_attempts (
  id bigint generated always as identity primary key,
  ip_day_hash text not null,
  succeeded boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists admin_login_attempts_rate_idx on public.admin_login_attempts(ip_day_hash,created_at desc);
alter table public.admin_login_attempts enable row level security;

create table if not exists public.review_audit_log (
  id bigint generated always as identity primary key,
  subject_type text not null check (subject_type in ('deadline','event')),
  subject_id uuid not null,
  action text not null check (action in ('confirmed','rejected')),
  created_at timestamptz not null default now()
);
alter table public.review_audit_log enable row level security;

create or replace function public.finish_crawl_v2(
  p_source_id text,p_token uuid,p_posts jsonb,p_error text default null,p_publish boolean default true
) returns integer language plpgsql security definer set search_path=public as $$
declare v_lease public.crawl_leases%rowtype; v_source public.sources%rowtype; v_count integer:=0;
begin
  delete from public.crawl_leases where expires_at<now();
  select * into v_lease from public.crawl_leases where source_id=p_source_id and token=p_token for update;
  if not found then raise exception 'invalid lease'; end if;
  select * into strict v_source from public.sources where id=p_source_id for update;
  if p_error is null then
    if jsonb_typeof(p_posts)<>'array' or jsonb_array_length(p_posts)>100 then raise exception 'invalid payload'; end if;
    if exists(
      select 1
      from jsonb_to_recordset(p_posts) as x(title text,url text,fingerprint text,summary text,source_view_count bigint)
      where x.url is null or x.fingerprint is null or x.title is null
        or split_part(x.url,'/',1)<>'https:'
        or split_part(x.url,'/',3)<>split_part(v_source.list_url,'/',3)
        or x.fingerprint!~'^[a-f0-9]{64}$'
        or char_length(x.title) not between 2 and 500
        or char_length(coalesce(x.summary,''))>500
        or coalesce(x.source_view_count,0)<0
    ) then raise exception 'invalid notice'; end if;
    insert into public.posts(
      title,url,source_id,source_name,category,audience,campus,published_at,published_precision,
      fingerprint,duplicate_hint,status,summary,source_view_count,source_view_count_updated_at,
      deadline_at,deadline_status,deadline_text,deadline_confidence,content_kind,topics,
      event_start_at,event_end_at,event_location,event_organizer
    )
    select
      left(trim(x.title),500),x.url,p_source_id,s.name,
      case when x.category in ('教务学习','校园办事','科研竞赛','生活服务','就业实习') then x.category else s.default_category end,
      case when cardinality(x.audience)>0 then x.audience else s.default_audience end,
      case when cardinality(x.campus)>0 then x.campus else array['all']::text[] end,
      x.published_at,case when x.published_precision='datetime' then 'datetime' else 'date' end,
      x.fingerprint,encode(sha256(convert_to(lower(regexp_replace(trim(x.title),'\s+','','g'))||'|'||((x.published_at at time zone 'Asia/Shanghai')::date)::text,'UTF8')),'hex'),
      case when p_publish then 'published' else 'hidden' end,nullif(trim(x.summary),''),x.source_view_count,
      case when x.source_view_count is null then null else now() end,
      x.deadline_at,case when x.deadline_at is null then null else 'pending' end,x.deadline_text,x.deadline_confidence,
      case when x.content_kind='event' then 'event' else 'notice' end,coalesce(x.topics,array[]::text[]),
      x.event_start_at,x.event_end_at,nullif(trim(x.event_location),''),nullif(trim(x.event_organizer),'')
    from jsonb_to_recordset(p_posts) as x(
      title text,url text,published_at timestamptz,published_precision text,fingerprint text,summary text,
      source_view_count bigint,deadline_at timestamptz,deadline_text text,deadline_confidence numeric,
      category text,audience text[],campus text[],content_kind text,topics text[],event_start_at timestamptz,
      event_end_at timestamptz,event_location text,event_organizer text
    ) join public.sources s on s.id=p_source_id
    where x.url~'^https://' and length(x.title) between 2 and 500 and x.fingerprint~'^[a-f0-9]{64}$'
    on conflict(fingerprint) do update set
      title=case when 'title'=any(public.posts.manual_overrides) then public.posts.title else excluded.title end,
      published_at=case when 'publishedAt'=any(public.posts.manual_overrides) then public.posts.published_at else excluded.published_at end,
      published_precision=case when 'publishedAt'=any(public.posts.manual_overrides) then public.posts.published_precision else excluded.published_precision end,
      category=case when 'category'=any(public.posts.manual_overrides) then public.posts.category else excluded.category end,
      audience=case when 'audience'=any(public.posts.manual_overrides) then public.posts.audience else excluded.audience end,
      campus=case when 'campus'=any(public.posts.manual_overrides) then public.posts.campus else excluded.campus end,
      summary=case when 'summary'=any(public.posts.manual_overrides) or excluded.summary is null then public.posts.summary else excluded.summary end,
      source_view_count=coalesce(excluded.source_view_count,public.posts.source_view_count),
      source_view_count_updated_at=case when excluded.source_view_count is null then public.posts.source_view_count_updated_at else now() end,
      topics=case when 'topics'=any(public.posts.manual_overrides) then public.posts.topics else excluded.topics end,
      content_kind=excluded.content_kind,event_start_at=excluded.event_start_at,event_end_at=excluded.event_end_at,
      event_location=excluded.event_location,event_organizer=excluded.event_organizer,
      deadline_at=case when excluded.deadline_at is null or 'deadlineAt'=any(public.posts.manual_overrides) or public.posts.deadline_status in ('confirmed','rejected') then public.posts.deadline_at else excluded.deadline_at end,
      deadline_status=case when excluded.deadline_at is null or 'deadlineAt'=any(public.posts.manual_overrides) or public.posts.deadline_status in ('confirmed','rejected') then public.posts.deadline_status else excluded.deadline_status end,
      deadline_text=case when excluded.deadline_at is null or 'deadlineAt'=any(public.posts.manual_overrides) or public.posts.deadline_status in ('confirmed','rejected') then public.posts.deadline_text else excluded.deadline_text end,
      deadline_confidence=case when excluded.deadline_at is null or 'deadlineAt'=any(public.posts.manual_overrides) or public.posts.deadline_status in ('confirmed','rejected') then public.posts.deadline_confidence else excluded.deadline_confidence end,
      updated_at=now();
    v_count:=jsonb_array_length(p_posts);
    update public.sources set last_success_at=now(),consecutive_failures=0,updated_at=now() where id=p_source_id;
  else
    update public.sources set consecutive_failures=consecutive_failures+1,updated_at=now() where id=p_source_id;
  end if;
  insert into public.crawl_runs(source_id,started_at,finished_at,status,discovered_count,error_message)
  values(p_source_id,v_lease.started_at,now(),case when p_error is null then 'success' else 'failed' end,v_count,left(p_error,500));
  delete from public.crawl_leases where source_id=p_source_id;
  return v_count;
end $$;

create or replace function public.ingest_event_candidates(p_source_id text,p_candidates jsonb)
returns integer language plpgsql security definer set search_path=public as $$
declare v_count integer:=0; v_source public.sources%rowtype;
begin
  if jsonb_typeof(p_candidates)<>'array' or jsonb_array_length(p_candidates)>100 then raise exception 'invalid payload'; end if;
  select * into strict v_source from public.sources where id=p_source_id;
  if exists(
    select 1 from jsonb_to_recordset(p_candidates) as x(
      source_article_url text,source_image_url text,name text,fingerprint text,confidence numeric
    )
    where x.source_article_url is null or x.name is null or x.fingerprint is null
      or split_part(x.source_article_url,'/',1)<>'https:'
      or split_part(x.source_article_url,'/',3)<>split_part(v_source.list_url,'/',3)
      or (nullif(x.source_image_url,'') is not null and split_part(x.source_image_url,'/',1)<>'https:')
      or (nullif(x.source_image_url,'') is not null and split_part(x.source_image_url,'/',3)<>split_part(v_source.list_url,'/',3))
      or length(x.name) not between 2 and 500 or x.fingerprint!~'^[a-f0-9]{64}$'
      or x.confidence not between 0 and 1
  ) then raise exception 'invalid event candidate'; end if;
  insert into public.event_candidates(
    source_id,source_article_url,source_article_title,source_published_at,source_image_url,raw_text,
    name,event_start_at,event_end_at,location,campus,organizer,event_type,confidence,fingerprint
  )
  select p_source_id,x.source_article_url,left(x.source_article_title,500),x.source_published_at,x.source_image_url,
    left(x.raw_text,20000),left(x.name,500),x.event_start_at,x.event_end_at,left(x.location,500),
    coalesce(x.campus,array['all']::text[]),left(x.organizer,300),left(coalesce(x.event_type,'校园活动'),100),x.confidence,x.fingerprint
  from jsonb_to_recordset(p_candidates) as x(
    source_article_url text,source_article_title text,source_published_at timestamptz,source_image_url text,
    raw_text text,name text,event_start_at timestamptz,event_end_at timestamptz,location text,campus text[],
    organizer text,event_type text,confidence numeric,fingerprint text
  )
  where x.source_article_url~'^https://' and length(x.name) between 2 and 500 and x.fingerprint~'^[a-f0-9]{64}$' and x.confidence between 0 and 1
  on conflict(fingerprint) do update set raw_text=excluded.raw_text,confidence=excluded.confidence,updated_at=now()
    where public.event_candidates.status='pending';
  get diagnostics v_count=row_count;
  return v_count;
end $$;

create or replace function public.review_deadline(p_post_id uuid,p_action text,p_deadline_at timestamptz default null,p_deadline_text text default null)
returns boolean language plpgsql security definer set search_path=public as $$
begin
  if p_action not in ('confirmed','rejected') then raise exception 'invalid action'; end if;
  if p_action='confirmed' and p_deadline_at is null then raise exception 'deadline required'; end if;
  update public.posts set deadline_status=p_action,deadline_at=case when p_action='confirmed' then p_deadline_at else deadline_at end,
    deadline_text=coalesce(nullif(trim(p_deadline_text),''),deadline_text),deadline_confirmed_at=case when p_action='confirmed' then now() else null end,
    manual_overrides=array(select distinct unnest(manual_overrides||array['deadlineAt']::text[])),updated_at=now()
  where id=p_post_id and status='published';
  if not found then return false; end if;
  insert into public.review_audit_log(subject_type,subject_id,action) values('deadline',p_post_id,p_action);
  return true;
end $$;

create or replace function public.review_event_candidate(p_candidate_id uuid,p_action text,p_value jsonb default '{}'::jsonb)
returns boolean language plpgsql security definer set search_path=public as $$
declare c public.event_candidates%rowtype; s public.sources%rowtype; v_start timestamptz;
begin
  if p_action not in ('confirmed','rejected') then raise exception 'invalid action'; end if;
  select * into c from public.event_candidates where id=p_candidate_id and status='pending' for update;
  if not found then return false; end if;
  if p_action='confirmed' then
    v_start=coalesce(nullif(p_value->>'eventStartAt','')::timestamptz,c.event_start_at);
    if v_start is null then raise exception 'event start required'; end if;
    select * into s from public.sources where id=c.source_id;
    insert into public.posts(title,url,source_id,source_name,category,audience,campus,published_at,published_precision,
      fingerprint,status,summary,content_kind,topics,event_start_at,event_end_at,event_location,event_organizer,manual_overrides)
    values(left(coalesce(nullif(trim(p_value->>'name'),''),c.name),500),c.source_article_url,c.source_id,s.name,'生活服务',s.default_audience,
      case when p_value ? 'campus' then array(select jsonb_array_elements_text(p_value->'campus')) else c.campus end,c.source_published_at,'date',c.fingerprint,'published',
      nullif(trim(p_value->>'summary'),''),'event',array[coalesce(nullif(trim(p_value->>'eventType'),''),c.event_type)],v_start,
      coalesce(nullif(p_value->>'eventEndAt','')::timestamptz,c.event_end_at),coalesce(nullif(trim(p_value->>'location'),''),c.location),
      coalesce(nullif(trim(p_value->>'organizer'),''),c.organizer),array['title','category','audience','campus','summary','topics','event']::text[])
    on conflict(fingerprint) do nothing;
  end if;
  update public.event_candidates set status=p_action,reviewed_at=now(),updated_at=now() where id=p_candidate_id;
  insert into public.review_audit_log(subject_type,subject_id,action) values('event',p_candidate_id,p_action);
  return true;
end $$;

revoke all on public.event_candidates,public.admin_login_attempts,public.review_audit_log from anon,authenticated;
revoke all on function public.finish_crawl_v2(text,uuid,jsonb,text,boolean) from public,anon,authenticated;
revoke all on function public.ingest_event_candidates(text,jsonb) from public,anon,authenticated;
revoke all on function public.review_deadline(uuid,text,timestamptz,text) from public,anon,authenticated;
revoke all on function public.review_event_candidate(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.finish_crawl_v2(text,uuid,jsonb,text,boolean) to service_role;
grant execute on function public.ingest_event_candidates(text,jsonb) to service_role;
grant execute on function public.review_deadline(uuid,text,timestamptz,text) to service_role;
grant execute on function public.review_event_candidate(uuid,text,jsonb) to service_role;

commit;
