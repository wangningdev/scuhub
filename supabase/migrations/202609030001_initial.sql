create extension if not exists pgcrypto;

create table if not exists public.sources (
  id text primary key,
  name text not null,
  list_url text not null,
  parser text not null,
  default_category text not null,
  default_audience text[] not null default array['all']::text[],
  enabled boolean not null default true,
  last_success_at timestamptz,
  consecutive_failures integer not null default 0 check (consecutive_failures >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 2 and 500),
  url text not null,
  source_id text not null references public.sources(id) on update cascade,
  source_name text not null,
  category text not null check (category in ('教务学习','校园办事','科研竞赛','生活服务','就业实习')),
  audience text[] not null default array['all']::text[],
  campus text[] not null default array['all']::text[],
  published_at timestamptz not null,
  summary text,
  is_hot boolean not null default false,
  pin_order integer,
  status text not null default 'published' check (status in ('published','hidden')),
  fingerprint text not null unique,
  duplicate_hint text,
  first_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deadline_at timestamptz,
  deadline_status text check (deadline_status in ('pending','confirmed','rejected')),
  deadline_text text,
  deadline_confidence numeric(4,3) check (deadline_confidence between 0 and 1),
  deadline_confirmed_at timestamptz,
  manual_overrides text[] not null default array[]::text[]
);

create index if not exists posts_published_idx on public.posts(status,published_at desc);
create index if not exists posts_deadline_idx on public.posts(deadline_status,deadline_at) where deadline_status='confirmed';
create index if not exists posts_duplicate_hint_idx on public.posts(duplicate_hint);

create table if not exists public.crawl_runs (
  id bigint generated always as identity primary key,
  source_id text not null references public.sources(id) on update cascade,
  started_at timestamptz not null,
  finished_at timestamptz,
  status text not null check (status in ('success','failed')),
  discovered_count integer not null default 0,
  error_message text
);

create table if not exists public.link_reports (
  id bigint generated always as identity primary key,
  site_id text not null,
  reason text not null check (reason in ('无法打开','跳转错误','信息已过期','其他')),
  detail text check (char_length(detail) <= 500),
  ip_day_hash text not null,
  status text not null default 'pending' check (status in ('pending','fixed','false_positive')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists link_reports_rate_idx on public.link_reports(ip_day_hash,created_at desc);

alter table public.sources enable row level security;
alter table public.posts enable row level security;
alter table public.crawl_runs enable row level security;
alter table public.link_reports enable row level security;

create policy "public can read healthy source metadata" on public.sources for select using (enabled=true);
create policy "public can read published posts" on public.posts for select using (status='published');

insert into public.sources(id,name,list_url,parser,default_category,default_audience)
values
 ('jwc','四川大学教务处','https://jwc.scu.edu.cn/tzgg.htm','jwc','教务学习',array['undergraduate']),
 ('xgb','四川大学党委学生工作部','https://xgb.scu.edu.cn/index/tzgg.htm','xgb','校园办事',array['undergraduate','graduate']),
 ('ygb','四川大学研究生工作部','https://ygb.scu.edu.cn/tzgg.htm','ygb','校园办事',array['graduate'])
on conflict(id) do update set name=excluded.name,list_url=excluded.list_url,parser=excluded.parser,default_category=excluded.default_category,default_audience=excluded.default_audience;
