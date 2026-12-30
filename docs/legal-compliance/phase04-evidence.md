# Phase 04 evidence — Privacy and data governance (LC-010 to LC-013) · Batch 109 · 30 Dec 2026

## What was built
| Task | Files | What |
|---|---|---|
| LC-010 | `functions/index.js` (PRIVACY_DETAILS, PRIVACY_INVENTORY), `public/privacy-admin.mjs` | 20 kinds of data, each with purpose, source, recipients, retention, access roles, deletion path, child-data flag and who decides (school or AZIZ). New: staff selfies, check-in location, visitor logs, device sign-in (nothing biometric reaches AZIZ), app notification addresses, AZIZ account, support enquiries, AZIZ billing. CSV download. |
| LC-011 | `docs/legal-compliance/phase04-legal-review.md` | Review dated 30 Dec 2026 with official and secondary sources; in-force vs May 2027 obligations; open questions for a lawyer. |
| LC-012 | `functions/account-data.js` (childRequest, addRequest), `functions/index.js` (privacyRow, deadlines), `public/account.mjs`, `public/privacy-admin.mjs` | Parent/guardian request for their child, accepted only with an active parent link; school told in its AZIZ inbox without names; 48 h acknowledgement, 30-day target, 90-day legal limit on every request; Super Admin card shows all three and the route. |
| LC-013 | `functions/index.js` (retention job rules, retentionJobRun, retentionJob schedule 03:40, adminRetentionJob), `public/governance-admin.mjs`, `docs/legal-compliance/phase04-retention-matrix.md` | Nightly job: dry run by default; deletion only after the owner approves the matrix; legal holds skipped; 48 h notice; 30-day restore bin with Restore; every run saved in `platformRetentionRuns`; audit entries for on/off, dry run and restore. Never touches fees, invoices, payroll, attendance, marks, audit or sign-in records. |

## Tests
- `tests/lc04-privacy.emulator.test.mjs` (real function code on the emulator): inventory fields, parent request + checks, deadlines, school notice without names, dry run, approval gate, 48 h notice, deletion into the bin, legal hold skip, fees untouched, restore, run evidence and audit — 3/3 pass.
- `tests/privacy.test.mjs` extended (every kind has all LC-010 fields) — pass. Full regression: no new failures against the baseline.

## Live checks still to do (then the four tasks become "verified")
1. Super Admin › Privacy › Data inventory: the table shows the new columns; Download as CSV opens in Excel.
2. Account Centre (signed in as a parent of ABCD School) › Data controls › For my child: send a correction; it appears under Your requests as "handled with the school".
3. School owner of ABCD School: the AZIZ inbox shows "Privacy request P-…".
4. Super Admin › Privacy › Requests: the card shows Acknowledge by, AZIZ target and Legal limit.
5. Super Admin › Data governance › Retention › Automatic deletion job: press "Run a dry run now"; the run shows counts and nothing is deleted.
6. Owner decision: approve the matrix and switch deletion on (or leave on dry run).
