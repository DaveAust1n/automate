# MetroSchedule

**Your YouTube channel. Your schedule. Just WhatsApp.**

MetroSchedule is a multi-tenant SaaS platform for planning and scheduling YouTube video publishing through WhatsApp and a web dashboard.

## Monorepo

- `apps/web` — React + Vite dashboard
- `apps/api` — Node.js + TypeScript HTTP API and WhatsApp webhook
- `apps/worker` — persistent scheduling and YouTube publishing worker
- `packages/shared` — shared types and validation
- `supabase` — database migrations and local configuration

## Requirements

- Node.js 22+
- pnpm 9+

## Getting started

```bash
pnpm install
pnpm dev:web
```

Copy `.env.example` to the appropriate app environment files when backend integrations are added. Never commit real credentials.

## Product principles

- YouTube only for the first release.
- WhatsApp is the primary scheduling interface; dashboard is optional.
- Separate persistent worker for scheduled publishing.
- Tenant isolation and Supabase Row Level Security.
- OAuth refresh tokens must be encrypted at rest.
- Webhook events must be verified and processed idempotently.

## Current status

Foundation scaffold. WhatsApp Cloud API, YouTube OAuth, Supabase and production worker hosting are not connected yet.
