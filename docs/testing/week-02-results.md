# Week 2 evidence (fill in your actual observations)

Do not mark external integration tests passed until you execute them against your development project.

| ID | Check | Expected | Actual | Status | Evidence |
|---|---|---|---|---|---|
| W2-01 | Env ignored | .env.local and .env.test.local untracked | | Not run | |
| W2-02 | Unit tests | All validation/audio tests pass | | Not run | |
| W2-03 | Google login | Authenticated dashboard | | Not run | |
| W2-04 | Callback cancellation/invalid code | Internal error page; retry possible | | Not run | |
| W2-05 | Refresh | Session persists | | Not run | |
| W2-06 | Anonymous API suite | 401 protected GETs; 403 bad origin | | Not run | |
| W2-07 | Form + draft persistence | Owned data survives refresh; status draft | | Not run | |
| W2-08 | Forged/malformed request | 400; no new row | | Not run | |
| W2-09 | Direct RLS suite | All assertions pass, cleanup succeeds | | Not run | |
| W2-10 | Audio upload/play/delete | Owned file works; deletion persists | | Not run | |
| W2-11 | Invalid/oversized file | Rejected; no object created | | Not run | |
| W2-12 | Signed URL expiry | Fresh expired request denied | | Not run | |
| W2-13 | Signout | Dashboard/API no longer accessible in same browser | | Not run | |
| W2-14 | Lint/build/typecheck | All pass | | Not run | |
| W2-15 | CI deliberate failure and repair | Red then green runs linked | | Not run | |
| W2-16 | Deployed smoke tests | Repeat auth, isolation, upload on hosted origin | | Not run | |
| W2-17 | Migration reproduction | Applies on a second empty DEV project | | Not run | |

## Open findings
- Week 1 dependency audit remains open until independently resolved.
- Audio container sniffing is not full media decoding or malware scanning.
- Full form builder, confirmation/edit workflow, AI processing and Telegram are later work.
- Rows in processing_jobs and entry_revisions are reserved and have no client write path yet.
