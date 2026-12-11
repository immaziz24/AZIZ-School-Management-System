# Unified roadmap, Phase 02 audit: Student lifecycle (011 to 022)

Read-only. Nothing was changed. Checked: live `tuition-ui`, `coaching-ui`, `institution.mjs`, and the backend `tuitionStudentStatus`, `tuitionStudentList`, `tuitionAttendanceGet/Mark`. The school app (`/app`) student status model was NOT audited yet.

## What exists today
- One status field on each student: `active`, `inactive` (shown as "Pause") or `archived`. It changes at once; there are no dates.
- Button "Pause" (active student), "Activate" (any other), "Archive" (asks for a reason, 3 letters minimum). The same screen serves tuition and coaching.
- Callable `tuitionStudentStatus` (owner only): updates status and `statusReason`, adjusts the active-student count, writes an audit row (actor, from, reason, time). The free-plan limit is checked when activating.
- Fee charges are not touched by a status change, so earlier dues stay.
- Attendance lists and saving use active students only.
- Filter on the student list: Active, Inactive, Archived, All.

## Classification
| ID | Requirement | Status | Note |
|---|---|---|---|
| 011 | Repair existing Pause button | BLOCKED (cause not found) | Button and callable look correct in code and the live files. Needs the exact error from a coaching account (see below). |
| 012 | Pause effective date | Not started | Status flips now; no date. |
| 013 | Pause reasons and private notes | Partial | Reason saved but not asked for on pause; no private notes; only the latest reason is on the student (history is in the audit rows). |
| 014 | Scheduled pause | Not started | |
| 015 | Scheduled resume | Not started | |
| 016 | Manual resume and rejoining | Partial | "Activate" works and checks the limit; no rejoin date, note, or fee restart rule. |
| 017 | Temporary leave | Not started | |
| 018 | Permanent discontinuation | Not started | Only "archived" exists. |
| 019 | Student archiving | Complete | Reason required, audited. |
| 020 | Archived restoration | Partial | Works through "Activate"; no restore event or reason. |
| 021 | Status-wise filtering | Complete (tuition/coaching) | Will extend when new statuses arrive. School app not checked. |
| 022 | Attendance in inactive periods | Partial | Inactive students are left out of today's list, but with no dates old marks and reports cannot tell a paused period from an absence. |

Counts: complete 2, partial 4, not started 5, blocked 1.

## Proposed build (after approval)
1. Event list per student `students/{id}/lifecycle/{eventId}`: type (pause, leave, resume, discontinue, archive, restore), effective date, reason, private note, actor, created time, a client key so a repeat click is ignored. Server-only collection (no browser rule).
2. One callable `studentLifecycleChange` (owner only, idempotent, confirmation in the UI) plus a daily job that applies scheduled pauses and resumes on their date.
3. Fee policy: tuition default is to stop new monthly charges while paused; coaching gets an owner setting (stop or keep charging); never edits or removes charges already created.
4. Attendance: lists skip people paused or on leave on that date; reports exclude those dates.
5. UI: Pause and Resume forms with date, reason and private note; a Leave option; Discontinue; Restore; filters with every status; history list on the student.
6. Repair 011 first, with a test that clicks the real button path.
