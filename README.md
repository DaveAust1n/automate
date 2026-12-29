# BOOMIN

**Your YouTube workflow, in one workspace.**

BOOMIN is a YouTube creator workspace for channel research, video preparation, analytics, publishing schedules and creator-approved video clips. It combines a web dashboard with connected messaging workflows.

## Product capabilities

- Connect and manage an authorised YouTube channel.
- Research public YouTube videos and competitor content.
- Prepare video ideas, scripts, titles, descriptions, keywords and thumbnail concepts.
- Review available channel and video analytics without inventing unavailable metrics.
- Prepare uploads and schedule publishing through the connected channel.
- Create captions and short clips from creator-owned or otherwise authorised source files.
- Share selected AI conversations.

BOOMIN prepares and organises existing video content. It does not claim to generate complete AI videos from text prompts.

## Monorepo

- `apps/web` — React + Vite dashboard and marketing site.
- `apps/api` — Fastify API, authentication, AI routing and YouTube integrations.
- `apps/worker` — persistent publishing, clip and caption workers.
- `packages/shared` — shared types and validation.
- `supabase` — database migrations and local configuration.
- `docs` — product, clip workflow and worker operations.

## Development

Requirements: Node.js 22+ and pnpm 9.

```bash
pnpm install
pnpm dev:web
```

Copy `.env.example` into the relevant local environment files. Keep all secrets in server-side environment settings; never commit credentials.

## Production addresses

- Web app: https://boomin.com.ng
- API: https://api.boomin.com.ng
- YouTube OAuth callback: https://api.boomin.com.ng/auth/youtube/callback

The previous `schedule.metrodevops.com.ng` and legacy Vercel web aliases redirect to `https://boomin.com.ng`. The previous `api-schedule.metrodevops.com.ng` API address remains available during the OAuth callback transition.

## Product and security principles

- YouTube is the first supported creator platform.
- AI providers run server-side; provider names are not part of the customer-facing interface.
- YouTube metrics must come from authorised YouTube APIs and must be labelled with their timeframe.
- Never promise views, subscribers, revenue or virality.
- Publishing and other externally visible actions require user approval.
- Clip processing is limited to source videos the creator owns or has permission to edit; BOOMIN does not download arbitrary YouTube videos.
- OAuth refresh tokens are encrypted at rest.
- Tenant-owned records are protected with Supabase Row Level Security.
