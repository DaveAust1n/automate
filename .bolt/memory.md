# Project memory

## Product intent & audience

- BOOMIN is a SaaS tool for YouTube creators: dashboard workspace, video analytics, AI Studio (research/chat), Clip Studio, Caption Studio, publishing/scheduling.
- Also includes marketing site, auth page, onboarding, and legal pages.

## Brand personality & voice

- Premium, professional, minimal — polished SaaS quality (Linear/Stripe as references, not templates).
- Distinctive, not a generic AI dashboard; user now pushes for a bolder, "elite" feel with dimensionality — depth is welcome, clutter is not.

## Visual design & UX direction

- Three-color palette (user-requested): deep ink navy (bold structural — top bar, "How it works" band, card base edges), crimson red (bold action color — buttons, links, active states), luminous gold (light-but-unmissable accent — stat icons, hero glow, headline underlines, card hover edges).
- 3D-oriented styling (user-requested): buttons as dimensional slabs with solid pressed edge that lifts on hover and presses on click; cards/stat tiles/panels with layered depth shadows and thick base edge, lifting on hover with gold or crimson edge flash; marketing hero has tilted 3D product mockup that straightens on hover over a crimson-and-gold glow.
- "How it works" section is a dramatic ink-navy band with gold glow; workspace sticky top bar is dark ink to ground the workspace.
- Clean light theme default; dark mode supported via token system (`data-theme` on `--ms-*` variables) — palette applied through tokens so dark mode inherits automatically.
- Typography: Inter/Manrope; balanced layouts, consistent spacing.
- Sidebar with grouped uppercase labels, soft active highlights (now gold-accented); translucent sticky top bar; restyled tables with row hover; polished empty states; status pills (green/amber/red).
- Fully responsive; mobile uses sticky horizontal navigation; tour renders as bottom sheet on mobile.
- Interaction polish layer (CSS-only): hover lift/elevation, explicit focus/active/disabled states, staggered entrance animations, animated mobile menu, shimmer skeletons; respects reduced-motion.
- Guided 7-step `ProductTour` component: `data-tour` anchors, dimmed spotlight, step counter + progress bar, Back/Next/Skip/Finish, Escape/arrow keys.
- Avoid: oversized gradients, oversized headings, unnecessary decoration.

## Decisions, constraints & rationale

- Original redesign was CSS-only: stylesheets rewritten keeping every existing class name — no components, routes, backend, or integrations changed.
- Legacy layered styling replaced with a single token-based design system using the same selectors; palette and 3D treatments implemented via tokens, so theme switching and existing components pick them up automatically.
- Interaction polish is an append-only CSS layer; tour state persisted in user metadata using the same account profile storage approach as theme preference.
- Tour auto-starts for first-time users; restartable via "Take a tour" at the bottom of the sidebar; non-blocking.
- Standing guardrails: no backend/API/Supabase/auth/OAuth changes, no route/env/data-field renames, no feature removal, no mock data, no new packages; tour reuses existing dependencies.
- TypeScript and production build pass after the 3D/palette work; all features preserved.

## Open questions & assumptions

- Live behavior not verified in a running browser — user should preview, especially the tour on mobile and new interaction/3D states.
- Crimson intensity may be too strong in the workspace; user may want it dialed toward deeper maroon or a brighter gold.
- Whether dark-mode depth and niche pages match the new elite quality bar is unconfirmed.
- Whether `data-tour` anchors land correctly on all screen sizes needs a visual check.