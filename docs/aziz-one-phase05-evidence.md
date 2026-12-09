# AZIZ One Mark 2, Phase 05 evidence: institutional teacher search (ECO061 to ECO075)

Built 9 Dec 2026 on branch feat/aziz-one-mark1. Server: functions/teachersearch.js. Tests: tests/teachersearch.test.mjs (9 tests). Nothing deployed.
A centre or school finds a teacher ONLY by exact AZIZ ID. There is no search by name, no list, no wildcard.

| ID | Item | Status | How |
|---|---|---|---|
| ECO061 | Exact teacher AUID field in staff management | Built | Coaching: Teachers > "Find by AZIZ ID" tab. School: box under the owner's AZIZ ID card in the school app. Tuition owners have no teachers screen, so no field there |
| ECO062 | Validate length and characters | Built, tested | exactly 12 characters, letters and numbers from the ID alphabet, teacher prefix TCH; centre and school IDs are refused here |
| ECO063 | Restrict to authorised administrators | Built, tested | coaching or tuition owner; school owner or principal; a centre teacher, school teacher, parent, switched-off account and stranger are refused. School screen shows it to the owner only (the server also allows the principal) |
| ECO064 | Resolve through trusted backend | Built, tested | institutionTeacherLookup and schoolTeacherLookup read the registry and profile on the server; the old open teacherPreview call was removed |
| ECO065 | Verify requesting tenant and role | Built, tested | the caller's own active membership is checked; a tenant id sent by the browser is not trusted; school role read from the school's own members record |
| ECO066 | Minimal permitted preview | Built, tested | name, AZIZ ID, verification status, plus fields the teacher ticked |
| ECO067 | Exclude address and emergency contact | Built, tested | never in a preview, even if ticked |
| ECO068 | Exclude certificates and earnings | Built, tested | not in the field list, so they cannot appear |
| ECO069 | Teacher visibility preferences | Built, tested | nothing shown unless ticked |
| ECO070 | Rate-limit by actor | Built, tested | 30 lookups an hour per person, used before the ID is looked at; if the counter fails nothing is looked up |
| ECO071 | Reject bulk and wildcard | Built, tested | lists, commas, *, %, partial IDs and objects are refused before any lookup |
| ECO072 | Log suspicious patterns | Built, tested | 5 unknown or invalid IDs within 10 minutes raises one alert an hour (lookupAlerts) and a log warning; every lookup is recorded in teacherLookups |
| ECO073 | Test valid, invalid, unknown IDs | Built | unknown, retired and non-teacher IDs all answer the same "not found" |
| ECO074 | Test unauthorised and cross-tenant | Built | see ECO063 and ECO065 tests |
| ECO075 | Preview shows only approved fields | Built | test tries to force every private field and checks only approved names appear |

New collections teacherLookups, lookupStats, lookupAlerts: Functions only, no browser rule.
Needs a Functions deploy before it works live. The school screen update needs the website published (sign-in.mjs loads auid-card v=auid-3); after publishing, one hard refresh (Ctrl+F5) may be needed.
Reading the alerts: a Super Admin screen for lookupAlerts is not built yet; the alerts are in Firestore and the Functions log.
