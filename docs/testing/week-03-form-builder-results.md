# Week 3 evidence — Dynamic Custom Form Builder

External database and end-to-end checks remain `Not run` until executed against the Supabase development project with migration `202611290001_week3_custom_forms.sql` applied.

| ID | Check | Expected | Actual | Status | Evidence |
|---|---|---|---|---|---|
| W3-01 | Unit tests (`npm run test:unit`) | All audio, validation, and form-schema tests pass | 3 test files, 30 tests passed (`tests/audio.test.ts`, `tests/validation.test.ts`, `tests/form-schema.test.ts`) | Passed | Local Vitest run (`web/`) |
| W3-02 | Static typecheck (`npm run typecheck`) | `tsc --noEmit` exits 0 | Exited 0 with no errors | Passed | Local TypeScript check (`web/`) |
| W3-03 | Linter (`npm run lint`) | `eslint .` exits 0 | Exited 0 with no errors or warnings | Passed | Local ESLint run (`web/`) |
| W3-04 | Production build (`npm run build`) | Next.js builds static and dynamic routes including `/api/forms/[formId]` | Built cleanly (`14.8s` compile, `/api/forms` and `/api/forms/[formId]` registered) | Passed | Local Next.js 16.4.2 build (`web/`) |
| W3-05 | Migration application | `202611290001_week3_custom_forms.sql` applies cleanly on dev Supabase | Pending execution in Supabase SQL Editor | Not run | |
| W3-06 | Custom form creation & versioning | Creating a custom form produces `v1`; editing produces `v2` while `v1` remains immutable | | Not run | |
| W3-07 | Schema-driven draft validation | Valid entries across all 7 types save as `draft`; invalid types/dates/choices return `400` | | Not run | |
| W3-08 | Cross-user RLS isolation (`npm run test:rls`) | User B cannot read or append versions to User A's custom form | | Not run | |

## Remaining milestones
- Browser voice recording and private upload integration.
- Groq Whisper `large-v3-turbo` transcription adapter.
- Gemini Flash structured field extraction and human review/confirmation workflow (`confirmed` entries + `entry_revisions`).
- Confirmed entry search and Telegram bot webhook integration.