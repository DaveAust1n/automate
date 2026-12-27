# MetroSchedule

**Your YouTube channel. Your schedule. Just WhatsApp.**

MetroSchedule is an AI-powered YouTube management platform. Users can chat through WhatsApp or use the dashboard to understand their channel, plan content, improve video metadata and schedule publishing.

## AI engine

Groq is the language-model provider. The API sends prompts and permitted channel context to Groq for analysis and recommendations. Keep the Groq key on the server; never expose it in browser code or commit it to Git.

Groq provides reasoning and text generation. YouTube's APIs provide channel data, analytics, search results, uploads and publishing actions. The AI must distinguish measured facts from estimates and recommendations; it must never promise views or virality.

## Monorepo

- `apps/web` — React + Vite dashboard
- `apps/api` — Node.js + TypeScript API, Groq integration and WhatsApp webhook
- `apps/worker` — persistent scheduling and YouTube publishing worker
- `packages/shared` — shared types and validation
- `supabase` — database migrations and local configuration
- `docs/ai-product.md` — AI product scope and integration boundaries

## AI capabilities planned

- Channel health and performance summaries using authorised YouTube Analytics data.
- Video title, description, tags and content-structure suggestions.
- Topic ideas, content calendars and publishing-time recommendations.
- Public YouTube search and competitor content research using permitted public data.
- Plain-language questions over the user's connected channel data.
- Clip Studio: analyse authorised source videos, identify strong standalone moments, and render vertical clips with captions for creator review.
- WhatsApp commands for planning, scheduling and status updates.

## Requirements

- Node.js 22+
- pnpm 9+

## Getting started

```bash
pnpm install
pnpm dev:web
```

Copy `.env.example` to the appropriate app environment files. Set secrets only in server-side environment settings. Never commit real credentials.

## Product principles

- YouTube only for the first release.
- WhatsApp is the primary assistant interface; dashboard is optional.
- Groq is called from the backend only.
- YouTube OAuth permissions are requested transparently and only as needed.
- Separate persistent worker for scheduled publishing and video clipping.
- Private source/export storage, tenant-owned clip jobs and creator review before publishing.
- Tenant isolation and Supabase Row Level Security.
- OAuth refresh tokens must be encrypted at rest.
- Webhook events and publishing jobs must be verified/idempotent and safely retried.

## Current status

Foundation scaffold. Groq, WhatsApp Cloud API, YouTube OAuth, YouTube Analytics, Supabase and production worker hosting are not connected yet.
