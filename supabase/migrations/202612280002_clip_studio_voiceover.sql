-- Clip Studio can optionally caption a creator-recorded voice-over instead of original speech.
alter table public.clip_jobs add column if not exists voiceover_storage_path text;
alter table public.clip_jobs add column if not exists voiceover_filename text;
alter table public.clip_jobs add column if not exists voiceover_mime_type text;
alter table public.clip_jobs add column if not exists voiceover_size_bytes bigint;
alter table public.clip_jobs add column if not exists original_audio_volume integer not null default 20 check (original_audio_volume between 0 and 100);
alter table storage.buckets alter column allowed_mime_types set default null;
update storage.buckets set allowed_mime_types=array['video/mp4','video/quicktime','video/webm','video/x-matroska','video/x-msvideo','audio/webm','audio/mp4','audio/mpeg','audio/wav','audio/ogg']
where id='clip-sources';
