# Phase 03 audit: academic session management (023-032)

Tuition and coaching had no sessions at all. The school app already has academic years, enrollments and activate/close (client side, not touched).

| ID | Requirement | Before | Now |
|---|---|---|---|
| 023 | Create sessions | not started | built |
| 024 | Custom start/end dates, no Jan-Dec assumption, overlap refused | not started | built |
| 025 | Current session selection | not started | built |
| 026 | Previous session management | not started | built (past sessions viewable, closable) |
| 027 | Upcoming session preparation | not started | built (future sessions, enroll ahead) |
| 028 | Session switching | not started | built |
| 029 | Session-wise enrollment | not started | built (separate from the permanent student record) |
| 030 | Rollover | not started | built, repeat-safe, never touches dues |
| 031 | Closing and record locking | not started | built (locks attendance marking and fee-charge changes; payments on old dues stay allowed) |
| 032 | Authorized reopening | not started | built (owner only, reason required, audit and history) |

Counts: 10 built, 0 blocked. Tests: tests/unified-phase03.test.mjs (10).
New data: institutions/{t}/sessions, sessions/{id}/events, sessionEnrollments, currentSessionId. No browser rules added (server only).
Risks: owner must approve the production deploy; existing students are not auto-enrolled until "Enroll active students" is clicked.
Next: Phase 04 (promotion and transfer).
