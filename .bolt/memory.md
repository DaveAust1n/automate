# Project memory

## Product intent & audience

- BOOMIN is a SaaS tool for YouTube creators: dashboard workspace, video analytics, AI Studio (research/chat), Clip Studio, Caption Studio, publishing/scheduling.
- Also includes marketing site, auth page, onboarding, and legal pages.

## Brand personality & voice

- Premium, professional, minimal — polished SaaS quality (Linear/Stripe as references, not templates).
- Distinctive, not a generic AI dashboard; user wants a bold, "elite" feel with dimensionality — depth is welcome, clutter is not.

## Visual design & UX direction

- Current palette (user-specified): deep navy `#1E3D59` (structural — dark top bar, "How it works" band, card base edges), warm cream `#F5F0E1`-ish (`#F5F0E6` in implementation) as canvas/surface tones giving a soft warm-paper light theme, coral `#FF6E40` as bold accent (buttons, links, active states, headline underlines, stat icons, card hover flash).
- Contrast decision: coral on cream passes for large text/icons only; body text kept in dark navy for readability.
- Dark mode is navy-tinted with a lighter coral for vividness on dark surfaces; palette applied via `--ms-*` token system (`data-theme` attribute) so themes inherit automatically.
- 3D styling: dimensional slab buttons (pressed edge, lift on hover, press on click), cards/stat tiles with layered depth shadows and thick base edges lifting on hover, tilted hero mockup that straightens on hover, navy band with coral glow.
- Typography: Inter/Manrope; balanced layouts, consistent spacing. Sidebar with grouped uppercase labels, gold→now coral-accented soft active highlights; translucent sticky top bar; restyled tables with row hover; polished empty states; status pills (green/amber/red).
- Fully responsive; mobile uses sticky horizontal navigation; tour renders as bottom sheet on mobile.
- Interaction polish layer (CSS-only): hover lift/elevation, explicit focus/active/disabled states, staggered entrance animations, animated mobile menu, shimmer skeletons; respects reduced-motion.
- Guided 7-step `ProductTour` component: `data-tour` anchors, dimmed spotlight, step counter + progress bar, Back/Next/Skip/Finish, Escape/arrow keys.
- Avoid: oversized gradients, oversized headings, unnecessary decoration.

## Decisions, constraints & rationale

- Redesign is CSS-only: stylesheets rewritten keeping every existing class name — no components, routes, backend, or integrations changed.
- Legacy layered styling replaced with a single token-based design system using the same selectors; palette changes (including the latest navy/cream/coral swap) are token-level edits with hardcoded old-palette references (crimson hero glow, dark-theme button text, Google button) swept up.
- Interaction polish is an append-only CSS layer; tour state persisted in user metadata via the same account profile storage approach as theme preference. Tour auto-starts for first-time users; restartable via "Take a tour" at the bottom of the sidebar; non-blocking.
- Standing guardrails: no backend/API/Supabase/auth/OAuth changes, no route/env/data-field renames, no feature removal, no mock data, no new packages; tour reuses existing dependencies.
- TypeScript and production build pass after both the 3D/palette work and the navy/cream/coral swap; all features preserved.

## Open questions & assumptions

- Live behavior not verified in a running browser — user should preview, especially the tour on mobile and new interaction/3D states.
- Whether the coral accent should be pushed further (bigger headline accents, more coral surfaces) — user hasn't confirmed; quick token tweak if so.
- Dark-mode depth and niche pages matching the elite quality bar is unconfirmed.
- Whether `data-tour` anchors land correctly on all screen sizes needs a visual check.