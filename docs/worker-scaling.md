# MetroSchedule worker scaling

## Worker processes

The worker package now has dedicated entrypoints:

| Railway service | Start command | Queue | Concurrency setting |
| --- | --- | --- | --- |
| Publishing | `pnpm --filter @metroschedule/worker start:publishing` | `publishing_schedule` | `PUBLISHING_WORKER_CONCURRENCY` |
| Clip Studio | `pnpm --filter @metroschedule/worker start:clips` | `clip_jobs` | `CLIP_WORKER_CONCURRENCY` |
| Caption Studio | `pnpm --filter @metroschedule/worker start:captions` | `caption_jobs` | `CAPTION_WORKER_CONCURRENCY` |

The existing `start` command remains a combined compatibility entrypoint. Keep it in place until the dedicated Railway services have been created, verified and the existing service has been switched to publishing-only.

Each queue uses its existing Supabase claim RPC. The database claim operation remains the authority for assigning jobs; replicas should not select queued rows directly.

## Concurrency

Conservative code defaults are publishing 2, clips 1 and captions 1 per process. Values are bounded to publishing 1–5 and media workers 1–3. The live YouTube publishing claim RPC caps each batch at 5; Clip Studio caps batches at 3. The pending Caption Studio migration is set to cap batches at 3. The initial scale-out targets are publishing 10, clips 3 and captions 3 active jobs, but these are not capacity guarantees.

For the initial publishing target of 10 active jobs, use two replicas at concurrency 5 each; the database claim RPC will not return more than 5 jobs per batch. Start Clip and Caption at one replica with concurrency 3 each only after resource tests. Set these values on the matching Railway service only after measuring CPU, memory, queue latency, job duration, provider throttling and failure rates. Replica count multiplies per-process concurrency, so avoid scaling both dimensions at once without load testing.

## Required service configuration

All three services need the worker's applicable shared environment configuration:
- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY` (or the existing supported service-role key)
- Publishing: `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `API_PUBLIC_URL`
- Clip Studio: `GROQ_API_KEY` or configured transcription fallback, `GEMINI_API_KEY` for visual analysis, and FFmpeg from the worker image
- Caption Studio: the configured transcription, text and vision provider keys, and FFmpeg from the worker image

Do not copy secret values into source control or documentation. Use Railway service references or the Railway dashboard to share existing variables.

## Rollout sequence

1. Deploy the dedicated Clip Studio and Caption Studio services while the existing combined worker remains healthy.
2. Verify each service starts, sees its queue and processes a controlled test job.
3. Change the existing service to the publishing-only start command.
4. Verify publishing, clipping and caption jobs independently, then confirm no duplicate processing.
5. Increase one concurrency setting at a time; measure before adding replicas.
6. Load test publishing-only, media-only and mixed workloads before declaring a supported capacity.

## Operational signals

Worker startup logs include the process identity, polling interval and configured concurrency. Each worker logs claimed batch sizes and job failures. Use Railway logs to compare queue batch activity with job completion, retries and resource usage.

A user submitting a job is not the same as a job actively processing. Public capacity claims must be based on repeatable load tests with representative video sizes and real provider/API quotas.
