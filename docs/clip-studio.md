# Clip Studio

Clip Studio turns long-form videos into a ranked set of short-form edits.

## Creator workflow

1. Choose a synced video from the creator's connected YouTube channel, or choose a standalone upload.
2. Upload the original source file. A YouTube URL is used only to identify a video in the creator's own synced channel library; MetroSchedule does not download video media from YouTube.
3. The API creates a tenant-owned clip_jobs record.
4. The long-running worker downloads the private source object, extracts audio, transcribes it in short chunks, samples up to 36 timestamped video frames, and sends transcript plus visual observations to MetroSchedule AI. Visual analysis uses Gemini when GEMINI_API_KEY is configured; transcription-only analysis remains available as a fallback.
5. AI returns up to eight standalone clip candidates with validated source-relative timestamps, hooks, editorial scores, reasons and suggested captions.
6. FFmpeg renders vertical MP4 files, attempts to burn subtitles from the transcript, and stores exports in a private bucket.
7. The dashboard polls job status and displays signed, short-lived download links.
8. The creator marks suggestions as a good fit or not a fit. MetroSchedule stores this feedback with the project and includes recent preferences in future clip-selection prompts.

## Infrastructure

- clip_jobs: tenant-owned job state, transcript, clip metadata and worker lock.
- clip-sources: private source-video bucket.
- clip-exports: private rendered-MP4 bucket.
- API routes: POST /clips/jobs, GET /clips/jobs, and worker-only POST /internal/clips/analyse.
- Worker queue: claim_due_clip_jobs RPC; stale processing jobs are reclaimable after 30 minutes.
- Transcription: Groq speech transcription endpoint, called only from the worker.
- Visual understanding: timestamped frame sampling with Gemini vision (default model gemini-2.5-flash), capped by CLIP_MAX_VISUAL_FRAMES (default 24, maximum 36). Visual failures fall back to transcript-only analysis.
- Reasoning: the existing provider-independent askWithFallback AI router, augmented with recent creator feedback and explicit hook/context/completeness/visual-interest evaluation.
- Rendering: pinned ffmpeg-static binary in the long-running worker.

## Environment

Set on the API service:
- Existing Supabase server credentials.
- Existing GROQ_API_KEY or another configured AI provider for clip reasoning.

Set on the worker service:
- SUPABASE_URL
- SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY)
- API_PUBLIC_URL
- GROQ_API_KEY (required for speech transcription)
- GEMINI_API_KEY (recommended for visual understanding; without it, clipping falls back to transcript-only analysis)
- Optional CLIP_VISION_MODEL (defaults to gemini-2.5-flash)
- Optional CLIP_MAX_VISUAL_FRAMES (defaults to 24; maximum 36)
- Optional GROQ_TRANSCRIPTION_MODEL (defaults to whisper-large-v3-turbo)
- Optional CLIP_WORKER_POLL_MS (defaults to 12000)

Never expose service-role keys or the Groq key to the browser.

## Deployment order

1. Apply supabase/migrations/202612270001_clip_studio.sql.
2. Deploy the API from this branch.
3. Deploy/restart the long-running worker with the new worker code and environment variables.
4. Deploy the web app with tus-js-client installed.
5. Verify an upload, a completed job, a private export and cross-user isolation before announcing availability.

## Editorial and rights boundaries

- Only process videos the account owner owns or has permission to edit.
- The YouTube source selector checks that the selected video belongs to the connected channel, then asks the creator for the original file.
- No generic YouTube downloader is used.
- Scores describe editorial suitability, not predicted views or virality.
- Creator feedback is prompt-level personalisation, not model fine-tuning. It changes future suggestions for that account without training a shared model.
- Center-crop vertical framing is the initial default. It does not yet perform face-aware reframing or a full timeline editor.
- Generated clip captions are suggestions; burned subtitles are based on detected speech segments and may need review.
- The creator must review each export before publishing.

## Creator Editing Intelligence

Each account has a private editing profile. Creators can set a preferred clip-length range, pacing and opening style in Clip Studio. The API validates and stores these preferences in `creator_clip_preferences`.

The profile also learns from the creator's own keep/reject decisions. It aggregates feedback count, keep rate, average duration of kept and rejected clips, and examples of hooks the creator kept. The next clip-analysis prompt receives this profile and recent feedback for that same account only. Explicit preferences take priority over inferred preferences; the AI is instructed not to overfit isolated decisions or remove context to satisfy a style preference.

This is account-level prompt adaptation, not fine-tuning or training a shared foundation model. It requires no cross-user training data. Creators can change their explicit preferences at any time; choosing automatic defaults lets BOOMIN rely more on their feedback history.

Current learned controls affect clip selection and editorial recommendations. Advanced renderer controls such as custom caption animation, zoom patterns, context banners and timeline edits remain separate rendering features and are not claimed as active just because a creator profile records preferences.
