# Legal & Compliance — Mark 01 · Phase 01 · LC-003 Baseline

## Code baseline
- Branch: `main` (Hostinger serves `main`, so the work stays on `main` and each phase is marked with a git tag instead of a long-lived branch).
- Baseline tag to create on the owner's PC: `lc-baseline-2026-12-24` on the commit before the Phase 01 files are copied in.
- Last commit seen in the workspace: `0a3a2f160469864442e6bc648461f5044e4c47c6` (23 Dec 2026). The owner's PC has newer pushes; the tag records the exact SHA.

## Data and configuration baseline
- Firestore backup: the existing `nightlyBackup` job (02:30 IST) plus a one-off export the owner starts before deploying (command in the Phase 01 report).
- Configuration export: `firebase functions:list` and `firebase functions:secrets:access` are **not** used (secret values never leave Secret Manager). The function list and the rules file are captured instead.

## Test baseline (before Phase 01, without the emulator)
- `node --test tests/*.test.mjs`: 1,798 tests, 158 old failures (list kept from the Financial Centre batches as `fails-base2`).
- These 158 are older failures in other areas (rules size estimate, older wording checks); none is in the legal or payment code touched here.

## After Phase 01
- Same 158 old failures, **no new failure**.
- New: `tests/legal-business.test.mjs` 6/6 (incl. the emulator test), browser simulation of the admin screen 14/14, page refresh safety check 3/3, public page checker (11 pages).
