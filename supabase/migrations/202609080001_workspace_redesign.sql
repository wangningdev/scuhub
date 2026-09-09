begin;

insert into public.sources(id,name,list_url,parser,default_category,default_audience,enabled)
values
 ('jwc','四川大学教务处','https://jwc.scu.edu.cn/tzgg.htm','jwc','教务学习',array['undergraduate'],true),
 ('xgb','四川大学党委学生工作部','https://xgb.scu.edu.cn/index/tzgg.htm','xgb','校园办事',array['undergraduate','graduate'],true),
 ('ygb','四川大学研究生工作部','https://ygb.scu.edu.cn/tzgg.htm','ygb','校园办事',array['graduate'],true),
 ('career','四川大学就业指导中心','https://jy.scu.edu.cn/index/index/newslist.html?data=MQ','career','就业实习',array['undergraduate','graduate'],true),
 ('kyy','四川大学科学技术发展研究院','https://kyy.scu.edu.cn/index/kyxm_tzgg.htm','kyy','科研竞赛',array['graduate'],true),
 ('competition','四川大学学科竞赛管理','https://xkjs.scu.edu.cn/prod-api/home/notice/list?pageNum=1&pageSize=30','competition-json','科研竞赛',array['undergraduate','graduate'],true),
 ('gs','四川大学研究生院','https://gs.scu.edu.cn/','restricted','教务学习',array['graduate'],false),
 ('tuanwei','共青团四川大学委员会','https://tuanwei.scu.edu.cn/','restricted','生活服务',array['undergraduate','graduate'],false)
on conflict(id) do update set
  name=excluded.name,list_url=excluded.list_url,parser=excluded.parser,
  default_category=excluded.default_category,default_audience=excluded.default_audience,
  enabled=excluded.enabled,updated_at=now();

alter table public.posts add column if not exists source_view_count bigint check (source_view_count >= 0);

create table if not exists public.post_clicks (
  post_id uuid not null references public.posts(id) on delete cascade,
  clicked_on date not null,
  visitor_day_hash text not null check (visitor_day_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  primary key (post_id, clicked_on, visitor_day_hash)
);
create index if not exists post_clicks_window_idx on public.post_clicks(clicked_on desc,post_id);
alter table public.post_clicks enable row level security;

create or replace function public.record_post_click(p_post_id uuid,p_visitor_day_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_day date := (now() at time zone 'Asia/Shanghai')::date;
begin
  if p_visitor_day_hash !~ '^[a-f0-9]{64}$' then raise exception 'invalid visitor hash'; end if;
  if not exists(select 1 from public.posts where id=p_post_id and status='published') then return false; end if;
  insert into public.post_clicks(post_id,clicked_on,visitor_day_hash)
  values(p_post_id,v_day,p_visitor_day_hash)
  on conflict do nothing;
  delete from public.post_clicks where clicked_on < v_day - 30;
  return true;
end $$;

create or replace function public.get_public_post_click_counts()
returns table(post_id uuid,click_count bigint)
language sql stable security definer set search_path = '' as $$
  select c.post_id,count(*)::bigint
  from public.post_clicks c
  join public.posts p on p.id=c.post_id and p.status='published'
  where c.clicked_on >= (now() at time zone 'Asia/Shanghai')::date - 6
  group by c.post_id;
$$;

-- Each adapter may expose different paths, but every notice must remain on its
-- configured HTTPS host. Automatically found deadlines remain pending until reviewed.
create or replace function public.finish_crawl(p_source_id text,p_token uuid,p_posts jsonb,p_error text default null,p_publish boolean default false)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_lease public.crawl_leases; v_source public.sources; v_count integer := 0;
begin
  select * into v_lease from public.crawl_leases where source_id=p_source_id for update;
  if not found or v_lease.token <> p_token or v_lease.expires_at < now() then raise exception 'expired crawl lease'; end if;
  select * into strict v_source from public.sources where id=p_source_id for update;
  if p_error is null then
    if jsonb_typeof(p_posts) <> 'array' or jsonb_array_length(p_posts) > 30 then raise exception 'invalid batch'; end if;
    if exists(
      select 1 from jsonb_to_recordset(p_posts) as r(title text,url text,fingerprint text,summary text)
      where r.url is null or r.fingerprint is null or r.title is null
        or split_part(r.url,'/',1) <> 'https:'
        or split_part(r.url,'/',3) <> split_part(v_source.list_url,'/',3)
        or r.fingerprint !~ '^[a-f0-9]{64}$'
        or char_length(r.title) not between 2 and 500
        or char_length(coalesce(r.summary,'')) > 280
    ) then raise exception 'invalid notice'; end if;

    insert into public.posts(
      title,url,source_id,source_name,category,audience,published_at,published_precision,
      fingerprint,duplicate_hint,status,summary,source_view_count,deadline_at,deadline_status,deadline_text,deadline_confidence
    )
    select r.title,r.url,v_source.id,v_source.name,v_source.default_category,v_source.default_audience,
      r.published_at,r.published_precision,r.fingerprint,
      encode(sha256(convert_to(r.title || '|' || ((r.published_at at time zone 'Asia/Shanghai')::date)::text,'UTF8')),'hex'),
      case when p_publish then 'published' else 'hidden' end,nullif(r.summary,''),r.source_view_count,r.deadline_at,
      case when r.deadline_at is null then null else 'pending' end,nullif(r.deadline_text,''),r.deadline_confidence
    from jsonb_to_recordset(p_posts) as r(
      title text,url text,published_at timestamptz,published_precision text,fingerprint text,
      summary text,source_view_count bigint,deadline_at timestamptz,deadline_text text,deadline_confidence numeric
    )
    on conflict(fingerprint) do update set
      title=case when 'title'=any(public.posts.manual_overrides) then public.posts.title else excluded.title end,
      published_at=case when 'publishedAt'=any(public.posts.manual_overrides) then public.posts.published_at else excluded.published_at end,
      published_precision=case when 'publishedAt'=any(public.posts.manual_overrides) then public.posts.published_precision else excluded.published_precision end,
      summary=case when 'summary'=any(public.posts.manual_overrides) or excluded.summary is null then public.posts.summary else excluded.summary end,
      source_view_count=case when excluded.source_view_count is null then public.posts.source_view_count else excluded.source_view_count end,
      deadline_at=case when excluded.deadline_at is null or 'deadlineAt'=any(public.posts.manual_overrides) or public.posts.deadline_status in ('confirmed','rejected') then public.posts.deadline_at else excluded.deadline_at end,
      deadline_status=case when excluded.deadline_at is null or 'deadlineAt'=any(public.posts.manual_overrides) or public.posts.deadline_status in ('confirmed','rejected') then public.posts.deadline_status else excluded.deadline_status end,
      deadline_text=case when excluded.deadline_at is null or 'deadlineAt'=any(public.posts.manual_overrides) or public.posts.deadline_status in ('confirmed','rejected') then public.posts.deadline_text else excluded.deadline_text end,
      deadline_confidence=case when excluded.deadline_at is null or 'deadlineAt'=any(public.posts.manual_overrides) or public.posts.deadline_status in ('confirmed','rejected') then public.posts.deadline_confidence else excluded.deadline_confidence end,
      updated_at=now()
    where (not ('title'=any(public.posts.manual_overrides)) and public.posts.title is distinct from excluded.title)
       or (not ('publishedAt'=any(public.posts.manual_overrides)) and (public.posts.published_at,public.posts.published_precision) is distinct from (excluded.published_at,excluded.published_precision))
       or (excluded.summary is not null and not ('summary'=any(public.posts.manual_overrides)) and public.posts.summary is distinct from excluded.summary)
       or (excluded.source_view_count is not null and public.posts.source_view_count is distinct from excluded.source_view_count)
       or (excluded.deadline_at is not null and not ('deadlineAt'=any(public.posts.manual_overrides)) and (public.posts.deadline_status is null or public.posts.deadline_status not in ('confirmed','rejected')) and
         (public.posts.deadline_at,public.posts.deadline_text,public.posts.deadline_confidence) is distinct from (excluded.deadline_at,excluded.deadline_text,excluded.deadline_confidence));
    v_count := jsonb_array_length(p_posts);
    update public.sources set last_success_at=now(),consecutive_failures=0,updated_at=now() where id=p_source_id;
  else
    update public.sources set consecutive_failures=consecutive_failures+1,updated_at=now() where id=p_source_id;
  end if;
  insert into public.crawl_runs(source_id,started_at,finished_at,status,discovered_count,error_message)
  values(p_source_id,v_lease.started_at,now(),case when p_error is null then 'success' else 'failed' end,v_count,left(p_error,500));
  delete from public.crawl_leases where source_id=p_source_id;
  return v_count;
end $$;

revoke all on public.post_clicks from anon,authenticated;
revoke all on function public.record_post_click(uuid,text) from public,anon,authenticated;
revoke all on function public.get_public_post_click_counts() from public;
revoke all on function public.finish_crawl(text,uuid,jsonb,text,boolean) from public,anon,authenticated;
grant execute on function public.record_post_click(uuid,text) to service_role;
grant execute on function public.get_public_post_click_counts() to anon,authenticated,service_role;
grant execute on function public.finish_crawl(text,uuid,jsonb,text,boolean) to service_role;

commit;
