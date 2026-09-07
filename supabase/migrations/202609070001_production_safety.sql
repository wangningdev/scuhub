begin;

alter table public.posts add column if not exists published_precision text not null default 'date'
  check (published_precision in ('date','datetime'));
create table if not exists public.crawl_leases (
  source_id text primary key references public.sources(id),
  token uuid not null,
  expires_at timestamptz not null,
  started_at timestamptz not null
);
alter table public.crawl_leases enable row level security;

-- Serialize submissions for the same anonymous daily hash, including first submission.
create or replace function public.submit_link_report(p_site_id text, p_reason text, p_detail text, p_ip_day_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if length(p_site_id) not between 1 and 80 or length(coalesce(p_detail,'')) > 500
     or p_ip_day_hash !~ '^[a-f0-9]{64}$' then raise exception 'invalid report'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_ip_day_hash, 0));
  if (select count(*) from public.link_reports where ip_day_hash = p_ip_day_hash) >= 5 then return false; end if;
  insert into public.link_reports(site_id,reason,detail,ip_day_hash)
  values (p_site_id,p_reason,nullif(p_detail,''),p_ip_day_hash);
  return true;
end $$;

create or replace function public.acquire_crawl(p_source_id text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_token uuid := gen_random_uuid(); v_result uuid;
begin
  if not exists(select 1 from public.sources where id=p_source_id and enabled) then return null; end if;
  insert into public.crawl_leases(source_id,token,expires_at,started_at)
  values(p_source_id,v_token,now()+interval '3 minutes',now())
  on conflict(source_id) do update set token=excluded.token,expires_at=excluded.expires_at,started_at=excluded.started_at
  where public.crawl_leases.expires_at < now()
  returning token into v_result;
  return v_result;
end $$;

-- Only raw title/date may change automatically; all operating fields stay untouched.
-- Staging keeps the crawler disabled for publication until the free-tier acceptance checks pass.
create or replace function public.finish_crawl(p_source_id text,p_token uuid,p_posts jsonb,p_error text default null,p_publish boolean default false)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_lease public.crawl_leases; v_source public.sources; v_count integer := 0;
begin
  select * into v_lease from public.crawl_leases where source_id=p_source_id for update;
  if not found or v_lease.token <> p_token or v_lease.expires_at < now() then raise exception 'expired crawl lease'; end if;
  select * into strict v_source from public.sources where id=p_source_id for update;
  if p_error is null then
    if jsonb_typeof(p_posts) <> 'array' or jsonb_array_length(p_posts) > 30 then raise exception 'invalid batch'; end if;
    if exists(select 1 from jsonb_to_recordset(p_posts) as r(url text,fingerprint text)
      where r.url is null or r.fingerprint is null or r.url not like 'https://' || split_part(v_source.list_url,'/',3) || '/info/%'
        or r.fingerprint !~ '^[a-f0-9]{64}$') then raise exception 'invalid notice'; end if;
    insert into public.posts(title,url,source_id,source_name,category,audience,published_at,published_precision,fingerprint,duplicate_hint,status)
    select r.title,r.url,v_source.id,v_source.name,v_source.default_category,v_source.default_audience,
      r.published_at,r.published_precision,r.fingerprint,
      encode(sha256(convert_to(r.title || '|' || ((r.published_at at time zone 'Asia/Shanghai')::date)::text,'UTF8')),'hex'),
      case when p_publish then 'published' else 'hidden' end
    from jsonb_to_recordset(p_posts) as r(title text,url text,published_at timestamptz,published_precision text,fingerprint text)
    where r.url like 'https://' || split_part(v_source.list_url,'/',3) || '/info/%'
      and r.fingerprint ~ '^[a-f0-9]{64}$'
    on conflict(fingerprint) do update set
      title=case when 'title'=any(public.posts.manual_overrides) then public.posts.title else excluded.title end,
      published_at=case when 'publishedAt'=any(public.posts.manual_overrides) then public.posts.published_at else excluded.published_at end,
      published_precision=case when 'publishedAt'=any(public.posts.manual_overrides) then public.posts.published_precision else excluded.published_precision end,
      updated_at=now()
    where (not ('title'=any(public.posts.manual_overrides)) and public.posts.title is distinct from excluded.title)
       or (not ('publishedAt'=any(public.posts.manual_overrides)) and
         (public.posts.published_at,public.posts.published_precision) is distinct from (excluded.published_at,excluded.published_precision));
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

revoke all on public.crawl_leases from anon,authenticated;
revoke all on function public.submit_link_report(text,text,text,text) from public,anon,authenticated;
revoke all on function public.acquire_crawl(text) from public,anon,authenticated;
revoke all on function public.finish_crawl(text,uuid,jsonb,text,boolean) from public,anon,authenticated;
grant execute on function public.submit_link_report(text,text,text,text) to service_role;
grant execute on function public.acquire_crawl(text) to service_role;
grant execute on function public.finish_crawl(text,uuid,jsonb,text,boolean) to service_role;
commit;
