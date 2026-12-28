# Caption AI provider configuration

The caption engine uses a provider adapter rather than calling a vendor from caption styling or rendering code. Provider order is configured independently for visual and text tasks.

## Visual analysis

- `CAPTION_VISION_PROVIDER_ORDER=gemini,groq,openai`
- `GEMINI_API_KEY` and optional `GEMINI_CAPTION_VISION_MODEL` (defaults to `CLIP_VISION_MODEL`, then `gemini-2.5-flash`)
- `GROQ_API_KEY`, `GROQ_CAPTION_VISION_MODEL`, optional `GROQ_API_BASE_URL` (defaults to Groq's OpenAI-compatible API)
- `OPENAI_API_KEY`, `OPENAI_CAPTION_VISION_MODEL`, optional `OPENAI_API_BASE_URL` (defaults to OpenAI's API)

Groq and OpenAI-compatible providers are only enabled when both their API key and an explicit vision model are configured. Choose a model that supports image input and JSON-mode chat completions. The engine tries providers in order and validates the returned style against the renderer's allowlist and numeric bounds.

## Text tasks

- `CAPTION_TEXT_PROVIDER_ORDER=gemini,groq,openai`
- `GEMINI_CAPTION_TEXT_MODEL`
- `GROQ_CAPTION_TEXT_MODEL`
- `OPENAI_CAPTION_TEXT_MODEL`

Text providers use the same API-key and base-URL settings. A provider is skipped when its key or task-specific model is missing.

## Speech transcription

- `CAPTION_TRANSCRIPTION_PROVIDER_ORDER=groq,openai`
- Groq uses `GROQ_API_KEY` and `GROQ_CAPTION_TRANSCRIPTION_MODEL` (defaults to the existing `GROQ_TRANSCRIPTION_MODEL`, then `whisper-large-v3-turbo`).
- OpenAI uses `OPENAI_API_KEY` and `OPENAI_CAPTION_TRANSCRIPTION_MODEL` (defaults to `whisper-1`).
- The first configured provider is attempted; timeouts, API errors and empty transcripts trigger the next provider.
- Both Clip Studio and Caption Studio use this same transcription adapter.

## Behaviour

- Provider failures, timeouts, empty responses and malformed JSON trigger the next configured provider.
- If every visual provider fails, captions use `DEFAULT_CAPTION_STYLE`; rendering remains available.
- API keys remain server-side in the worker environment and must never be sent to the browser.
- Rendering, ASS subtitle generation, timing and style validation are provider-independent.
- Speech transcription uses the separate configurable `CAPTION_TRANSCRIPTION_PROVIDER_ORDER` pipeline; both studios share the same adapter.
- Configure at least one vision-capable provider for adaptive visual styling. The Gemini configuration works without additional model variables; alternative providers require explicit model IDs because image-capable model availability changes.
