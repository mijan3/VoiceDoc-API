# Week 5 evidence — Gemini Flash Extraction & Human Review / Confirmation

Live Gemini Flash API and database confirmation checks remain `Not run` until `202611300001_week5_entry_confirmation.sql` is applied in Supabase and `GEMINI_API_KEY` is configured in `web/.env.local`.

| ID | Check | Expected | Actual | Status | Evidence |
|---|---|---|---|---|---|
| W5-01 | Unit tests (`npm run test:unit`) | All audio, validation, form-schema, transcription, and Gemini extraction tests pass | 5 test files, 50 tests passed (`tests/extraction.test.ts` 8 tests) | Passed | Local Vitest run (`web/`) |
| W5-02 | Static typecheck (`npm run typecheck`) | `tsc --noEmit` exits 0 | Exited 0 with no errors | Passed | Local TypeScript check (`web/`) |
| W5-03 | Linter (`npm run lint`) | `eslint .` exits 0 | Exited 0 with no errors or warnings | Passed | Local ESLint run (`web/`) |
| W5-04 | Production build (`npm run build`) | Next.js builds `/api/extract`, `/api/entries/[entryId]/confirm`, and `/dashboard` cleanly | Built cleanly (`9.5s` compile; `/api/extract` and `/api/entries/[entryId]/confirm` registered) | Passed | Local Next.js 16.4.2 build (`web/`) |
| W5-05 | Live Gemini Flash extraction | Extracts Bangla, English, and Banglish fields against `form_versions.schema_json` without hallucinating missing required values | | Not run | |
| W5-06 | Draft review & explicit confirmation | `POST /api/entries/[entryId]/confirm` logs edits in `entry_revisions` and sets `status = 'confirmed'` with `confirmed_at` | | Not run | |
| W5-07 | Confirmed entry immutability & RLS | Re-confirming a confirmed entry returns `409`; cross-user access returns `404` | | Not run | |

## Remaining milestones
- Search and filtering across confirmed entries (`GET /api/entries/search`).
- Telegram Bot API webhook integration (`POST /api/telegram/webhook`) creating unconfirmed drafts.