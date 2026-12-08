# AZIZ One. Phase 01: plan grants, role routes and Android F-IDs (ECO011, ECO012)

Read on 8 Dec 2026. Nothing was changed in the Android project or in live data.

## Plan grants (ECO011)
* Grant chain: `featureCatalogue` (state, rollout, plans, roles) + the school's plan in `billing/main` + `featureOverrides`
  are published to `schools/{id}/entitlements/main`, which the apps read.
* The live `plans` collection is empty, so Light, Starter, Elite and Growth grant nothing different today.
* Light's rule (Student and Parent portals denied) is not built. It belongs to the four-plan school roadmap.

## Role routes (ECO011)
School app, `/app?school=<id>`:
| Role | Where sign-in lands |
|---|---|
| Owner | Full school dashboard |
| Principal | School dashboard, view only plus leave approval and notices. Owner switches: payroll (off), fees (on), admissions (on) |
| Accountant | Fee office |
| Office | Admission desk only |
| Teacher | Teacher workspace. A class teacher also gets daily attendance |
| Non-teaching staff | A signed-in message, no records |
| Student, Parent | Family portal. Can be switched off platform-wide |

* Super Admin: `/admin`. Looking inside a school needs a time-limited access pass, view only.
* Tuition and coaching: `/tuition`, `/coaching`.
  * Tuition owner: Dashboard, Students, Batches, Fees, Attendance, Reports, Settings.
  * Coaching owner: Dashboard, Students, Teachers, Subjects, Batches, Fees, Expenses, Attendance, Timetable, Examinations, Announcements,
    Reports, Settings.
  * Coaching teacher: Dashboard, Batches, Attendance, Timetable, Examinations, Announcements.

## Android F-IDs (ECO012)
Source: the Android project's own notes (`PROGRESS.md` and related files), not a re-test.
| F-IDs | Recorded state |
|---|---|
| F046 | Verified on emulator |
| F047, F048 | Waiting for a live or runtime test |
| F030 | Pending (needs a physical phone check) |
| F094 to F097, F099, F100 | Built or in progress; device tests open |
| F102 | Open |
| F103 to F105, F107, F108 | Built or in progress; reconciliation or device tests open |
| F110, F111, F113 to F116 | Built or in progress; verification open |

* Android roadmap: 13 of 150 tasks verified or delivered; fully verified feature mappings 0 of 158.
* The Android project uses "AZIZ One Staging" with Email/Password on. Agree changes to that project with the Android work.
* The web-side capability inventory by blueprint group is in the audit file.
