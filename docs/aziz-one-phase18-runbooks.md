# AZIZ One, Mark 5, Phase 18: runbooks and reviews (website side)

Tests that prove each item are named below. Run them in the order of the last section.

## Compare historical records and existing logins (ECO265)
1. Super Admin, migration screen, run a **dry run** for the chosen schools. A dry run writes only a report and review cases.
2. Read the report: it lists every school record count (students, attendance, marks, homework, payroll, staff) before and after, and every sign-in account that is mapped, flagged or left alone.
3. Any difference is a review case. Do nothing live until the review cases are cleared.
Proved by: `tests/migration.test.mjs` (ECO051 counts compared, ECO055 and ECO057 old logins and routes untouched) and `tests/migration.emulator.test.mjs` (a pilot school and a pilot centre; old history identical throughout).

## Rollback rehearsal with a staging backup (ECO266)
Needs a staging Firebase project, which does not exist yet. Until the owner creates one, this stays an open release item (RB-005).
1. Create a staging project and restore the latest nightly backup into it.
2. Turn the migration switches on in staging only. Run dry run, then the real run for one small school and one centre.
3. Press Roll back. Confirm that memberships and IDs added by the run are gone and every old count is exactly what it was.
4. Write the date and result in `docs/release-blockers.json` and close RB-005.
The rollback itself is already tested on the emulator (`ECO059 and ECO060 ... rolls back cleanly`).

## Legacy access removal only after approval (ECO267)
Legacy access (the old `members` and `memberships` records) is never removed by Mark 5 code. A test (`tests/mark5-security.test.mjs`) fails if any file turns the live switch on or deletes a legacy record. To remove legacy access later: the owner gives a separate written yes, the exact text `APPROVE PRODUCTION MIGRATION` is typed by the owner in the migration screen, and a fresh dry run shows zero review cases.

## Retention, privacy and audit review (ECO269)
Live retention policy, read from `platformConfig/retention` on 2026-12-10: staff selfies 365 days, visitor logs 365 days, messages 730 days, archived schools 365 days. **Deleting records older than these is not automatic yet**; the setting is a published policy and the Super Admin screen reports how many records are past it.
| Record | Who can read it | Kept | Notes |
|---|---|---|---|
| teacherInviteAudit (invitation and membership events) | Super Admin only, through the audit screen, actors shortened | Permanent history | Written once, never edited |
| platformAudit (what the Super Admin did) | Super Admin | Permanent | Rules allow create only |
| passportShares (QR links) | Nobody from the browser; the server checks a hash only | Link expires (7 days by default) or is cancelled; the code is never stored | |
| teacherPortfolioConsent | The teacher, through the server | Until the teacher changes it | Only counts appear in the Super Admin privacy summary |
| employmentCertRequests | The teacher and the place's owner, through the server | Until decided | |
| selfie check-ins | Owner side of the school only | Policy: 365 days (`selfieDays`) | Not deleted automatically yet |
| attendance location | Stored with the check-in only at the moment of check-in | Same as the check-in record | No tracking between check-ins |
Owner decision recorded 2026-12-10: the four numbers above stay as they are. Automatic deletion of records older than these is a later build and is not claimed here: the Super Admin screen reports how many records are past the policy.

## Account recovery, end to end (ECO259), checked by hand
1. Open the live sign-in page in a private window. Click "Forgot password?", type an email that has an account, press Send. The page must say "If ... has an account, a reset link is on its way."
2. Do the same with an email that has **no** account (for example nobody-here-123@example.com). The page must show **exactly the same words**.
3. Open the real inbox for the first email. The reset email must arrive within a few minutes (check spam). Click its link, set a new password, then sign in with it.
4. In the Firebase console: Authentication, Settings, User actions. "Email enumeration protection" should be **on**. If it is off, turn it on, because it stops anyone from finding out which emails have accounts.
Checked live on 2026-12-10 (step 2): typing an email that has no account into the live Forgot password box gave "If nobody-here-123456@example.com has an account, a reset link is on its way. Check your inbox and spam folder." The page code gives the same words for every email and hides any "no such user" error, so existing and missing accounts look alike. Still yours to check: step 3 (the email arrives and the new password works) and step 4 (the Firebase console setting).

## Compare historical records on the real data (ECO265), one safe step
A dry run reads and compares only. It writes a report and review cases, and changes no school record. It needs the owner's yes, and the migration screen must be opened by the owner.
1. Open Super Admin, the migration screen. Choose **one** small real school. Leave "apply" and the production approval **off**. Press **Dry run**.
2. Read the report: each count (students, attendance, marks, homework, payroll, staff) before and after must match, and review cases list any account that is flagged or unmapped.
3. Save the report as evidence. Do **not** press Apply. The live migration switch stays off.

## Release block on critical authorization issues (ECO270)
`node scripts/release-gate.mjs` fails while any item in `docs/release-blockers.json` is `open`. `tests/mark5-security.test.mjs` and `tests/mark5-verify.test.mjs` fail the build on any administrator call without a check, any new collection with a browser rule, or any plan/role leak.

## Full test run, in order (ECO268)
1. `node --test tests/mark4.test.mjs tests/mark5.test.mjs tests/mark5-verify.test.mjs tests/mark5-security.test.mjs tests/mark5-perf.test.mjs tests/globalx.test.mjs`
2. `firebase emulators:exec --only firestore,storage --project demo-aziz "node --test --test-concurrency=1 tests/mark5-rules.emulator.test.mjs tests/mark5-storage.emulator.test.mjs tests/portal.rules.test.mjs tests/migration.emulator.test.mjs"`
3. `node scripts/release-gate.mjs`
Files in the list: mark4.test.mjs, mark5.test.mjs, mark5-verify.test.mjs, mark5-security.test.mjs, mark5-perf.test.mjs, mark5-rules.emulator.test.mjs, mark5-storage.emulator.test.mjs.
