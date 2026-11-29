| Component | Responsibility |
|---|---|
| Next.js interface | Dynamic custom form builder, schema-driven entry forms, recording, review, records |
| Server-side application logic | Authorization, append-only form versioning (`POST /api/forms`, `PATCH /api/forms/[formId]`), and processing orchestration |
| Transcription adapter | Call speech service |
| Extraction adapter | Convert transcript to structured values |
| Validator | Validate form definitions, compile JSON Schema (`form_versions.schema_json`), and check entry payloads against the active schema version |
| Supabase | Authentication, database, RLS-enforced `SECURITY INVOKER` form/version RPCs, private audio storage |
| Telegram adapter | Receive linked-user submissions |

## Custom Form Versioning & Entry Validation Flow

1. **Form definition (`web/src/lib/form-schema.ts`):** Users define a form title (1–80 Unicode characters) and one or more ordered fields across seven supported types: `text`, `integer`, `number`, `boolean`, `enum`, `date`, and `location`.
2. **JSON Schema compilation:** Validated definitions compile into a JSON Schema object (`type: "object"`, `properties`, `required`, `additionalProperties: false`, and `x-field-order` / `x-field-type` metadata) stored in `public.form_versions.schema_json`.
3. **Append-only versioning (`supabase/migrations/202611290001_week3_custom_forms.sql`):** Creating a form calls `public.create_custom_form` (`version = 1`). Editing a form calls `public.create_form_version` (`version = N + 1`) rather than mutating existing `form_versions` rows, keeping older entries bound to the exact `form_version_id` used at submission time.
4. **Draft-only persistence:** `POST /api/entries` validates incoming `data` server-side against the referenced `form_versions.schema_json` and inserts rows strictly with `status = 'draft'` and `confirmed_at = null`.