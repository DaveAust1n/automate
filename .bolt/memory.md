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
- Interaction polish layer added (CSS-only): hover lift/elevation on cards/buttons/nav rows, explicit focus/active/disabled states, staggered entrance animations for stat cards, animated mobile menu, shimmer skeleton for loading states.
- Guided 7-step product tour (new `ProductTour` component): highlights real elements via `data-tour` anchors, dimmed spotlight backdrop, "Step X of 7" counter + progress bar, Back/Next/Skip/Finish controls, Escape and arrow-key navigation; mobile layout is a bottom sheet.

## Decisions, constraints & rationale

- Original redesign was CSS-only: rewrote stylesheets keeping every existing class name, so no components, routes, backend, or integrations changed.
- Existing styling was a layered mess (dark legacy base + bolted-on light tokens with `!important`) — replaced with a single token-based design system using same selectors.
- Interaction polish added as an append-only CSS layer; tour state persisted in user metadata using the same account profile storage approach as theme preference.
- Tour auto-starts only for first-time users; restartable via "Take a tour" button at the bottom of the sidebar; non-blocking to normal navigation.
- Standing guardrails: no backend/API/Supabase/auth/OAuth changes, no route/env/data-field renames, no feature removal, no mock data, no new packages. Tour reuses existing components/dependencies.
- TypeScript and production build pass after tour work; features preserved.

## Open questions & assumptions

- Live behavior not verified in a running browser — user should preview, especially the tour on mobile and the new interaction states.
- Whether dark-mode styling depth and any niche pages match the quality bar is unconfirmed.
- Whether the `data-tour` anchors land correctly on all screen sizes needs a visual check.