# AZIZ One Mark 2, Phase 06 evidence: invitation and acceptance (ECO076 to ECO090)

Built 9 Dec 2026 on branch feat/aziz-one-mark1. Server: functions/teacherinvite.js. Tests: tests/teacherinvite.test.mjs (12 tests). Nothing deployed.
A coaching centre or school invites one teacher (found by exact AZIZ ID). Nothing is added to the centre until the teacher accepts.

| ID | Item | Status | How |
|---|---|---|---|
| ECO076 | Role and employment type | Built, tested | roles: teacher, head-teacher, coordinator. Employment: full-time, part-time, visiting, contract |
| ECO077 | Subjects, classes, batches, start date, terms | Built, tested | at least one subject; start date within the next year; terms up to 1000 characters, markup stripped |
| ECO078 | Eligibility and inviter authority | Built, tested | coaching owner or school owner/principal only; centre must be active, a coaching centre, below the 10-teacher limit; teacher must exist, not be the inviter, not already a member. Unknown, retired and non-teacher IDs give the same answer |
| ECO079 | Pending invitation with expiry | Built, tested | 14 days |
| ECO080 | No duplicate pending invitation | Built, tested | one lock per centre and teacher; two sent at once create only one; a new one is allowed after cancel, decline or expiry |
| ECO081 | Cancel, decline, expiry | Built, tested | expiry is applied the moment it is read or answered (no timer needed) |
| ECO082 | Recipient-only in-app alert | Built, tested | only the invited teacher can read it; it shows the headline, never the terms |
| ECO083 | Optional push to an authorised device | Server built, tested | teacher registers own device (teacherDeviceRegister); a failed push never blocks the invitation. No screen registers a phone yet: the Android app will do that |
| ECO084 | Secure invitation detail with terms | Built, tested | only the invited teacher; anyone else gets "not found" |
| ECO085 | Explicit acceptance | Built, tested | the teacher must tick "I have read and accept these terms" |
| ECO086 | Recheck identity, state, limits | Built, tested | profile, active AZIZ ID, centre still active, centre limit, not already a member, all inside the acceptance |
| ECO087 | Membership once, audited | Built, tested | identityMemberships/{teacher}_{centre}; one audit line per change (teacherInviteAudit) |
| ECO088 | Test accept, decline, cancel, expiry | Built | a finished invitation cannot turn into another outcome |
| ECO089 | Test simultaneous acceptance and retries | Built | three accepts at once = one membership; two teachers for the last seat = one wins; retries are harmless. Tested with a fake database that runs transactions one at a time; real Firestore does the same by retrying |
| ECO090 | Workspace only after activation | Built, tested | "Your institutions" lists only active memberships; pending, cancelled, declined, expired and failed give nothing |

Screens: coaching Teachers > Find by AZIZ ID > "Invite this teacher" form, and a new Invitations tab (list, cancel). Teacher page /teacher: Invitations panel (read terms, accept or decline) and Your institutions.
School side: the server calls exist (schoolTeacherInvite, schoolInviteList, schoolInviteCancel) and are tested; the school app has no invite form yet.
Not in this phase: acceptance does not yet add the teacher to the centre's old teacher list or the school's members list, so nothing in the centre's existing screens changes. That connection is next.
New collections are Functions-only (no browser rule). Needs a Functions deploy and a website publish to work live.
