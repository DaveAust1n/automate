# Project memory

## Product intent & audience

- BOOMIN is a SaaS tool for YouTube creators: dashboard workspace, video analytics, AI Studio (research/chat), Clip Studio, Caption Studio, publishing/scheduling.
- Also includes marketing site, auth page, onboarding, and legal pages.

## Brand personality & voice

- Premium, professional, minimal — polished SaaS quality (Linear/Stripe as references, not templates).
- Distinctive, not a generic AI dashboard; avoid excessive decoration.

## Visual design & UX direction

- Clean light theme default; dark mode supported via token system (`data-theme` on `--ms-*` variables).
- Typography: Inter/Manrope; refined blue accent; balanced layouts, consistent spacing.
- Subtle layered shadows, borders, rounded cards; tasteful hover/entrance animations; respects reduced-motion preference.
- Sidebar with grouped uppercase labels and soft active highlights; translucent sticky top bar; restyled tables with row hover; polished empty states; status pills (green/amber/red).
- Avoid: oversized gradients, oversized headings, unnecessary decoration.
- Fully responsive; mobile uses sticky horizontal navigation.

## Decisions, constraints & rationale

- Redesign delivered CSS-only: rewrote three stylesheets (styles.css + studio CSS files) keeping every existing class name, so no components, routes, backend, or integrations changed.
- Existing styling was a layered mess (dark legacy base + bolted-on light tokens with `!important`) — replaced with a single token-based design system using same selectors.
- Class inventory extracted from all components before writing CSS to ensure nothing was missed.
- Strict guardrails per user: no backend/API/Supabase/auth/OAuth changes, no route/env/data-field renames, no feature removal, no mock data, no new packages.
- TypeScript and production build pass; features preserved per original structure.

## Open questions & assumptions

- Visual result not verified in a running browser — user should do a preview pass, especially mobile.
- Whether dark-mode styling depth and any niche pages match quality bar is unconfirmed.