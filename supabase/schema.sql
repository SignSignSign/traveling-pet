-- 萌宠旅行大师
-- 升级第 1 步：完整数据库结构、索引、触发器与 RLS。
-- 在 Supabase SQL Editor 中执行；可重复执行，不会删除既有数据。

begin;

create extension if not exists pgcrypto;

-- 共享地标基础表：所有人可读，仅服务端维护。
create table if not exists public.landmarks (
  id uuid primary key default gen_random_uuid(),
  city_name text not null,
  name text not null,
  description text,
  model_url text,
  longitude double precision,
  latitude double precision,
  created_at timestamptz not null default now(),
  unique (city_name, name)
);

create table if not exists public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  account_name text,
  nickname text not null default '旅行家' check (char_length(nickname) between 1 and 30),
  selected_avatar text not null default 'corgi' check (selected_avatar in ('corgi', 'dino', 'bunny')),
  default_city text not null default 'beijing',
  created_at timestamptz not null default now()
);

-- 登录账号名与可修改的显示昵称分开保存；账号名全服唯一。
alter table public.user_profiles add column if not exists account_name text;
update public.user_profiles as profile
set account_name = coalesce(
  nullif(account.raw_user_meta_data ->> 'account_name', ''),
  nullif(account.raw_user_meta_data ->> 'nickname', ''),
  profile.nickname,
  '旅行家'
)
from auth.users as account
where account.id = profile.id and profile.account_name is null;
alter table public.user_profiles alter column account_name set not null;
alter table public.user_profiles drop constraint if exists user_profiles_account_name_check;
alter table public.user_profiles add constraint user_profiles_account_name_check
  check (char_length(btrim(account_name)) between 1 and 30);

do $$
begin
  if exists (
    select 1 from public.user_profiles
    group by lower(normalize(btrim(account_name), NFKC))
    having count(*) > 1
  ) then
    raise exception '检测到历史重名账号。请先人工核对账号，再执行唯一账号名迁移。';
  end if;
end;
$$;

create unique index if not exists user_profiles_account_name_unique_idx
  on public.user_profiles (lower(normalize(btrim(account_name), NFKC)));

create table if not exists public.travel_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_name text not null check (char_length(btrim(plan_name)) between 1 and 80),
  destination_city text not null,
  start_date date not null,
  end_date date not null,
  plan_status text not null default 'draft' check (plan_status in ('draft', 'planned', 'completed')),
  remark text check (remark is null or char_length(remark) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint travel_plans_valid_dates check (end_date >= start_date and end_date <= start_date + 30)
);

create table if not exists public.plan_items (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.travel_plans(id) on delete cascade,
  landmark_id uuid references public.landmarks(id) on delete set null,
  landmark_name text not null check (char_length(btrim(landmark_name)) between 1 and 100),
  visit_date date not null,
  visit_time time,
  stay_duration integer not null default 60 check (stay_duration between 15 and 1440),
  note text check (note is null or char_length(note) <= 500),
  sort_order integer not null default 0 check (sort_order >= 0),
  is_checked_in boolean not null default false,
  landmark_key text,
  checked_in_at timestamptz
);

-- 兼容已执行过旧版脚本的数据库：只升级约束，不删表、不清空数据。
alter table public.plan_items add column if not exists landmark_name text;
alter table public.plan_items add column if not exists landmark_key text;
alter table public.plan_items add column if not exists checked_in_at timestamptz;
alter table public.travel_plans drop constraint if exists travel_plans_plan_name_check;
alter table public.travel_plans add constraint travel_plans_plan_name_check check (char_length(btrim(plan_name)) between 1 and 80);
alter table public.travel_plans drop constraint if exists travel_plans_plan_status_check;
alter table public.travel_plans add constraint travel_plans_plan_status_check check (plan_status in ('draft', 'planned', 'completed'));
alter table public.travel_plans drop constraint if exists travel_plans_valid_dates;
alter table public.travel_plans add constraint travel_plans_valid_dates check (end_date >= start_date and end_date <= start_date + 30);
alter table public.travel_plans drop constraint if exists travel_plans_remark_check;
alter table public.travel_plans add constraint travel_plans_remark_check check (remark is null or char_length(remark) <= 1000);
alter table public.plan_items drop constraint if exists plan_items_landmark_name_check;
alter table public.plan_items add constraint plan_items_landmark_name_check check (landmark_name is null or char_length(btrim(landmark_name)) between 1 and 100);
alter table public.plan_items drop constraint if exists plan_items_stay_duration_check;
alter table public.plan_items add constraint plan_items_stay_duration_check check (stay_duration between 15 and 1440);
alter table public.plan_items drop constraint if exists plan_items_note_check;
alter table public.plan_items add constraint plan_items_note_check check (note is null or char_length(note) <= 500);

create table if not exists public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_date date not null,
  event_type text not null default 'memo' check (event_type in ('travel', 'memo')),
  related_plan_id uuid references public.travel_plans(id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  description text check (description is null or char_length(description) <= 500)
);

alter table public.calendar_events drop constraint if exists calendar_events_title_check;
alter table public.calendar_events add constraint calendar_events_title_check check (char_length(btrim(title)) between 1 and 100);
alter table public.calendar_events drop constraint if exists calendar_events_description_check;
alter table public.calendar_events add constraint calendar_events_description_check check (description is null or char_length(description) <= 500);

-- 需求字段之外补充 user_id：天气记录也属于个人数据，才能落实“仅本人可读写”。
create table if not exists public.weather_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  city_name text not null,
  query_date date not null default current_date,
  weather_data jsonb not null default '{}'::jsonb check (jsonb_typeof(weather_data) = 'object'),
  update_time timestamptz not null default now(),
  unique (user_id, city_name, query_date)
);

create table if not exists public.user_favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  favorite_type text not null check (favorite_type in ('landmark', 'plan')),
  target_id uuid not null,
  city_name text,
  landmark_key text,
  landmark_name text,
  description text check (description is null or char_length(description) <= 500),
  model_url text,
  source text not null default 'manual' check (source in ('roam', 'manual')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, favorite_type, target_id)
);

alter table public.user_favorites add column if not exists city_name text;
alter table public.user_favorites add column if not exists landmark_key text;
alter table public.user_favorites add column if not exists landmark_name text;
alter table public.user_favorites add column if not exists description text;
alter table public.user_favorites add column if not exists model_url text;
alter table public.user_favorites add column if not exists source text not null default 'manual';
alter table public.user_favorites add column if not exists updated_at timestamptz not null default now();

create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  travel_preference jsonb not null default '{}'::jsonb check (jsonb_typeof(travel_preference) = 'object'),
  notification_switch boolean not null default true,
  theme text not null default 'warm' check (theme in ('warm', 'light', 'dark', 'system'))
);

-- 常用查询索引。
create index if not exists travel_plans_user_dates_idx on public.travel_plans (user_id, start_date, end_date);
create index if not exists plan_items_plan_sort_idx on public.plan_items (plan_id, sort_order);
create index if not exists plan_items_landmark_idx on public.plan_items (landmark_id);
create index if not exists calendar_events_user_date_idx on public.calendar_events (user_id, event_date);
create index if not exists calendar_events_plan_idx on public.calendar_events (related_plan_id);
create index if not exists weather_records_user_date_idx on public.weather_records (user_id, query_date desc);
create index if not exists user_favorites_user_type_idx on public.user_favorites (user_id, favorite_type, created_at desc);

-- 自动维护 updated_at / update_time。
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.set_weather_update_time()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.update_time = now();
  return new;
end;
$$;

drop trigger if exists travel_plans_set_updated_at on public.travel_plans;
create trigger travel_plans_set_updated_at
before update on public.travel_plans
for each row execute function public.set_updated_at();

drop trigger if exists weather_records_set_update_time on public.weather_records;
create trigger weather_records_set_update_time
before update on public.weather_records
for each row execute function public.set_weather_update_time();

-- 注册时自动创建档案和设置，客户端无需绕过 RLS 插入初始化数据。
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_profiles (id, account_name, nickname, selected_avatar, default_city)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'account_name', ''), nullif(new.raw_user_meta_data ->> 'nickname', ''), '旅行家'),
    coalesce(nullif(new.raw_user_meta_data ->> 'nickname', ''), '旅行家'),
    coalesce(nullif(new.raw_user_meta_data ->> 'selected_avatar', ''), 'corgi'),
    coalesce(nullif(new.raw_user_meta_data ->> 'default_city', ''), 'beijing')
  )
  on conflict (id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- 为执行迁移前已经存在的账号补齐档案和设置。
insert into public.user_profiles (id, account_name, nickname)
select
  id,
  coalesce(nullif(raw_user_meta_data ->> 'account_name', ''), nullif(raw_user_meta_data ->> 'nickname', ''), '旅行家'),
  coalesce(nullif(raw_user_meta_data ->> 'nickname', ''), '旅行家')
from auth.users
on conflict (id) do nothing;

insert into public.user_settings (user_id)
select id from auth.users
on conflict (user_id) do nothing;

-- 只返回账号名是否可用，不公开其他用户档案。
create or replace function public.is_account_name_available(candidate text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when candidate is null or char_length(normalize(btrim(candidate), NFKC)) not between 1 and 30 then false
    else not exists (
      select 1 from public.user_profiles
      where lower(normalize(btrim(account_name), NFKC)) = lower(normalize(btrim(candidate), NFKC))
    )
  end;
$$;

revoke all on function public.is_account_name_available(text) from public;
grant execute on function public.is_account_name_available(text) to anon, authenticated;

-- 所有个人表强制开启 RLS；共享地标只允许读取。
alter table public.landmarks enable row level security;
alter table public.user_profiles enable row level security;
alter table public.travel_plans enable row level security;
alter table public.plan_items enable row level security;
alter table public.calendar_events enable row level security;
alter table public.weather_records enable row level security;
alter table public.user_favorites enable row level security;
alter table public.user_settings enable row level security;

-- 明确撤销默认写权限，再按角色授予最小权限。
revoke all on table public.landmarks from anon, authenticated;
revoke all on table public.user_profiles from anon, authenticated;
revoke all on table public.travel_plans from anon, authenticated;
revoke all on table public.plan_items from anon, authenticated;
revoke all on table public.calendar_events from anon, authenticated;
revoke all on table public.weather_records from anon, authenticated;
revoke all on table public.user_favorites from anon, authenticated;
revoke all on table public.user_settings from anon, authenticated;

grant select on table public.landmarks to anon, authenticated;
grant select, insert, update, delete on table public.user_profiles to authenticated;
grant select, insert, update, delete on table public.travel_plans to authenticated;
grant select, insert, update, delete on table public.plan_items to authenticated;
grant select, insert, update, delete on table public.calendar_events to authenticated;
grant select, insert, update, delete on table public.weather_records to authenticated;
grant select, insert, update, delete on table public.user_favorites to authenticated;
grant select, insert, update, delete on table public.user_settings to authenticated;

-- 同名策略先删后建，确保本脚本可重复执行。
drop policy if exists "Landmarks are readable by everyone" on public.landmarks;
create policy "Landmarks are readable by everyone"
on public.landmarks for select to anon, authenticated
using (true);

-- 每个操作单独设置策略，写入同时检查 USING 与 WITH CHECK。
drop policy if exists "Users read own profile" on public.user_profiles;
drop policy if exists "Users insert own profile" on public.user_profiles;
drop policy if exists "Users update own profile" on public.user_profiles;
drop policy if exists "Users delete own profile" on public.user_profiles;
create policy "Users read own profile" on public.user_profiles for select to authenticated using ((select auth.uid()) = id);
create policy "Users insert own profile" on public.user_profiles for insert to authenticated with check ((select auth.uid()) = id);
create policy "Users update own profile" on public.user_profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "Users delete own profile" on public.user_profiles for delete to authenticated using ((select auth.uid()) = id);

drop policy if exists "Users read own plans" on public.travel_plans;
drop policy if exists "Users insert own plans" on public.travel_plans;
drop policy if exists "Users update own plans" on public.travel_plans;
drop policy if exists "Users delete own plans" on public.travel_plans;
create policy "Users read own plans" on public.travel_plans for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users insert own plans" on public.travel_plans for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users update own plans" on public.travel_plans for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users delete own plans" on public.travel_plans for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Users read own plan items" on public.plan_items;
drop policy if exists "Users insert own plan items" on public.plan_items;
drop policy if exists "Users update own plan items" on public.plan_items;
drop policy if exists "Users delete own plan items" on public.plan_items;
create policy "Users read own plan items" on public.plan_items for select to authenticated
using (exists (select 1 from public.travel_plans p where p.id = plan_id and p.user_id = (select auth.uid())));
create policy "Users insert own plan items" on public.plan_items for insert to authenticated
with check (exists (select 1 from public.travel_plans p where p.id = plan_id and p.user_id = (select auth.uid())));
create policy "Users update own plan items" on public.plan_items for update to authenticated
using (exists (select 1 from public.travel_plans p where p.id = plan_id and p.user_id = (select auth.uid())))
with check (exists (select 1 from public.travel_plans p where p.id = plan_id and p.user_id = (select auth.uid())));
create policy "Users delete own plan items" on public.plan_items for delete to authenticated
using (exists (select 1 from public.travel_plans p where p.id = plan_id and p.user_id = (select auth.uid())));

drop policy if exists "Users read own calendar events" on public.calendar_events;
drop policy if exists "Users insert own calendar events" on public.calendar_events;
drop policy if exists "Users update own calendar events" on public.calendar_events;
drop policy if exists "Users delete own calendar events" on public.calendar_events;
create policy "Users read own calendar events" on public.calendar_events for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users insert own calendar events" on public.calendar_events for insert to authenticated
with check ((select auth.uid()) = user_id and (related_plan_id is null or exists (select 1 from public.travel_plans p where p.id = related_plan_id and p.user_id = (select auth.uid()))));
create policy "Users update own calendar events" on public.calendar_events for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id and (related_plan_id is null or exists (select 1 from public.travel_plans p where p.id = related_plan_id and p.user_id = (select auth.uid()))));
create policy "Users delete own calendar events" on public.calendar_events for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Users read own weather records" on public.weather_records;
drop policy if exists "Users insert own weather records" on public.weather_records;
drop policy if exists "Users update own weather records" on public.weather_records;
drop policy if exists "Users delete own weather records" on public.weather_records;
create policy "Users read own weather records" on public.weather_records for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users insert own weather records" on public.weather_records for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users update own weather records" on public.weather_records for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users delete own weather records" on public.weather_records for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Users read own favorites" on public.user_favorites;
drop policy if exists "Users insert own favorites" on public.user_favorites;
drop policy if exists "Users update own favorites" on public.user_favorites;
drop policy if exists "Users delete own favorites" on public.user_favorites;
create policy "Users read own favorites" on public.user_favorites for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users insert own favorites" on public.user_favorites for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users update own favorites" on public.user_favorites for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users delete own favorites" on public.user_favorites for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Users read own settings" on public.user_settings;
drop policy if exists "Users insert own settings" on public.user_settings;
drop policy if exists "Users update own settings" on public.user_settings;
drop policy if exists "Users delete own settings" on public.user_settings;
create policy "Users read own settings" on public.user_settings for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users insert own settings" on public.user_settings for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users update own settings" on public.user_settings for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users delete own settings" on public.user_settings for delete to authenticated using ((select auth.uid()) = user_id);

commit;
