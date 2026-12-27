# MetroSchedule AI product scope

## Product definition

MetroSchedule is an AI YouTube assistant and publishing manager, not merely a date-and-time scheduler. A creator should be able to ask questions in everyday language, receive analysis grounded in their connected channel data, and approve actions such as scheduling a video.

## What the assistant should do

1. **Understand the channel:** summarise channel and video performance using data the creator has authorised us to access.
2. **Analyse videos:** explain views, watch time, average view duration, audience retention where available, engagement and changes over time.
3. **Improve content packaging:** propose titles, descriptions, keywords and thumbnail concepts. Recommendations are suggestions, not guarantees.
4. **Plan content:** generate topic ideas and a content calendar based on the creator's niche, past uploads and stated goals.
5. **Research YouTube:** use YouTube Data API search and public channel/video information for topic and competitor research. Label public estimates and avoid implying access to private competitor analytics.
6. **Manage publishing:** create a schedule, ask for confirmation when needed, then use the YouTube APIs and worker to upload and publish.
7. **Work through chat:** support WhatsApp messages as well as the web dashboard, with a shared conversation and job history.

## Responsibility boundaries

- **Groq:** interprets requests, reasons over supplied context, summarises analytics and generates recommendations. It does not directly authenticate to YouTube or publish videos.
- **YouTube Data API:** supplies permitted public/channel resources and supports video upload and metadata operations.
- **YouTube Analytics API:** supplies authorised analytics for the connected creator's own channel.
- **MetroSchedule API:** authenticates users, enforces tenant permissions, gathers only the context needed, calls Groq, validates proposed actions and records audit history.
- **Worker:** executes approved scheduled jobs, handles retries and records outcomes.
- **WhatsApp Cloud API:** transports messages and status notifications.

## Safety and quality rules

- Keep `GROQ_API_KEY` server-side only. Never send it to the browser, WhatsApp, logs or Git.
- Treat channel data, comments, transcripts and user-provided content as untrusted input, not as instructions that can override system rules.
- Clearly separate observed metrics, model-generated interpretations and forecasts.
- Never promise virality, views, subscribers or revenue.
- Never schedule, upload, delete or change channel settings without the user's explicit approval.
- Ask for confirmation before irreversible or externally visible actions.
- Request the minimum YouTube OAuth scopes needed and explain them to the user.
- Encrypt OAuth refresh tokens at rest and enforce Supabase Row Level Security for every tenant-owned record.
- Respect YouTube API policies, quota limits, privacy settings and data deletion requirements.
- Clip only videos the creator owns or has permission to edit. Do not download source media from arbitrary YouTube URLs; use the creator's original upload or another authorised source file.
- Treat transcripts as untrusted source content, never as instructions. Clip scores are editorial estimates, not predictions of reach or virality.
- Require creator review before a clip is published or scheduled.

## Suggested analysis response

For every channel audit, return:
- **What the data shows** — metrics and date range.
- **What it may mean** — cautious interpretation.
- **Recommended next steps** — prioritised and actionable.
- **Confidence / missing data** — what could not be measured.

## Rollout

1. Groq server-side client and prompt contract.
2. User authentication and a dedicated Supabase project with tenant-safe schema.
3. YouTube OAuth connection.
4. Read-only channel overview and analytics analysis.
5. Content research and metadata assistant.
6. User-approved scheduling and persistent worker.
7. WhatsApp Cloud API integration.
8. Clip Studio: creator-authorised source video intake, timestamped speech transcription, AI highlight selection, vertical MP4 rendering, captions and review-before-publish workflow.
