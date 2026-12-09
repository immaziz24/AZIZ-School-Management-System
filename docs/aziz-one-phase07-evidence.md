# AZIZ One Mark 2, Phase 07 evidence: membership limits and permissions (ECO091 to ECO105)

Built 9 Dec 2026 on branch feat/aziz-one-mark1. Server: functions/membership.js (plus changes in teacherinvite.js). Tests: tests/membership.test.mjs (14 tests). Nothing deployed.

| ID | Item | Status | How |
|---|---|---|---|
| ECO091 | Store UID, tenant, type, role, status, scope | Built, tested | identityMemberships/{teacher}_{tenant}: uid, scope, scopeId, type (school, coaching, tuition), role, roles, status, active |
| ECO092 | Several roles in one tenant | Built, tested | up to 3 of teacher, head-teacher, coordinator; the first is the main role; set by the centre owner or school owner/principal |
| ECO093 | Personal hub separate from membership | Built, tested | joining, role changes and leaving never edit the teacher profile or AZIZ ID; the profile holds no membership fields |
| ECO094 | One active school teaching membership | Built, tested | refused at acceptance; leaving the first school frees the place |
| ECO095 | Three coaching memberships by default | Built, tested | the fourth is refused, even when all four are accepted at once |
| ECO096 | One independent tuition workspace | Built, tested | the limit is in the engine (tested); registration already gives one account per login, so it was one already |
| ECO097 | Limits from the authoritative backend | Built, tested | platformConfig/membershipLimits, read at every decision; bad stored values fall back to defaults |
| ECO098 | Authorised exception with audit | Built, tested | platform administrator only; one teacher; 1 to 365 days; audit line (who, what, when). The note is optional on purpose: you asked for no "reason" box for Super Admin actions |
| ECO099 | Changes without an Android release | Built, tested | next request uses the new number; teacherMembershipLimits lets the app read its own limits live |
| ECO100 | Active membership, role, entitlement, resource scope | Built, tested | teacherWorkspaceOpen checks all four; ends access at once when membership is revoked or the centre is switched off |
| ECO101 | Tenant isolation in Firestore and Storage rules | Verified by rule tests, not run in the emulator | new records have no browser rule; Storage allows only a school's own people, everything else closed |
| ECO102 | Admin SDK operations authorise on their own | Built, tested | every new server call is tried unsigned and as a stranger: refused, nothing written |
| ECO103 | Two schools inviting at once | Built, tested | both invitations exist; only one school gets the teacher |
| ECO104 | Fourth coaching acceptance | Built, tested | exactly three of four accepted at once |
| ECO105 | Concurrent exception and revocation | Built, tested | races between acceptance and revoke, grant or removal of an exception: always a valid outcome, never over the limit |

Concurrency is tested with a fake database that runs transactions one after the other, as Firestore does by retrying. Real-database confirmation can come with the emulator run later.
Super Admin screens for the limits and exceptions are not built; the server calls exist (adminMembershipLimitsGet/Set, adminLimitExceptionSet/Revoke).
Memberships made by the old migration have no type; they are not counted against these limits until Phase 08 tidies them.
Needs a Functions deploy to work live.
