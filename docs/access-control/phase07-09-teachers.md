# Phases 07–09 — Coaching teachers, one teacher's exceptions, and assignments (ACC036–ACC050)

Batch 75. Website only. All tests use synthetic data: the real function code and the real Firestore rules on the emulator, plus a browser check of the owner screen against the real permission engine. Nothing was tried on the live site.

## Phase 07 — Coaching teacher permissions (ACC036–ACC040)

1. **Same engine and screen as schools (ACC036).** The coaching owner's Teacher permissions screen shows the seven audited menu items. Dashboard and Batches are always on. Attendance and Examinations get Off / View / Manage. Timetable and Announcements stay on/off, because there's nothing to save there. Student 360 shows its two actions. No school plan line is shown.
2. **Old switches kept (ACC037).** "See full student profile" and "Add notes" are Student 360's two actions under their old names. Saved records from before Batch 67 already have today's shape, so nothing is migrated. A normaliser (tested on old records, run twice) only drops values that were never valid. Hiding a note now also needs Add notes. Searching Student 360 needs either action.
3. **Navigation (ACC038).** View opens a screen, but the server refuses saving: marking attendance, creating or editing an exam, and saving marks. The teacher sees a "View only" note. A link or button to a switched-off screen now says "… is switched off for you" instead of silently going to the Dashboard. Memberships are never changed.
4. **Batch scope (ACC039).** A Batch A teacher is refused Batch B through every route tested: attendance, marks, exam save, Student 360 profile, notes and search.
5. **Baseline (ACC040).** With no saved record, all six switches and all seven menu items stay as they were. Registry check: no conflict. Every switch is a registry switch, and View is offered exactly where the registry lists a saving action.

## Phase 08 — One teacher's exceptions (ACC041–ACC045)

1. **Teacher list (ACC041).** Only active teachers of this school or centre are listed. A search box finds teachers by name or email. Each teacher shows what they're assigned to.
2. **Same / Off / View / Manage (ACC042).** "Same" follows All teachers, and nothing is stored for it. Any other choice is stored exactly as chosen, even when it equals the all-teachers value, so it keeps holding if All teachers changes later. Each tile shows what the teacher gets now, where that comes from, and the all-teachers value. Plan-locked screens can't be changed, and the server refuses a personal grant of a plan-locked screen.
3. **Preview (ACC043).** It asks the server what the teacher would get, using the same evaluator. It saves nothing and signs in as no one. Tests confirm the preview equals the server's result after saving, for both coaching and schools. Teachers can't preview.
4. **Save and conflicts (ACC044).** Each save returns the server's receipt ("Saved as version N. Changed: Homework View → Manage"). If two tabs edit the same teacher, the second save is refused and changes nothing; the screen reloads and lists the choices that weren't saved.
5. **Reset (ACC045).** "Remove exceptions" removes only that teacher's exceptions. It writes an audit entry and updates the counts. All-teacher defaults, other teachers, batches and memberships stay as they were.

## Phase 09 — Assignments decide where (ACC046–ACC050)

1. **Schools (ACC046).** Database rules, tested on the emulator: a teacher assigned Class 6 Mathematics can add homework only for Class 6 Mathematics, and can mark attendance only for Class 6, where they are class teacher. A personal Manage changes neither.
2. **School scope on the owner screen (ACC047).** "Teaches" and "Class teacher of" are shown, with a link to Teacher Assignment. The coaching screen links to Teachers → Assign to batches. Switching screens on creates no assignment (tested).
3. **Coaching (ACC048).** A teacher reaches a batch only through the batch's own teacher list, or a class name of theirs that isn't blank. Before this fix, a batch with no class name could match a teacher with an empty class entry, a quiet whole-centre fallback; that is now closed. A teacher with no batch sees empty lists.
4. **Assignment removed (ACC049).** The server re-reads assignments on every call, so the next read or write is refused at once (tested for coaching and in the school rules). On the coaching teacher screen, such a refusal clears the kept answers and reloads that teacher's access, so old lists go away.
5. **Several workspaces (ACC050).** The same login was tested in a school and two coaching centres:
   - each workspace has its own policy;
   - a switch in one centre doesn't affect the other;
   - a batch ID from one centre doesn't work in another;
   - no owner can read or save another school's or centre's policy.

## Evidence

| Check | Result |
|---|---|
| `node --test tests/acc07-09.test.mjs` | 10 pass |
| Emulator `tests/acc07-09-callables.emulator.test.mjs` (real functions) | 14 pass |
| Emulator `tests/acc09-scope.emulator.test.mjs` (real rules) | 2 pass |
| Full emulator suite | 2501 pass. The only new failure was an old test that pinned the exact `canReachBatch` text; it's updated, and the other 60 failures are old ones |
| Full suite without emulator | 1847 pass / 156 fail, the same 156 as before |
| Browser check of the owner screen (real engine through the harness) | search; scope and link; Same/Off/View/Manage; preview equals the server; receipt; conflict lists unsaved choices; reset; axe: no issues; mobile: no sideways scroll. `evidence/acc08-desktop.png`, `evidence/acc08-mobile.png` |

Not browser-tested here: the coaching teacher's own pages (`institution.mjs`) need a live Firebase sign-in, which this workspace can't reach. They are covered by source tests and the server tests above, and need the live check. On a View-only coaching screen the save buttons are still visible; the note explains, and the server refuses the save.

## Deploy

Functions, as a named list (never all):
- `institutionApi`. **Required:** the coaching pages reach every coaching call through this one gateway, which runs the handlers from its own deployed copy of the code. Without it, the coaching teacher screens keep the old behaviour.
- `tuitionPermsGet`, `tuitionPermsSave`, `schoolRolePerms`, `resolveMyInstitutions`.
- `tuitionAttendanceGet`, `tuitionAttendanceMark`, `tuitionAttendanceHistory`, `tuitionBatchList`.
- `coachingExamSave`, `coachingExamList`, `coachingMarksGet`, `coachingMarksSave`, `coachingMyTeacherDetails`, `coachingTeacherHome`.
- `tuitionStudent360Get`, `tuitionStudentFind`, `tuitionStudentNoteAdd`, `tuitionStudentNoteHide`.

Then push for the website. No rules change. Needs owner approval.
