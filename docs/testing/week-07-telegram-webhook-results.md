# Week 7 evidence — Telegram Bot API Webhook & Account Linking

Live Telegram Bot API webhook and Supabase RPC checks remain `Not run` until `202611300002_week7_telegram_integration.sql` is applied in Supabase and `TELEGRAM_BOT_TOKEN` + `TELEGRAM_WEBHOOK_SECRET` are configured in `web/.env.local`.

| ID | Check | Expected | Actual | Status | Evidence |
|---|---|---|---|---|---|
| W7-01 | Unit tests (`npm run test:unit`) | All audio, validation, form-schema, transcription, extraction, confirmed-search, and Telegram tests pass | | Not run | Run `npm run test:unit` in `web/` |
| W7-02 | Static typecheck (`npm run typecheck`) | `tsc --noEmit` exits 0 | | Not run | Run `npm run typecheck` in `web/` |
| W7-03 | Linter (`npm run lint`) | `eslint .` exits 0 | | Not run | Run `npm run lint` in `web/` |
| W7-04 | Production build (`npm run build`) | Next.js builds `/api/telegram/link`, `/api/telegram/webhook`, and `/dashboard` cleanly | | Not run | Run `npm run build` in `web/` |
| W7-05 | Webhook secret verification | `POST /api/telegram/webhook` rejects missing or mismatched `X-Telegram-Bot-Api-Secret-Token` with `401` | | Not run | |
| W7-06 | One-time account linking (`/link CODE`) | Generating a code via `POST /api/telegram/link` and sending `/link CODE` in Telegram binds `telegram_chat_id` to `owner_id` | | Not run | |
| W7-07 | Telegram voice-to-draft invariant | Sending a Bangla/English voice message transcribes via Groq Whisper, extracts via Gemini Flash, and saves strictly with `status = 'draft'` | | Not run | |