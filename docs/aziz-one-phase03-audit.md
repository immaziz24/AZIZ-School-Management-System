# AZIZ One Mark 1, Phase 03 audit: teacher and coaching registration (ECO031 to ECO045)

Audited 9 Dec 2026 against branch feat/aziz-one-mark1 before building. See aziz-one-phase03-evidence.md for the result. Status: Verified / Partial / Not started.

## What exists today
- registerInstitution (functions/index.js): needs a signed-in account with a verified email; creates institutions/{ins-id}, owner membership, entitlements, audit. Retry-safe (id comes from the account). One institution per account.
- checkInstitution: tuition form (full name, tuition name, mobile, locality) and coaching form (centre name, owner name, address, PIN, year, teacher and student estimates, mode, classes, subjects).
- sendInstitutionVerification / verifyInstitutionOtp: 6-digit email code, hashed, 10 minutes, 5 wrong tries, resend limits. EMAIL ownership only.
- coachingTeacherSave / Status / List, acceptTeacherInvite: teachers are records the owner types in (about 15 fields). A teacher can sign in only through an owner invite, and only with no other membership.
- AZIZ ID (auid.js, auidapi.js): teacher ID is issued per person, not per centre.

## Gap list
| ID | Item | Status | Gap |
|---|---|---|---|
| ECO031 | Independent teacher registration route (free) | Not started | No self-registration for teachers. Today a teacher only exists via an owner invite. |
| ECO032 | Name, tuition-name, contact validation | Partial | Tuition and coaching forms validate. No teacher form. |
| ECO033 | Contact ownership verification | Partial | Email code works. Mobile ownership is not checked (AZ-010). |
| ECO034 | Coaching onboarding: branding, location | Partial | Name, address, PIN, logo exist. District, state, locality, contact person missing. |
| ECO035 | Branches, courses, batches, hours | Partial | Batches exist. Branches, courses, working hours missing. |
| ECO036 | Isolated free centre with owner membership | Verified | registerInstitution does this. |
| ECO037 | 30-field teacher profile | Not started | Only about 15 owner-typed fields. |
| ECO038 | Profile completion tracking | Not started | |
| ECO039 | Availability | Not started | |
| ECO040 | Qualifications, experience, subjects, classes | Partial | Owner-typed record has them. Teacher cannot edit. |
| ECO041 | Certificate upload with scoped access | Not started | Staff vault exists for schools only. |
| ECO042 | Verified vs self-declared | Not started | |
| ECO043 | Field visibility and consent | Not started | |
| ECO044 | Existing verified account detection, recovery, linking | Not started | Must never merge by name. |
| ECO045 | Tests of both free routes and owner-teacher dual role | Not started | Gate: both free routes pass tests. |

## Build plan
1. functions/teacherreg.js (no outside dependencies): 30-field check, completion percentage, visibility, verified vs self-declared.
2. Teacher-only collection teacherProfiles/{uid}, Functions-only (rules budget), AUID kept as is.
3. Callables: teacherRegister, teacherProfileGet, teacherProfileSave, teacherCertificateAdd, teacherLinkCheck.
4. Coaching onboarding fields and branches/courses/hours inside the existing institution profile.
5. Tests for both routes, and owner who is also a teacher.
