# AZIZ One Mark 1, Phase 03 evidence: teacher and coaching registration (ECO031 to ECO045)

Built 9 Dec 2026 on branch feat/aziz-one-mark1. Gate: "Both free registration routes pass tests."
Test file: tests/teacherreg.test.mjs (15 tests). Nothing deployed or merged.

| ID | Item | Status | Where | Test |
|---|---|---|---|---|
| ECO031 | Free independent teacher registration | Built | functions/teacherreg.js register, page /teacher | registration needs a verified email and is safe to repeat; rate limited |
| ECO032 | Name, tuition-name and contact validation | Built | checkProfile; checkInstitution unchanged for tuition | name and mobile are checked |
| ECO033 | Contact ownership verification | Built | Email proven by the 6-digit email code. Mobile proven by a 6-digit code sent to the saved number (hashed, 10 minutes, 5 wrong tries, one a minute, five an hour, dies if the number changes). Delivery needs an SMS provider (sendPlatformSms in index.js); until then it says so and the mobile stays self-declared | mobile ownership tests |
| ECO034 | Coaching onboarding: branding, location | Built | checkInstitution coaching: state, district, contact person, landmark (logo already existed) | both free routes |
| ECO035 | Branches, courses, batches, working hours | Built | checkInstitution coaching: branches (10), courses (30), working hours; batches already existed | both free routes |
| ECO036 | Isolated free centre with owner membership | Verified earlier | registerInstitution | unchanged |
| ECO037 | 30-field teacher profile | Built | FIELDS (30, blueprint order), teacherProfileSave, photo upload | 30 sections |
| ECO038 | Profile completion tracking | Built | completion(): percent, missing required fields, ready for invitations | profile edit test |
| ECO039 | Availability | Built | availability slots (day, start, end) | validation test |
| ECO040 | Qualifications, experience, subjects, classes | Built | profile fields the teacher edits | profile edit test |
| ECO041 | Certificate upload with scoped access | Built | teacherCertificateAdd/Get/Remove; private storage teacherCerts/{uid}/; only the owner can fetch | certificates test |
| ECO042 | Verified vs self-declared | Built | fieldStatus; only adminTeacherVerify marks verified; editing a verified field removes its proof | verification test |
| ECO043 | Field visibility and consent | Built | nothing shown by default; centre preview shows ID, name, status plus ticked fields; DOB, address, mobile, email, emergency contact never | visibility test |
| ECO044 | Existing account detection, recovery, linking | Built | contact hashes (teacherContacts); teacherLinkCheck; duplicate refused with "sign in to that account"; names never merge accounts; password reset on the page | duplicate test |
| ECO045 | Tests of both routes and owner-teacher dual role | Built | owner who is also a teacher keeps one teacher ID, separate from the centre ID | dual role test |

## Safety
- New collections teacherProfiles and teacherContacts have no browser rule: Functions only, rules size unchanged.
- No AZIZ ID is ever changed; the teacher ID comes from the existing engine.
- Every call is rate limited per account (new buckets teacher-reg, teacher-cert).

## Still owed
- An SMS provider must be chosen and its key entered by the owner before mobile codes are actually delivered (plug into sendPlatformSms). The code logic is built and tested.
- Admin screen to verify teachers (adminTeacherVerify exists; screen comes with Phase 05 or when you ask).
- Real-emulator run and live check after deploy.
