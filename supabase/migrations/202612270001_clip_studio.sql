-- MetroSchedule AI Clip Studio
create table if not exists public.clip_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  channel_id uuid references public.youtube_channels(id) on delete set null,
  source_type text not null check (source_type in ('upload','youtube')),
  source_youtube_video_id text,
  source_title text not null,
  source_storage_path text not null,
  source_filename text not null,
  source_mime_type text not null,
  source_size_bytes bigint not null check (source_size_bytes > 0),
  status text not null default 'queued' check (status in ('queued','processing','completed','failed')),
  transcript text,
  video_duration_seconds integer,
  clips jsonb not null default '[]'::jsonb,
  summary text,
  error_message text,
  attempt_count integer not null default 0,
  max_attempts integer not null default 3,
  worker_lock_id text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists clip_jobs_user_created_idx on public.clip_jobs(user_id, created_at desc);
create index if not exists clip_jobs_queue_idx on public.clip_jobs(status, created_at) where status = 'queued';
alter table public.clip_jobs enable row level security;
drop policy if exists "Users can read their own clip jobs" on public.clip_jobs;
create policy "Users can read their own clip jobs" on public.clip_jobs for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Users can create their own clip jobs" on public.clip_jobs;
create policy "Users can create their own clip jobs" on public.clip_jobs for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users can update their own clip jobs" on public.clip_jobs;
create policy "Users can update their own clip jobs" on public.clip_jobs for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('clip-sources', 'clip-sources', false, 2147483648, array['video/mp4','video/quicktime','video/webm','video/x-matroska','video/x-msvideo']),
  ('clip-exports', 'clip-exports', false, 524288000, array['video/mp4'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "Users upload their own clip sources" on storage.objects;
create policy "Users upload their own clip sources" on storage.objects for insert to authenticated with check (bucket_id = 'clip-sources' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "Users read their own clip sources" on storage.objects;
create policy "Users read their own clip sources" on storage.objects for select to authenticated using (bucket_id = 'clip-sources' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "Users delete their own clip sources" on storage.objects;
create policy "Users delete their own clip sources" on storage.objects for delete to authenticated using (bucket_id = 'clip-sources' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "Users read their own clip exports" on storage.objects;
create policy "Users read their own clip exports" on storage.objects for select to authenticated using (bucket_id = 'clip-exports' and (storage.foldername(name))[1] = auth.uid()::text);
create or replace function public.claim_due_clip_jobs(p_worker_id text, p_limit integer default 1)
returns setof public.clip_jobs language plpgsql security definer set search_path = public as $$
begin
  return query
  with picked as (
    select id from public.clip_jobs where status = 'queued' and attempt_count < max_attempts
    order by created_at for update skip locked limit greatest(1, least(coalesce(p_limit, 1), 3))
  )
  update public.clip_jobs j set status = 'processing', worker_lock_id = p_worker_id,
    attempt_count = j.attempt_count + 1, started_at = now(), updated_at = now(), error_message = null
  from picked where j.id = picked.id returning j.*;
end;
$$;
revoke all on function public.claim_due_clip_jobs(text, integer) from public, anon, authenticated;
grant execute on function public.claim_due_clip_jobs(text, integer) to service_role;
