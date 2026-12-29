-- Private, account-scoped editing preferences and learned Clip Studio profile.
create table if not exists public.creator_clip_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  preferences jsonb not null default '{"preferredDuration":"auto","pacing":"balanced","hookStyle":"auto"}'::jsonb
    check (jsonb_typeof(preferences) = 'object'),
  learned_profile jsonb not null default '{}'::jsonb
    check (jsonb_typeof(learned_profile) = 'object'),
  feedback_count integer not null default 0 check (feedback_count >= 0),
  updated_at timestamptz not null default now()
);
alter table public.creator_clip_preferences enable row level security;
drop policy if exists "Users can read their own creator clip preferences" on public.creator_clip_preferences;
create policy "Users can read their own creator clip preferences"
  on public.creator_clip_preferences for select to authenticated
  using ((select auth.uid()) = user_id);
revoke all on public.creator_clip_preferences from anon, authenticated;
grant select on public.creator_clip_preferences to authenticated;
grant all on public.creator_clip_preferences to service_role;
