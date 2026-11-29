# Week 2 design boundaries

1. `getUser()` verifies the current user against Supabase Auth on each protected request. This costs a network round trip but is simple for the course prototype. The proxy refreshes cookies; APIs still perform their own authorization.
2. Dashboard auth is behind Suspense to support the project's enabled Cache Components. No private data is put in `use cache`.
3. Every API response is private/no-store. Browser fetches also disable caching.
4. Mutating cookie-authenticated API requests must have Origin exactly equal to APP_ORIGIN. The callback uses a fixed destination and configured origin, ignoring `next` input.
5. RLS and composite foreign keys enforce matching ownership across forms, versions, entries and reserved child tables. Ownership cannot be changed through column grants.
6. Form creation plus v1 insertion is one invoker-rights transaction. No service key bypasses RLS.
7. Existing form versions cannot be updated by application users. Deleting a form directly cascades its versions and draft entries; the UI does not expose this operation yet. Decide archival/history retention before adding business-record deletion.
8. Draft JSON can be partial at the database layer; the supplied manual-sales API requires complete sales fields. This is intentional groundwork for incomplete AI drafts. Confirmed writes are blocked until a later validated confirmation transition is designed.
9. Private storage access requires both user folder and owner_id. Storage MIME/size rules supplement server container-signature checks. Users can call the Storage API directly for their own folder; therefore signature checking in the Next.js upload route is not a global content guarantee. Validate/fully decode before later AI processing. WebM/OGG signatures establish a container, not that a valid audio track exists.
10. Signed URLs are bearer access for 60 seconds; signout does not invalidate an issued signed URL or already downloaded media. Refreshing an expired URL should fail; buffered playback may continue.
11. Upload bytes are parsed in memory. The 2 MiB product limit fits a small prototype. A self-hosted server also needs an upstream hard request-body limit; content-length alone cannot enforce it on streamed input. Add quotas/rate limiting before broader deployment.
12. Storage objects are listed directly rather than paired with a separate metadata table, avoiding a partial DB-row/object transaction. Attachment-to-entry and retention jobs are later work.
13. Tests use two dedicated password test accounts on the same Auth system; real Google OAuth is verified manually. No tokens/passwords should appear in evidence or GitHub.
