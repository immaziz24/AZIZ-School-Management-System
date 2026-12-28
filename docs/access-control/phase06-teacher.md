# Phase 06 — School teacher permissions (ACC031–ACC035)

Batch 74. Website only (there is no Android project). All tests use synthetic data on the Firestore emulator; nothing was tried on the live site.

## What changed

1. **Exactly the 20 existing teacher screens (ACC031).** The owner's Role permissions screen lists the 19 switchable teacher screens in the dashboard's own groups (Teaching, My work, School), plus My Assignment shown as "Always on (the teacher's home)". No screen was added. A line shows the counts by plan, read from the registry: Light 5 · Starter 10 · Elite 19 · Growth 20. Screens the school's plan doesn't include show as locked with the plan they need (Live Classes: Growth).
2. **Off / View / Manage (ACC032).** Screens where a teacher saves something get three levels. Screens that only show information (My Pay, Notices, Timetable, Calendar, Cover Duties, My Attendance) stay a plain on/off, because View would mean the same as on there. Manage is the default, so a school that never touched the screen keeps today's access. Only Off and View are stored. A personal choice for one teacher beats the all-teachers setting. Saves keep Phase 04's revision check and audit entry. There is no reason box.
3. **Teacher screens follow the setting (ACC033).** Off hides the tile. A direct link to an Off screen (for example `#m=teacher-homework`) shows "Your school owner has switched this off for you." instead of a blank page. View opens the screen with the note "View only: the school owner lets you look at this screen but not save changes here."
4. **The database enforces it (ACC034).** In `firestore.rules`, `teacherFeatureOn` now needs Manage, so View and Off both refuse saving. Newly covered: checking in, attendance disputes, requesting leave, asking for approval, and approving student leave. Removing a teacher's own homework, study material, lesson plan, test or test score, and editing or removing a live class, now also needs Manage, and so does withdrawing an approval request. The plan check still comes first, so Manage never opens a screen the plan doesn't include. Class and subject checks are unchanged: a switch never widens where a teacher works.

## Evidence (ACC035)

| Check | Result |
|---|---|
| `node --test tests/acc06-teacher.test.mjs` | 8 pass |
| Emulator `tests/acc06-teacher.emulator.test.mjs` | 5 pass. Covers View/Off refusing saves; a personal Manage beating View; Homework Off refusing add and remove; View still reading; Light/Starter/Elite/Growth on the study-materials screen (Light refused, others allowed) |
| Full emulator suite | 2476 pass / 60 fail, the same 60 as before |
| Full suite without emulator | 1837 pass / 156 fail, the same 156 as before |
| Compiled rules size | about 251,400 bytes (limit 256,000) |
| Browser check of the owner screen | segments, locked tile, always-on tile, save and reload keep View; axe: no issues; mobile: no sideways scroll. `evidence/acc06-desktop.png`, `evidence/acc06-mobile.png` |
| Browser check of the teacher dashboard | Homework Off: the tile is gone and the direct link shows the message. Study materials View: the screen opens. `evidence/acc06-direct-link.png` |

Count differences: none. Plans still open 5/10/19/20 teacher screens, and prices and entitlements are unchanged.

## Deploy

Rules (`firestore:rules`) and the function `schoolRolePerms`, then push for the website. This needs owner approval. Live check: see the batch notes.
