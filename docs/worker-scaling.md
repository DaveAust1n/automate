# MetroSchedule worker scaling

## Worker processes

| Railway service | Start command | Queue | Concurrency setting |
| --- | --- | --- | --- |
| Publishing | `pnpm --filter @metroschedule/worker start:publishing` | `publishing_schedule` | `PUBLISHING_WORKER_CONCURRENCY` |
| Clip Studio | `pnpm --filter @metroschedule/worker start:clips` | `clip_jobs` | `CLIP_WORKER_CONCURRENCY` |
| Caption Studio | `pnpm --filter @metroschedule/worker start:captions` | `caption_jobs` | `CAPTION_WORKER_CONCURRENCY` |

The existing `start` command remains a combined compatibility entrypoint until dedicated services are deployed and verified.

Each queue uses its existing Supabase claim RPC. Database row locking with `FOR UPDATE SKIP LOCKED` remains the authority for assigning jobs.

## Concurrency limits

- Publishing default: 2 per process, configurable from 1–5. The live database claim function caps each batch at 5. Ten concurrent publishing jobs therefore require two replicas at concurrency 5.
- Clips default: 1 per process, configurable from 1–3. The live claim function caps batches at 3.
- Captions default: 1 per process, configurable from 1–3. The caption migration defines a claim cap of 3.

These are upper configuration limits, not verified performance guarantees. Replica count multiplies per-process concurrency. Increase one dimension at a time after measuring CPU, memory, job duration, queue age, provider rate limits and failure rates.

## Required service configuration

All worker services need `SUPABASE_URL` and `SUPABASE_SECRET_KEY` (or the supported service-role key). Publishing also needs `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET` and `API_PUBLIC_URL`. Clip and Caption workers need configured provider keys and FFmpeg. Keep credentials in Railway variables or shared references, never in source control.

## Rollout

1. Deploy dedicated Clip and Caption services while the current combined worker remains healthy.
2. Verify both services start, connect to Supabase and process controlled test jobs.
3. Change the existing service to the publishing-only command.
4. Verify all three queues independently and check that no job is duplicated.
5. Increase concurrency gradually; load-test single-queue and mixed workloads before claiming a supported user capacity.

Worker logs include startup configuration, claimed batch sizes and processing failures. A submitted job is not the same as an actively processing job; public capacity claims must be based on repeatable workload tests.
