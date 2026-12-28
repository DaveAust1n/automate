-- MetroSchedule Caption Studio jobs and private media storage.
create table if not exists public.caption_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_title text not null,
  source_storage_path text not null,
  source_filename text not null,
  source_mime_type text not null,
  source_size_bytes bigint not null check (source_size_bytes > 0),
  voiceover_storage_path text,
  voiceover_filename text,
  voiceover_mime_type text,
  voiceover_size_bytes bigint,
  audio_mode text not null default 'original' check (audio_mode in ('original','voiceover')),
  original_audio_volume integer not null default 20 check (original_audio_volume between 0 and 100),
  status text not null default 'queued' check (status in ('queued','processing','completed','failed')),
  transcript text,
  transcript_segments jsonb not null default '[]'::jsonb,
  caption_style jsonb,
  export_storage_path text,
  video_duration_seconds integer,
  error_message text,
  attempt_count integer not null default 0,
  max_attempts integer not null default 3,
  worker_lock_id text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint caption_voiceover_required check (audio_mode <> 'voiceover' or voiceover_storage_path is not null)
);
create index if not exists caption_jobs_user_created_idx on public.caption_jobs(user_id,created_at desc);
create index if not exists caption_jobs_queue_idx on public.caption_jobs(status,created_at) where status='queued';
alter table public.caption_jobs enable row level security;
drop policy if exists "Users read their own caption jobs" on public.caption_jobs;
create policy "Users read their own caption jobs" on public.caption_jobs for select to authenticated using (auth.uid()=user_id);
revoke all on public.caption_jobs from anon,authenticated;
grant select on public.caption_jobs to authenticated;
grant all on public.caption_jobs to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values
 ('caption-sources','caption-sources',false,2147483648,array['video/mp4','video/quicktime','video/webm','video/x-matroska','video/x-msvideo','audio/webm','audio/mp4','audio/mpeg','audio/wav','audio/ogg']),
 ('caption-exports','caption-exports',false,524288000,array['video/mp4'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists "Users upload their own caption sources" on storage.objects;
create policy "Users upload their own caption sources" on storage.objects for insert to authenticated with check(bucket_id='caption-sources' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "Users read their own caption sources" on storage.objects;
create policy "Users read their own caption sources" on storage.objects for select to authenticated using(bucket_id='caption-sources' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "Users delete their own caption sources" on storage.objects;
create policy "Users delete their own caption sources" on storage.objects for delete to authenticated using(bucket_id='caption-sources' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "Users read their own caption exports" on storage.objects;
create policy "Users read their own caption exports" on storage.objects for select to authenticated using(bucket_id='caption-exports' and (storage.foldername(name))[1]=auth.uid()::text);
create or replace function public.claim_due_caption_jobs(p_worker_id text,p_limit integer default 1)
returns setof public.caption_jobs language plpgsql security invoker set search_path=public as $caption$
begin
 return query
 with picked as (
  select id from public.caption_jobs
  where (status='queued' or (status='processing' and updated_at<now()-interval '30 minutes'))
    and attempt_count<max_attempts
  order by created_at for update skip locked limit greatest(1,least(coalesce(p_limit,1),2))
 )
 update public.caption_jobs j set status='processing',worker_lock_id=p_worker_id,
  attempt_count=j.attempt_count+1,started_at=now(),updated_at=now(),error_message=null
 from picked where j.id=picked.id returning j.*;
end;
$caption$;
revoke all on function public.claim_due_caption_jobs(text,integer) from public,anon,authenticated;
grant execute on function public.claim_due_caption_jobs(text,integer) to service_role;
