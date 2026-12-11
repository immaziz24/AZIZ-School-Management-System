# Phase 04 audit: promotion and transfer (033-042)

Before: tuition and coaching had no promotion, transfer or graduation. Students could only be edited one by one, so a class change lost its history.

| ID | Requirement | Before | Now |
|---|---|---|---|
| 033 | Individual promotion | not started | built |
| 034 | Bulk promotion | not started | built (tick students) |
| 035 | Entire class promotion | not started | built |
| 036 | Repeat current class | not started | built |
| 037 | Class and section transfer | not started | built (inside the current session) |
| 038 | Batch transfer | not started | built (move a whole batch) |
| 039 | Subject changes | not started | built (promotion and transfer) |
| 040 | New-session fee configuration | partial (per-student fee plans existed) | built: class fee, batch fee, keep, or custom, starting from the new session month |
| 041 | Graduation and course completion | not started | built (archived, kind graduated, seat freed, reversible) |
| 042 | Correction and reversal history | not started | built (reason required, record kept) |

Counts: 10 built, 0 blocked. Tests: tests/unified-phase04.test.mjs (12).
Promotion Centre shows eligible, promoted, repeating, graduated, not continuing and pending per class. Preview shows class, batch, fee and dues before saving.
Dues and old enrollments are never changed. A second promotion of the same student from the same session is refused. Reversal is refused if the student changed later or paid in the new session.
School approval: school (/app) mode is not touched in this phase.
New data: institutions/{t}/promotions (server only). Outcome fields added to sessionEnrollments.
Next: Phase 05 (advanced fees).
