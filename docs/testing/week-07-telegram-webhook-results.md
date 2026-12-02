# Week 7 evidence — Telegram Bot API Webhook & Account Linking

| ID | Check | Expected | Actual | Status | Evidence |
|---|---|---|---|---|---|
| W7-01 | Unit tests (`npm run test:unit`) | All audio, validation, form-schema, transcription, extraction, confirmed-search, and Telegram tests pass | 7 test files, 59 tests passed (`tests/telegram.test.ts` 4 tests) | Passed | Local Vitest run (`web/`) |
| W7-02 | Static typecheck (`npm run typecheck`) | `tsc --noEmit` exits 0 | Exited 0 with no errors | Passed | Local TypeScript check (`web/`) |
| W7-03 | Linter (`npm run lint`) | `eslint .` exits 0 | Exited 0 with no errors or warnings | Passed | Local ESLint run (`web/`) |
| W7-04 | Production build (`npm run build`) | Next.js builds `/api/telegram/link`, `/api/telegram/webhook`, and `/dashboard` cleanly | Built cleanly (`9.0s` compile; `/api/telegram/link` and `/api/telegram/webhook` registered) | Passed | Local Next.js 16.4.2 build (`web/`) |
| W7-05 | Webhook secret verification | `POST /api/telegram/webhook` rejects missing or mismatched `X-Telegram-Bot-Api-Secret-Token` with `401` | Returned `401 Unauthorized` (`{"error":"Unauthorized webhook request."}`) without valid secret header | Passed | Live `curl.exe` check via Cloudflare tunnel |
| W7-06 | One-time account linking (`/link CODE`) | Generating a code via `POST /api/telegram/link` and sending `/link CODE` in Telegram binds `telegram_chat_id` to `owner_id` | Code generated in dashboard, `/link CODE` confirmed link in Telegram, dashboard status updated to Connected | Passed | Live dashboard + Telegram bot test |
| W7-07 | Telegram voice-to-draft invariant | Sending a Bangla/English voice message transcribes via Groq Whisper, extracts via Gemini Flash, and saves strictly with `status = 'draft'` | Voice note transcribed and extracted into `status = 'draft'`; excluded from confirmed search until reviewed and confirmed in dashboard | Passed | Live Telegram voice message + dashboard verification |