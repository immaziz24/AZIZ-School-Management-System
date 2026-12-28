# Access Control Centre — Mark 01, Phase 05: Firebase security and institution isolation (ACC025–ACC030)

Depends on Phase 04 (live on 28 Dec 2026). All testing used the local Firestore emulator and synthetic data. No production data was used, and nothing was written to production.

## What changed

| Where | Change |
|---|---|
| `functions/school-files.js` (new), `functions/index.js` | New `schoolFileOpen`: e-books and staff documents are opened through the server. It checks who is asking on every opening, exactly as the storage rules did, and sends the file itself; **no download link is made**. Each opening also removes any old permanent download token from that file. Opening a staff document is written to the activity log |
| `storage.rules` | Browsers can no longer read the `ebooks` and `staffDocs` folders directly, so nobody can make a permanent link. Uploads are unchanged |
| `public/sign-in.mjs` | E-books and the staff document vault open through `schoolFileOpen` and show the file from memory. The old `getDownloadURL` calls are gone. Version tag `batch-199-b73` |
| `functions/index.js` | Plan checks added for AI drafting (`draftSchoolText`, plan feature #98, Growth) and the school comparison (`getBenchmark`, on the Growth risk board) |
| `functions/fee-gateway.js` | The family fee check uses the shared plan reader, so a custom plan based on Light is also refused |
| `scripts/acc-registry-build.mjs`, `functions/acc-registry.json` | For 55 owner screens, the actions are now read from the owner rule in `firestore.rules`, so the feature list follows the rules exactly |

## Requirement results

| ID | Result |
|---|---|
| ACC025 | **Done.** New emulator suite `acc05-security.emulator`: 8 tests, every one with an "allowed" check beside the "refused" check. It covers school A vs school B (single records and whole-collection scans), strangers and signed-out visitors, inactive teachers and switched-off family logins, a teacher forging a class or a student, a parent reading another child's payments, marks or record, unfiltered vs filtered queries, extra fields, role escalation, edited payment amounts and billing writes. **No hole was found in the database rules.** Together with Phase 03 (plans) and Phase 04 (permissions), the emulator suite now has 2,463 passing tests |
| ACC026 | **Done.** All of the roughly 560 server endpoints were checked: 383 check the caller in `index.js`, and 178 hand off to a module, every one of which checks the caller. 34 were checked by hand because their check sits in a wrapper or in each action, and 9 are public on purpose and need a secret token (receipts, payment links, shared timetables) or show only public plan details. **No unguarded endpoint was found.** The new test `acc05-callables` makes this permanent: a new endpoint with no visible caller check fails the test. Background jobs have no caller and run on the server only |
| ACC027 | **Done.** This was the one real gap found in Phase 05. Files used to open through permanent download links: anyone holding such a link could open the file forever, even after their access was removed. Now every opening is checked, no link is made, and old tokens are removed when a file is next opened. Live data has one such file (one staff document at ABCD); opening it once during the live check removes its old token. A copy someone already downloaded cannot be taken back |
| ACC028 | **Done.** Tests show the principal (view-only) cannot write owner records or change Principal access or Role permissions; a teacher cannot publish results; nobody can fake or delete activity-log entries from a browser; and a switched-off or plan-locked feature cannot be reached by a direct request (Phases 03 and 04) |
| ACC029 | **Done.** Commands and results are below. Every critical refusal and every allowed check passes |
| ACC030 | **Ready for your sign-off.** There is no data migration (old records keep their meaning), so there are no migration counts. The deploy order, rollback and live check are below |

**ACC009 (from Phase 02):** 108 of 171 screens now have checked actions (53 by hand and 55 from the rules). The other 63 are mostly report and summary screens, plus parent and student view screens, whose records are written by server actions or by several rules. Their actions are still the placeholder set and are marked `actionsVerified: false`.

## Test evidence (28 Dec 2026)

- `node --test tests/acc05-files.test.mjs tests/acc05-callables.test.mjs`: pass 8, fail 0.
- Emulator `tests/acc05-security.emulator.test.mjs`: pass 8, fail 0.
- Full suite without the emulator: pass 1829, fail 156. These are the same 156 old failures.
- Full suite on the emulator: pass 2463, fail 60. These are the same 60 old failures, with none new.
- Storage rules: compiled by Firebase (`validate_security_rules`, no errors).

## Rollout (ACC030): order matters

1. **Functions first:** `schoolFileOpen` (new), `draftSchoolText`, `getBenchmark`, `schoolFeePayInfo`, `schoolFeePayBegin`, `schoolFeePayConfirm`, `schoolFinMine`.
2. **Then push the website**, so pages open files through the server.
3. **Last, the storage rules.** If the rules went first, an old page would fail to open a file until refreshed.

**Rollback:**
- Storage: `git show 00da05b:storage.rules > storage.rules`, then `firebase deploy --only storage`.
- Website: revert the commit and push.
- Rolling back only reopens direct file reads for the same people as before. It never widens access beyond what Phase 04 allowed.
