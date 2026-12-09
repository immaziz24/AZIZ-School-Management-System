# AZIZ One Mark 1, Phase 04 evidence: existing account migration (ECO046 to ECO060)

Built 9 Dec 2026 on branch feat/aziz-one-mark1. Engine: functions/migration.js. Tests: tests/migration.test.mjs (10 tests). Nothing deployed, nothing run on live data.

Rule of this phase: the old records (schools, members, memberships, students, attendance, marks, salary, homework) are only READ. The engine adds records in four new Functions-only collections (identityMemberships, identityLinks, duplicateCases, migrationRuns) and can remove exactly what it added. Issued AZIZ IDs are never removed.

| ID | Item | Status | How |
|---|---|---|---|
| ECO046 | Map legacy teacher records to existing UIDs | Built, tested on sample data | buildPlan reads every school and centre role, matches the account by uid |
| ECO047 | Map institutional roles to membership records | Built, tested | one identityMemberships record per staff role (owner, principal, teacher, accountant, staff, office); parents and students keep their old login |
| ECO048 | Identify ambiguous duplicates for review | Built, tested | different accounts sharing an email or mobile become a duplicate case; same name alone never does |
| ECO049 | Generate AUIDs for verified legacy teachers | Built. Pilot test (tests/migration.emulator.test.mjs) checks a verified teacher gets an ID and an unverified one does not; run owed on the owner's PC | only accounts with a verified email and no duplicate case; others are listed with the reason |
| ECO050 | Create memberships without deleting history | Built, tested | create-only, safe to repeat; test proves nothing under schools/ or memberships/ is written |
| ECO051 | Compare before and after counts | Built, tested | counts of students, attendance, marks, homework, payroll, staff, members per school before and after; any difference sets the run to needs-review |
| ECO052 | Verify ownership of both accounts | Built, tested | both emails verified, or the admin confirms after checking with the person |
| ECO053 | Explicit approval for reconciliation | Built, tested | an approval tick is required; nothing happens without it |
| ECO054 | Preserve references and audit merge decisions | Built, tested | a "link" only: the second account points to the main one; no data moves; decision recorded on the case and in the platform audit |
| ECO055 | Verify existing school role logins | Built, tested | LOGIN_ROLES unchanged; apply never writes to school members |
| ECO056 | Compare attendance, marks, salary, homework history | Built. The pilot seeds students, attendance, marks, homework, payroll and staff, and checks the counts are identical after apply and after rollback; run owed on the owner's PC | same count check as ECO051; the real numbers come from the pilot |
| ECO057 | Backward-compatible APIs and routes | Built, tested | test lists every existing callable and route that must still exist |
| ECO058 | Small-school pilot in staging | Pilot written, run owed | one small school plus a coaching centre on the real Firestore and Auth emulators (a safe copy, not the cloud staging project): dry run, apply, compare, repeat, rollback. The cloud staging project still has no database |
| ECO059 | Test rollback and feature flags | Built, tested | switch platformConfig/migration (enabled, allowApply); rollback removes only what a run added |
| ECO060 | Approval before production migration | APPROVED by the owner on 9 Dec 2026 (plan approved after the pilot passed). The live switch (productionApproved) stays OFF until the owner decides to run the real migration | on the live project apply refuses until productionApproved is true. adminMigrationApprove sets it only when the exact words APPROVE PRODUCTION MIGRATION are sent, and can revoke it |

## What you must do before a real run
1. Practice restore of the daily backup (due before this phase, Phase 01 item 014).
2. Run the emulator pilot on your PC: firebase emulators:exec --only firestore --project demo-aziz "node --test tests/migration.emulator.test.mjs" (ECO049, ECO056, ECO058). A cloud staging database is optional.
3. Only then decide about production. The first live action is the read-only dry run.

## Safe order on live
dry run (reads, writes a report) -> review duplicate cases -> pilot on one school -> compare counts -> approve -> apply -> keep rollback ready.
