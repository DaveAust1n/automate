# BOOMIN media storage: Cloudflare R2

BOOMIN keeps Supabase for authentication, application data and job metadata. Original source videos, voice-over recordings, Clip Studio exports and Caption Studio exports are stored in the private `boomin-media` R2 bucket.

## Required server environment

Set these values on the BOOMIN API and on both long-running media workers (clip worker and caption worker):

- `R2_ACCOUNT_ID`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_BUCKET_NAME=boomin-media`

Never expose R2 credentials in `VITE_*` variables or commit them to the repository. The API creates 15-minute presigned upload URLs after authenticating the BOOMIN user. Browser uploads go directly to R2; workers use short-lived signed URLs to read source files and write generated MP4 files.

## Cloudflare setup

1. Enable R2 in the Cloudflare dashboard for the account.
2. Create a private bucket named `boomin-media` in the default jurisdiction.
3. Create an R2 API token with Object Read & Write access scoped only to `boomin-media`. Store its Access Key ID and Secret Access Key in the API and worker environment settings.
4. Configure bucket CORS to allow `PUT`, `GET`, and `HEAD` from `https://boomin.com.ng`, `https://www.boomin.com.ng`, and the exact Vercel preview origins used for testing. Allow the `Content-Type` request header and expose `ETag`.
5. Confirm that the API and both workers have the four R2 environment variables before enabling uploads.

## Object layout

- `{userId}/source/{randomId}-{filename}` — original video uploads.
- `{userId}/voiceover/{randomId}-{filename}` — optional voice-over recordings.
- `{userId}/exports/{jobId}/clip-{n}.mp4` — Clip Studio outputs.
- `{userId}/caption-exports/{jobId}/captioned-video.mp4` — Caption Studio outputs.

The bucket must remain private. Do not enable public `r2.dev` access for creator media. Downloads are delivered through short-lived signed URLs.

## Operational notes

- Current upload validation remains 2 GB for source videos and 200 MB for voice-over audio.
- Supabase continues to hold job records, transcripts, feedback and export object keys.
- This migration does not automatically copy or delete existing Supabase Storage objects. Existing queued jobs and historical exports need a separate, verified migration plan before old buckets are removed.
- The browser uses a single presigned PUT per file. If uploads above the platform's single-request limits become necessary, add S3 multipart upload support rather than proxying large files through the API.
