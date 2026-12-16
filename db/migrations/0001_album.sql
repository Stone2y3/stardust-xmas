-- 星尘成树（Stardust Noel）云端相册数据库结构
-- 该迁移由 EdgeOne Makers 在部署时执行，可重复运行。
--
-- 访问模型：
--   1. 两张表都启用 RLS，且不创建任何策略；只有服务端 Functions 使用的
--      secret key（service_role）可以访问，浏览器端永远不直接访问数据库。
--   2. 照片文件保存在 EdgeOne Blob 中，这里只保存元数据。
--   3. 最多 8 张照片的规则在数据库层通过触发器强制执行，避免并发上传绕过上限。

create table if not exists public.album_photos (
  id uuid primary key,
  object_key text not null unique,
  caption text not null default '',
  content_type text not null,
  size_bytes integer not null,
  created_at timestamptz not null default now(),
  constraint album_photos_caption_length check (char_length(caption) <= 66),
  constraint album_photos_content_type check (content_type = 'image/jpeg'),
  constraint album_photos_size_bytes check (size_bytes > 0 and size_bytes <= 4194304)
);

create table if not exists public.album_settings (
  id smallint primary key,
  greeting text not null,
  updated_at timestamptz not null default now(),
  constraint album_settings_single_row check (id = 1),
  constraint album_settings_greeting_length check (char_length(greeting) <= 90)
);

insert into public.album_settings (id, greeting)
values (1, E'愿你的每一个冬天，都有星光，\n也有人陪你看雪。')
on conflict (id) do nothing;

-- 对所有客户端角色关闭访问；服务端 secret key 会绕过 RLS。
alter table public.album_photos enable row level security;
alter table public.album_settings enable row level security;

-- 强制最多 8 张照片：事务级 advisory lock 会把并发插入串行化。
create or replace function public.album_photos_enforce_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(6210467182371849);
  if (select count(*) from public.album_photos) >= 8 then
    raise exception 'album photo limit reached' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists album_photos_enforce_limit on public.album_photos;
create trigger album_photos_enforce_limit
before insert on public.album_photos
for each row execute function public.album_photos_enforce_limit();

-- 祝福最后修改时间由数据库维护。
create or replace function public.album_settings_touch()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists album_settings_touch on public.album_settings;
create trigger album_settings_touch
before update on public.album_settings
for each row execute function public.album_settings_touch();
