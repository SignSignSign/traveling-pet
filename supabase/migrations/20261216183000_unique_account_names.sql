-- 注册账号名全服唯一：统一格式后按英文大小写不敏感处理。
-- 若已有重名，迁移会明确失败，不会自动删除或修改任何账号。
begin;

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

insert into public.user_profiles (id, account_name, nickname)
select
  id,
  coalesce(nullif(raw_user_meta_data ->> 'account_name', ''), nullif(raw_user_meta_data ->> 'nickname', ''), '旅行家'),
  coalesce(nullif(raw_user_meta_data ->> 'nickname', ''), '旅行家')
from auth.users
on conflict (id) do nothing;

alter table public.user_profiles alter column account_name set not null;
alter table public.user_profiles drop constraint if exists user_profiles_account_name_check;
alter table public.user_profiles add constraint user_profiles_account_name_check
  check (char_length(btrim(account_name)) between 1 and 30);

do $$
begin
  if exists (
    select 1
    from public.user_profiles
    group by lower(normalize(btrim(account_name), NFKC))
    having count(*) > 1
  ) then
    raise exception '检测到历史重名账号。请先人工核对账号，再执行唯一账号名迁移。';
  end if;
end;
$$;

create unique index if not exists user_profiles_account_name_unique_idx
  on public.user_profiles (lower(normalize(btrim(account_name), NFKC)));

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

commit;
