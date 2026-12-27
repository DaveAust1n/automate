-- Persist the modalities used by each Clip Studio analysis run.
alter table public.clip_jobs
  add column if not exists analysis_metadata jsonb not null default '{}'::jsonb;

comment on column public.clip_jobs.analysis_metadata is
  'Non-sensitive processing metadata such as visual analysis status and sampled frame count.';
