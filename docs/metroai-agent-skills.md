# MetroAI YouTube skills

MetroAI includes a native skill registry adapted for its existing Node.js API and AI provider router. Skill selection adds task-specific workflows to the existing AI context; it does not replace the configured AI provider.

The first capability pack covers:
- Video ideas and niche research
- Video scripts and opening hooks
- Titles and thumbnail concepts
- Shorts planning
- YouTube SEO
- Comment classification and reply drafting
- Retention analysis
- Channel statistics
- Publishing plans
- Humanising creator-facing writing

## Runtime integration

`apps/api/src/lib/agent-skills.ts` selects relevant skills from the user's request. The existing `/ai/chat` route applies the selected instructions to the existing AI request. Existing public video research, channel analytics, retention retrieval and publishing worker remain the execution/data systems.

For channel-mode comment requests, MetroAI retrieves recent comments from the connected channel and includes them as untrusted data for drafting. Authenticated API endpoints are available:
- `GET /youtube/comments?channelId=<connected-channel-row-id>` retrieves recent comment threads.
- `POST /youtube/comments/reply` posts an approved reply using `{ "channelId": "...", "parentId": "...", "text": "..." }`.

The posting endpoint does not automatically publish AI-generated drafts. The product must obtain explicit user approval before calling it.

## Known requirements

- Existing YouTube connections must reconnect to grant the added `youtube.force-ssl` OAuth scope before comment replies will work.
- The original Claude skills rely on Claude's Chrome connector and local Python scripts. Those dependencies are not copied into MetroSchedule; equivalent workflows use the existing server-side APIs and native TypeScript.
- The comment retrieval endpoint currently returns the latest 50 threads per request.
- This skill registry selects and supplies specialised instructions; it is not a general-purpose arbitrary tool execution runtime. New external actions must be added as explicit, authenticated backend tools and verified before being reported as complete.

## Attribution

The capability set was informed by [pedrambuilds/youtube-agent-skill](https://github.com/pedrambuilds/youtube-agent-skill), copyright 2026 pedrambuilds, released under the MIT License. MetroSchedule's registry and API integration are native adaptations; the original Claude-only scripts and Chrome workflows are not bundled here.