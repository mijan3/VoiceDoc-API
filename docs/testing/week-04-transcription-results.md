# Week 4 evidence — Browser Voice Recording & Groq Whisper Transcription

Live Groq Whisper integration tests remain `Not run` until executed with a valid `GROQ_API_KEY` in `web/.env.local`.

| ID | Check | Expected | Actual | Status | Evidence |
|---|---|---|---|---|---|
| W4-01 | Unit tests (`npm run test:unit`) | All audio, validation, form-schema, and Groq transcription adapter tests pass | | Not run | Run `npm run test:unit` in `web/` |
| W4-02 | Static typecheck (`npm run typecheck`) | `tsc --noEmit` exits 0 | | Not run | Run `npm run typecheck` in `web/` |
| W4-03 | Linter (`npm run lint`) | `eslint .` exits 0 | | Not run | Run `npm run lint` in `web/` |
| W4-04 | Production build (`npm run build`) | Next.js builds `/api/transcribe` and `/dashboard` cleanly | | Not run | Run `npm run build` in `web/` |
| W4-05 | Browser microphone recording | Records WebM/OGG clip under 2 MiB, previews, and uploads privately | | Not run | |
| W4-06 | Live Groq Whisper transcription | Bangla, English, and Banglish audio returns accurate transcript via `whisper-large-v3-turbo` | | Not run | |
| W4-07 | Cross-user storage isolation | `POST /api/transcribe` rejects paths outside `<user.id>/` with `404` | | Not run | |

## Remaining milestones
- Gemini Flash structured field extraction against active `form_versions.schema_json`.
- Human review, field correction logging (`entry_revisions`), and explicit entry confirmation (`status = confirmed`).
- Search across confirmed entries.
- Telegram Bot API webhook integration.