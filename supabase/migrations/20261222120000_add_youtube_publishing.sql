alter table public.social_accounts
  drop constraint if exists social_accounts_platform_check;

alter table public.social_accounts
  add constraint social_accounts_platform_check
  check (platform in ('instagram', 'linkedin', 'tiktok', 'youtube'));

alter table public.social_accounts
  add column if not exists youtube_channel_id text,
  add column if not exists youtube_channel_title text,
  add column if not exists encrypted_refresh_token text,
  add column if not exists token_expires_at timestamptz;

alter table public.social_accounts
  add constraint social_accounts_youtube_credentials_check
  check (
    platform <> 'youtube'
    or (
      youtube_channel_id is not null
      and youtube_channel_title is not null
      and encrypted_refresh_token is not null
    )
  );

create index if not exists social_accounts_youtube_user_idx
  on public.social_accounts (user_id, youtube_channel_id)
  where platform = 'youtube';

create table if not exists public.youtube_oauth_states (
  state_hash text primary key check (state_hash ~ '^[a-f0-9]{64}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists youtube_oauth_states_expiry_idx
  on public.youtube_oauth_states (expires_at);

alter table public.youtube_oauth_states enable row level security;

alter table public.post_targets
  add column if not exists video_id text,
  add column if not exists video_url text,
  add column if not exists upload_status text not null default 'pending',
  add column if not exists upload_progress integer not null default 0,
  add column if not exists scheduled_publication_at timestamptz,
  add column if not exists error_message text;

alter table public.post_targets
  add constraint post_targets_upload_status_check
  check (upload_status in ('pending', 'processing', 'uploaded', 'scheduled', 'published', 'failed')),
  add constraint post_targets_upload_progress_check
  check (upload_progress between 0 and 100),
  add constraint post_targets_youtube_video_url_check
  check (video_url is null or video_url ~ '^https://www\.youtube\.com/watch\?v=[A-Za-z0-9_-]+$');

create unique index if not exists post_targets_youtube_video_id_idx
  on public.post_targets (video_id)
  where video_id is not null;
create index if not exists post_targets_youtube_status_idx
  on public.post_targets (user_id, upload_status, created_at desc);

revoke all on public.youtube_oauth_states from anon, authenticated;
grant all on public.youtube_oauth_states to service_role;

revoke select on public.social_accounts from authenticated;
grant select (
  id,
  user_id,
  platform,
  account_id,
  handle,
  display_name,
  is_mock,
  created_at,
  youtube_channel_id,
  youtube_channel_title
) on public.social_accounts to authenticated;

revoke insert on public.social_accounts from authenticated;
revoke delete on public.social_accounts from authenticated;
grant insert (
  user_id,
  platform,
  account_id,
  handle,
  display_name,
  is_mock
) on public.social_accounts to authenticated;

revoke select (encrypted_refresh_token) on public.social_accounts from authenticated;
revoke insert (encrypted_refresh_token, token_expires_at) on public.social_accounts from authenticated;
revoke update on public.social_accounts from anon, authenticated;

grant select on public.post_targets to authenticated;
