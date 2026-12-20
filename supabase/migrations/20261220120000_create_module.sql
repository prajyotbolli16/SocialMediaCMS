create extension if not exists pgcrypto;

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  caption text not null default '',
  hashtags text[] not null default '{}',
  status text not null default 'draft'
    check (status in ('draft', 'scheduled', 'publishing', 'published', 'partial', 'failed', 'cancelled')),
  scheduled_at_utc timestamptz,
  platform_settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check (char_length(caption) <= 5000),
  check (cardinality(hashtags) <= 30),
  check ((status = 'scheduled') = (scheduled_at_utc is not null))
);

create table if not exists public.media (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  cloudinary_public_id text not null unique,
  secure_url text not null,
  resource_type text not null check (resource_type in ('image', 'video')),
  format text not null,
  bytes bigint not null check (bytes > 0),
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  duration_seconds numeric,
  deleting boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  check (
    (resource_type = 'image' and format in ('jpg', 'jpeg', 'png', 'webp'))
    or (resource_type = 'video' and format in ('mp4', 'mov', 'webm'))
  ),
  check (
    (resource_type = 'image' and bytes <= 20971520)
    or (resource_type = 'video' and bytes <= 209715200)
  ),
  check (secure_url like 'https://res.cloudinary.com/%'),
  check (cloudinary_public_id like 'users/' || user_id::text || '/uploads/%'),
  check (duration_seconds is null or (duration_seconds > 0 and duration_seconds <= 180)),
  check (resource_type = 'video' or duration_seconds is null)
);

create table if not exists public.social_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null check (platform in ('instagram', 'linkedin', 'tiktok')),
  account_id text not null,
  handle text not null,
  display_name text not null,
  is_mock boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, platform, account_id)
);

create table if not exists public.post_media (
  post_id uuid not null,
  media_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  position integer not null check (position >= 0),
  primary key (post_id, media_id),
  unique (post_id, position),
  foreign key (post_id, user_id) references public.posts(id, user_id) on delete cascade,
  foreign key (media_id, user_id) references public.media(id, user_id) on delete cascade
);

create table if not exists public.post_targets (
  post_id uuid not null,
  social_account_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'published', 'failed')),
  platform_result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (post_id, social_account_id),
  foreign key (post_id, user_id) references public.posts(id, user_id) on delete cascade,
  foreign key (social_account_id, user_id)
    references public.social_accounts(id, user_id) on delete cascade
);

create index if not exists posts_user_status_updated_idx
  on public.posts (user_id, status, updated_at desc);
create index if not exists media_user_created_idx
  on public.media (user_id, created_at desc);
create index if not exists post_media_order_idx
  on public.post_media (post_id, position);
create index if not exists post_targets_user_post_idx
  on public.post_targets (user_id, post_id);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists posts_set_updated_at on public.posts;
create trigger posts_set_updated_at
before update on public.posts
for each row execute function public.set_updated_at();

alter table public.posts enable row level security;
alter table public.media enable row level security;
alter table public.social_accounts enable row level security;
alter table public.post_media enable row level security;
alter table public.post_targets enable row level security;

drop policy if exists "posts_select_own" on public.posts;
create policy "posts_select_own" on public.posts
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "posts_insert_own" on public.posts;
create policy "posts_insert_own" on public.posts
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "posts_update_own" on public.posts;
create policy "posts_update_own" on public.posts
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
drop policy if exists "posts_delete_own" on public.posts;
create policy "posts_delete_own" on public.posts
  for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists "media_select_own" on public.media;
create policy "media_select_own" on public.media
  for select to authenticated using (user_id = (select auth.uid()) and not deleting);
drop policy if exists "social_accounts_select_own" on public.social_accounts;
create policy "social_accounts_select_own" on public.social_accounts
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "social_accounts_insert_own" on public.social_accounts;
create policy "social_accounts_insert_own" on public.social_accounts
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "social_accounts_delete_own" on public.social_accounts;
create policy "social_accounts_delete_own" on public.social_accounts
  for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists "post_media_select_own" on public.post_media;
create policy "post_media_select_own" on public.post_media
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "post_media_insert_own" on public.post_media;
create policy "post_media_insert_own" on public.post_media
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.posts p
      where p.id = post_id and p.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.media m
      where m.id = media_id and m.user_id = (select auth.uid())
    )
  );
drop policy if exists "post_media_delete_own" on public.post_media;
create policy "post_media_delete_own" on public.post_media
  for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists "post_targets_select_own" on public.post_targets;
create policy "post_targets_select_own" on public.post_targets
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "post_targets_insert_own" on public.post_targets;
create policy "post_targets_insert_own" on public.post_targets
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.posts p
      where p.id = post_id and p.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.social_accounts a
      where a.id = social_account_id and a.user_id = (select auth.uid())
    )
  );
drop policy if exists "post_targets_delete_own" on public.post_targets;
create policy "post_targets_delete_own" on public.post_targets
  for delete to authenticated using (user_id = (select auth.uid()));

create or replace function public.save_post(
  p_post_id uuid,
  p_caption text,
  p_hashtags text[],
  p_status text,
  p_scheduled_at_utc timestamptz,
  p_media_ids uuid[],
  p_social_account_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  saved_post_id uuid;
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_status not in ('draft', 'scheduled') then
    raise exception 'Invalid post status' using errcode = '22023';
  end if;
  if (p_status = 'scheduled') <> (p_scheduled_at_utc is not null) then
    raise exception 'Scheduled posts require a scheduled time' using errcode = '22023';
  end if;
  if p_status = 'scheduled' and p_scheduled_at_utc < now() + interval '5 minutes' then
    raise exception 'Scheduled time must be at least five minutes in the future' using errcode = '22023';
  end if;
  if cardinality(coalesce(p_media_ids, '{}'::uuid[])) <> (
    select count(distinct requested.id)
    from unnest(coalesce(p_media_ids, '{}'::uuid[])) as requested(id)
  ) then
    raise exception 'Duplicate media ids are not allowed' using errcode = '22023';
  end if;
  if cardinality(coalesce(p_social_account_ids, '{}'::uuid[])) <> (
    select count(distinct requested.id)
    from unnest(coalesce(p_social_account_ids, '{}'::uuid[])) as requested(id)
  ) then
    raise exception 'Duplicate account ids are not allowed' using errcode = '22023';
  end if;
  if cardinality(coalesce(p_media_ids, '{}'::uuid[])) > 10
    or cardinality(coalesce(p_social_account_ids, '{}'::uuid[])) > 10 then
    raise exception 'Too many selected resources' using errcode = '22023';
  end if;

  if p_post_id is null then
    insert into public.posts (user_id, caption, hashtags, status, scheduled_at_utc)
    values (
      current_user_id,
      coalesce(p_caption, ''),
      coalesce(p_hashtags, '{}'),
      p_status,
      p_scheduled_at_utc
    )
    returning id into saved_post_id;
  else
    update public.posts
    set caption = coalesce(p_caption, ''),
        hashtags = coalesce(p_hashtags, '{}'),
        status = p_status,
        scheduled_at_utc = p_scheduled_at_utc
    where id = p_post_id and user_id = current_user_id and status = 'draft'
    returning id into saved_post_id;

    if saved_post_id is null then
      raise exception 'Post not found' using errcode = 'P0002';
    end if;
  end if;

  perform m.id
  from public.media m
  where m.id = any(coalesce(p_media_ids, '{}'::uuid[]))
    and m.user_id = current_user_id
    and not m.deleting
  for update;
  if (
    select count(*)
    from public.media m
    where m.id = any(coalesce(p_media_ids, '{}'::uuid[]))
      and m.user_id = current_user_id
      and not m.deleting
  ) <> cardinality(coalesce(p_media_ids, '{}'::uuid[])) then
    raise exception 'Media is unavailable' using errcode = '42501';
  end if;
  if exists (
    select 1
    from unnest(coalesce(p_social_account_ids, '{}'::uuid[])) requested(id)
    left join public.social_accounts a on a.id = requested.id and a.user_id = current_user_id
    where a.id is null
  ) then
    raise exception 'Account is unavailable' using errcode = '42501';
  end if;

  delete from public.post_media where post_id = saved_post_id;
  insert into public.post_media (post_id, media_id, user_id, position)
  select saved_post_id, requested.id, current_user_id, requested.position::integer - 1
  from unnest(coalesce(p_media_ids, '{}'::uuid[])) with ordinality requested(id, position);

  delete from public.post_targets where post_id = saved_post_id;
  insert into public.post_targets (post_id, social_account_id, user_id)
  select saved_post_id, requested.id, current_user_id
  from unnest(coalesce(p_social_account_ids, '{}'::uuid[])) requested(id);

  return saved_post_id;
end;
$$;

create or replace function public.reserve_media_delete(p_media_id uuid)
returns table (id uuid, cloudinary_public_id text, resource_type text)
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  perform 1
  from public.media m
  where m.id = p_media_id and m.user_id = current_user_id
  for update;
  if not found then
    raise exception 'Media not found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.post_media pm where pm.media_id = p_media_id) then
    raise exception 'Media is attached to a post' using errcode = '23503';
  end if;

  update public.media m
  set deleting = true
  where m.id = p_media_id and m.user_id = current_user_id;

  return query
  select m.id, m.cloudinary_public_id, m.resource_type
  from public.media m
  where m.id = p_media_id and m.user_id = current_user_id;
end;
$$;

create or replace function public.release_media_delete(p_media_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  update public.media
  set deleting = false
  where id = p_media_id and user_id = current_user_id and deleting = true;
  return found;
end;
$$;

create or replace function public.complete_media_delete(p_media_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  delete from public.media m
  where m.id = p_media_id
    and m.user_id = current_user_id
    and m.deleting = true
    and not exists (
      select 1 from public.post_media pm where pm.media_id = p_media_id
    );
  return found;
end;
$$;

grant select, delete on public.posts to authenticated;
grant select on public.media to authenticated;
revoke insert, delete on public.media from anon, authenticated;
grant insert on public.media to service_role;
grant select, insert, delete on public.social_accounts to authenticated;
grant select on public.post_media to authenticated;
grant select on public.post_targets to authenticated;
revoke all on function public.save_post(uuid, text, text[], text, timestamptz, uuid[], uuid[])
  from public;
grant execute on function public.save_post(uuid, text, text[], text, timestamptz, uuid[], uuid[])
  to authenticated;
revoke all on function public.reserve_media_delete(uuid) from public;
revoke all on function public.release_media_delete(uuid) from public;
revoke all on function public.complete_media_delete(uuid) from public;
grant execute on function public.reserve_media_delete(uuid) to authenticated;
grant execute on function public.release_media_delete(uuid) to authenticated;
grant execute on function public.complete_media_delete(uuid) to authenticated;
