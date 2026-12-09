# AZIZ One Mark 2, Phase 08 evidence: employment lifecycle (ECO106 to ECO120)

Built 9 Dec 2026 on branch feat/aziz-one-mark1. Server: functions/employment.js (plus state rules in membership.js). Tests: tests/employment.test.mjs (15 tests). Nothing deployed.
States of a membership: active, notice (leaving on a set last day), suspended (access paused, place kept), ended (no access, place freed), archived. Ending changes only the membership, the access marker and the history.

| ID | Item | Status | How |
|---|---|---|---|
| ECO106 | Employment terms and assigned resources | Built, tested | terms, employment type, start date, subjects, classes, batches and assigned resources; every change is kept (before and after) and the teacher is told |
| ECO107 | Active, notice, suspended, ended, archived | Built, tested | allowed moves only; a notice ends by itself after its last day, with no timer |
| ECO108 | Keep institution-owned history | Built, tested | the owner's Team list keeps past teachers, their terms, end reason and full history; archived ones are hidden unless asked for |
| ECO109 | Teacher separation request | Built, tested | teacher asks (last day within 90 days); the institution accepts (notice) or declines with a reason; one open request at a time |
| ECO110 | Termination with reason | Built, tested | reason needed for notice, suspend, end; recorded with who and when; another institution cannot end this teacher |
| ECO111 | Disputes to the Super Admin | Server built, tested | teacher or institution raises one dispute per membership; Super Admin restores, confirms the end, or dismisses (note optional, as you asked); audited |
| ECO112 | Revoke access on separation | Built, tested | next request is refused |
| ECO113 | Ended workspace leaves the switcher | Built, tested | suspended is listed but marked and cannot be opened |
| ECO114 | Invalidate stale grants and listeners | Built, tested (see note) | access is checked live on every call, and a counter on teacherAccess changes with each state change; the app asks teacherAccessState to drop old screens and listeners |
| ECO115 | Keep account and other memberships | Built, tested | profile, AZIZ ID and other memberships unchanged; the place is given back |
| ECO116 | Keep historical payroll and academic records | Built, tested | the test proves an ending writes nothing to the institution's payroll, attendance, marks or teacher records |
| ECO117 | New school when limits allow | Built, tested | blocked while the old place is held (active, notice, suspended); allowed once it has ended |
| ECO118 | Suspension and reactivation | Built, tested | |
| ECO119 | Separation while signed in | Built, tested | the very next request is refused; an old answer to an invitation cannot reopen it |
| ECO120 | Unrelated workspaces stay open | Built, tested | other places and other teachers are unaffected |

Screens: owner's Team tab (coaching) with notice, suspend, reactivate, end, archive and request answers; teacher page shows the state of each place, Request to leave, Report a problem.
Notes:
- ECO114: there is no live push to the phone. The app (or the page) calls teacherAccessState when it opens, resumes or gets a refusal. A live listener would need a new browser rule and the rules file is near its size limit.
- School side: server calls exist and are tested (schoolEmployment*, schoolSeparationRespond, schoolDisputeRaise); the school app has no Team screen yet. No Super Admin screen for disputes yet (adminDisputeList and adminDisputeResolve exist).
- The older "remove from centre" call from Phase 07 still works and now sets the state to ended.
- Tests use a fake database that runs transactions one at a time. Needs a Functions deploy to work live.
