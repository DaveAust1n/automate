-- Clip Studio policy and queue index tuning
drop policy if exists "Users can read their own clip jobs" on public.clip_jobs;
create policy "Users can read their own clip jobs"
on public.clip_jobs for select to authenticated
using ((select auth.uid()) = user_id);
create index if not exists clip_jobs_channel_id_idx on public.clip_jobs(channel_id);
create index if not exists clip_jobs_queue_recovery_idx
on public.clip_jobs(status, updated_at, created_at)
where status in ('queued','processing');
