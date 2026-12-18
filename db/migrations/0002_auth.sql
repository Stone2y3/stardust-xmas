-- Apply after 0001. Only the server role may access album data.
create table if not exists public.album_users (
  id uuid primary key default gen_random_uuid(),
  username text unique not null check (char_length(username) between 2 and 24),
  password_hash text not null,
  banned boolean not null default false,
  session_version uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now()
);
create table if not exists public.album_invites (
  id uuid primary key,
  code_hash text unique not null,
  used_by uuid unique references public.album_users(id),
  used_at timestamptz,
  disabled boolean not null default false,
  created_at timestamptz not null default now(),
  check ((used_by is null) = (used_at is null))
);
alter table public.album_users enable row level security;
alter table public.album_invites enable row level security;
revoke all on public.album_users, public.album_invites from public, anon, authenticated;
grant select, insert, update on public.album_users, public.album_invites to service_role;

-- Normalize usernames in the API before invoking this function. Row lock and
-- uniqueness checks share a transaction, so a failed insert never consumes a code.
create or replace function public.album_register(p_hash text, p_name text, p_password_hash text)
returns table(id uuid, username text, session_version uuid)
language plpgsql security invoker set search_path = '' as $$
declare
  invitation uuid;
  member public.album_users%rowtype;
begin
  select i.id into invitation from public.album_invites i
    where i.code_hash = p_hash and not i.disabled and i.used_by is null for update;
  if not found then
    raise exception 'invalid invite' using errcode = 'P1001';
  end if;
  insert into public.album_users(username,password_hash) values(p_name,p_password_hash)
    returning * into member;
  update public.album_invites i set used_by = member.id, used_at = now() where i.id = invitation;
  return query select member.id, member.username, member.session_version;
end;
$$;

alter table public.album_settings
  add column if not exists global_limit integer not null default 300 check (global_limit > 0),
  add column if not exists user_limit integer not null default 1 check (user_limit > 0);
alter table public.album_photos
  add column if not exists owner_id uuid references public.album_users(id),
  add column if not exists thumbnail_key text unique,
  add column if not exists hidden boolean not null default false;
create index if not exists album_visibility_order on public.album_photos(hidden,created_at desc,id desc);
create index if not exists album_owner_order on public.album_photos(owner_id,created_at desc,id desc);

-- The trigger installed by 0001 calls this function. Hidden photos still occupy space.
create or replace function public.album_photos_enforce_limit()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  limits public.album_settings%rowtype;
begin
  perform pg_advisory_xact_lock(6210467182371849);
  select * into strict limits from public.album_settings where id = 1 for share;
  if (select count(*) from public.album_photos) >= limits.global_limit then
    raise exception 'album photo limit reached' using errcode = 'P1002';
  end if;
  if new.owner_id is not null then
    perform 1 from public.album_users u where u.id = new.owner_id and not u.banned for share;
    if not found then
      raise exception 'account unavailable' using errcode = 'P1003';
    end if;
    if (select count(*) from public.album_photos where owner_id = new.owner_id) >= limits.user_limit then
      raise exception 'user photo limit reached' using errcode = 'P1004';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.album_stats(p_owner uuid)
returns table(greeting text, global_limit integer, user_limit integer,
              total bigint, published bigint, owned bigint)
language sql stable security invoker set search_path = '' as $$
  select s.greeting, s.global_limit, s.user_limit,
         (select count(*) from public.album_photos),
         (select count(*) from public.album_photos where not hidden),
         (select count(*) from public.album_photos where owner_id = p_owner)
    from public.album_settings s where s.id = 1;
$$;
revoke execute on function public.album_register(text,text,text), public.album_stats(uuid)
  from public, anon, authenticated;
grant execute on function public.album_register(text,text,text), public.album_stats(uuid) to service_role;
