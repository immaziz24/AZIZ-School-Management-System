# Phase 07 audit: Data migration and easy onboarding (069-076)

Before: no import of any kind existed (only the one-student Add form and Phase 5 single opening balances).

| ID | Requirement | Status now |
|----|-------------|-----------|
| 069 | New or existing student registration mode | Complete: Import > Add one student (existing keeps the original joining date, no admission fee, billed from this month) and the same choice for files |
| 070 | Bulk import from Excel/CSV | Complete for CSV and pasted Excel rows (Excel: Save As CSV). Direct .xlsx upload is not supported. Up to 300 rows per import |
| 071 | Downloadable template | Complete: student template and old-dues template |
| 072 | Bulk previous-session dues | Complete: dues in the student file, or a separate file for students already added; each needs a session and a balance date |
| 073 | Duplicate detection | Complete: same student ID, or same name AND guardian phone; also repeats inside the file. Same name alone is not a duplicate; siblings on one phone are fine |
| 074 | Import preview and validation | Complete: dry run, row-level messages, nothing saved until confirmed |
| 075 | Error report and correction | Complete: download the rows that need fixing (original columns plus a "problem" column), correct, upload again |
| 076 | Opening balance reconciliation | Complete: file total vs accepted vs left out vs booked, per row mismatches, downloadable |

12 of 12 rules in the PDF instructions covered: templates, dry-run, row-level validation, summary, stable-ID matching, dues with session and date, import IDs (same file never imports twice), reconciliation.
Counts: 8 requirements, 0 complete before, 8 complete now, 0 blocked. Open limit: .xlsx direct upload.

New server-only collection: imports. New functions: tuitionImportPreview, tuitionImportCommit, tuitionImportReconcile, tuitionImportList; gateway redeployed.
Safety: imported students are created with deterministic IDs, so a retry cannot double them; the plan's active-student limit is checked before anything is written; no money moves; existing prices and statuses untouched.
