# AZIZ One, Mark 5: server baseline, rollback rehearsal and closed-beta plan (website side)

Read on 2026-12-10. Evidence for ECO266, ECO280 to ECO285. Nothing here is invented: where a number needs real users, it says so.

## ECO283: server error baseline (read from the live Functions logs, 3 to 10 December 2026)
7 error entries in 7 days, none from a Mark 4 or Mark 5 function.
- 2 entries: "Invalid request, unable to process" (adminexecutive, publicplans). A browser or probe opened a callable address without the expected call. Harmless.
- 3 entries: Google Cloud CPU quota reached (msgretryrun, domainautoverify, adminsetupget) on 9 December while many functions were being deployed together. This is why Functions are deployed in small named sets, never all at once.
- 2 entries, one real defect: `coachingInsightsIntelligence` failed with "nextCh.docs is not iterable" (9 December, 10:31 UTC). Cause: two reads were listed in a different order from the names that receive them. Fixed on the branch with `tests/mark5-insights-order.test.mjs`. It goes live only after a Functions deploy that the owner approves.
Not measured and not guessed: page load time (p95) and crash-free percentage need real pilot users; cost per workspace comes from the Free usage tab once workspaces exist.

## ECO266: rollback rehearsal
1. Real Firestore emulator, same code as live (`migration.js` and `migrationadapters.js`): one small school and one coaching centre are mapped, migrated, compared, rolled back, and the old history is identical after each step. Run on the PC:
   `firebase emulators:exec --only firestore --project demo-aziz "node --test tests/migration.emulator.test.mjs"`
2. Backup readiness (live, read 2026-12-10): the daily backup schedule is on, delete protection is on, and one backup is READY (snapshot 9 December 11:28 UTC, kept until 16 December).
3. Restore rehearsal into a separate database (needs the owner's yes, small cost, deleted afterwards): `gcloud firestore databases restore --source-backup=projects/aziz-school-management-system/locations/asia-south1/backups/93fc8bc4-39c5-4ad3-a4f6-f96a0bb996a9 --destination-database=rehearsal --project aziz-school-management-system`. Compare document counts with the live database, then delete `rehearsal`. A separate staging project is not needed for this; it never touches the live database.

## ECO280 to ECO285: closed beta plan
Use Super Admin, Teachers, IDs and release, Closed beta tab.
1. ECO280: choose 1 pilot school (ABCD School) and 2 free workspaces (one tuition teacher, one coaching centre). Add them as pilot workspaces. Get each owner's written yes.
2. ECO281: ask each tester to use passport, earnings, calendar and attendance for 7 days. Every problem is recorded with steps to repeat it; a report without steps is refused by the screen.
3. ECO282: every defect is set to open, fixed, then retested. A defect cannot be retested before it is fixed.
4. ECO283: record the baseline numbers on day 1 and day 7: crash-free percentage, p95 load time, cost per workspace, Free workspaces near their limits.
5. ECO284: the owner ticks acceptance only when no blocking defect is open and cost per workspace is within the Free plan.
6. ECO285: write unresolved issues and choose go, conditional or no-go with reasons. The Android project records its own side.
Exit rule: a go needs zero open blocking defects, a recorded baseline and the owner's acceptance. Nobody can fake this: it needs real people for 7 days.
