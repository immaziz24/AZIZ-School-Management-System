# AZIZ One. Phase 01: backup, staging, schema mapping and rollback plan (ECO014, ECO015)

Date: 8 Dec 2026. Owner approved on 8 Dec 2026. Backup steps 1 and 2 are switched on.

## Backup (ECO014)
1. Switch on delete protection for the live database (no charge).
2. Add a daily Firebase backup schedule, kept 7 days. It covers the whole database, including tuition, coaching and ID records. Google bills
   backup storage. A Firebase restore goes into a NEW database, never over the live one.
3. Keep the app's nightly school backup as it is.
4. Not covered by 1 to 3: sign-in accounts and uploaded files. Plan their export before Phase 04.
5. Before Phase 04: do one practice restore and record the result.

## Staging
* Now: the local emulator for all tests. No test or migration run on production.
* Before Phase 04: create a Firestore database (asia-south1) in "AZIZ One Staging" (`tipsplitter-rs2sl`) and use made-up records only.
  Check who else uses that project first, because the Android notes mention it.

## Schema mapping (ECO015)
| Existing record | AZIZ ID | Held by |
|---|---|---|
| Tuition owner or coaching teacher account (Firebase UID) | TCH | the account |
| Coaching centre `institutions/{ins-...}` | COA | the centre, so it survives an ownership change |
| School `schools/{schoolId}` | SCH | the school (issued in Phase 04) |
| School teacher account | TCH, the same one if they already have it | the account (Phase 04) |

* Additive only: new collections `auidRegistry`, `auidOwners`, `userRates`, used by Cloud Functions only, with no browser rule.
* No existing document, UID, school ID, `ins-` ID or `TC-` ID is renamed or rewritten.

## Rollback
1. Redeploy the previous Functions and website commit. The "My AZIZ ID" card hides itself when the function is missing.
2. IDs already issued stay reserved. A wrong one is marked retired, never deleted or reused.
3. Existing school, tuition and coaching records need no repair, because this step does not write to them.

## Owner approval
* [x] Schema mapping and rollback approved (ECO015), 8 Dec 2026. Coaching prefix: COA.
* [x] Delete protection ON and daily backup (kept 7 days) created, 8 Dec 2026.
