# Week 6 evidence — Confirmed Entries Search & CSV/JSON Export

Live Supabase search and browser export checks remain `Not run` until executed against a running development server with confirmed entries.

| ID | Check | Expected | Actual | Status | Evidence |
|---|---|---|---|---|---|
| W6-01 | Unit tests (`npm run test:unit`) | All audio, validation, form-schema, transcription, extraction, and confirmed-search tests pass | | Not run | Run `npm run test:unit` in `web/` |
| W6-02 | Static typecheck (`npm run typecheck`) | `tsc --noEmit` exits 0 | | Not run | Run `npm run typecheck` in `web/` |
| W6-03 | Linter (`npm run lint`) | `eslint .` exits 0 | | Not run | Run `npm run lint` in `web/` |
| W6-04 | Production build (`npm run build`) | Next.js builds `/api/entries/search` and `/dashboard` cleanly | | Not run | Run `npm run build` in `web/` |
| W6-05 | Confirmed-only search invariant | `GET /api/entries/search` returns only `status = 'confirmed'` entries owned by the signed-in user and excludes drafts | | Not run | |
| W6-06 | Bangla & English keyword + date filtering | Multi-term Bangla/English keyword, form filter, and `from`/`to` confirmation date filters return matching confirmed records | | Not run | |
| W6-07 | UTF-8 CSV & JSON export | CSV download includes UTF-8 BOM so Bangla text opens cleanly in spreadsheet apps | | Not run | |

## Remaining milestones
- Telegram Bot API webhook integration (`POST /api/telegram/webhook`) creating unconfirmed drafts.