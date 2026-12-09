# AZIZ One Mark 4, Phase 13: Unified calendar (ECO181 to ECO195). Website and backend side

Built on branch `feat/aziz-one-mark1`. Tests: `tests/calendar.test.mjs` (8). The phone calendar items (ECO184 to ECO186) belong to the Android project and are not counted here.

| ECO | What the server does | Evidence |
|---|---|---|
| 181 | Serves a teacher's school lessons: `schools/{id}/timetable` where `teacherUid` is the teacher, only for schools where the teacher holds a live membership | test ECO181 to ECO183 |
| 182 | Serves coaching classes (`institutions/{id}/sessions`, through the centre's own teacher record linked to the AZIZ account) and tuition batches (`days` and times of active batches) | same |
| 183 | One shape for every source: ISO weekday (1 Monday), start and end as HH:MM and minutes, time zone `Asia/Kolkata`. A bad record is skipped, never guessed | same |
| 187 | Overlap by even one minute is a clash; one class ending exactly when the next starts is not | test ECO187 and ECO188 |
| 188 | Travel buffer (default 30 minutes, the teacher sets 0 to 120) between two DIFFERENT institutions; exactly the buffer is enough | same |
| 189 | Nothing is cached. Every read recomputes from live records and returns a `version` that changes when the schedule changes | test ECO188 and ECO189 |
| 190 | Busy and free only: merged intervals per weekday, no title, place, class or institution | test ECO190 to ECO192 |
| 191 | The institution view never contains another employer, not even as a total; workload shows only the hours worked at the asking institution | test ECO190 to ECO195 |
| 192 | `teacherCalendarSettings/{uid}.shareAvailability`, off by default, changed only by the teacher; when off the institution gets `{shared:false}` and nothing else | test ECO190 to ECO192 |
| 193 | Boundary and buffer tests | test ECO187 and ECO188 |
| 194 | An ended, archived, suspended or revoked membership removes that schedule at once; a notice period keeps it; a notice past its last day counts as ended; a returning membership brings it back | test ECO194 |
| 195 | Weekly teaching time per place and in total for the teacher; per-place only for an institution; unknown ID, not-a-teacher and not-a-member all answer the same, so this cannot be used to look people up | test ECO190 to ECO195 |

## Safety
* One new record, `teacherCalendarSettings/{uid}`, Functions only (no browser rule; the rules file is unchanged).
* Callables: `teacherCalendar`, `teacherCalendarSettingsGet/Set`, `institutionTeacherAvailability`, `institutionTeacherWorkload` (through the institution gateway), `schoolTeacherAvailability`, `schoolTeacherWorkload`. Rate limit 120 an hour (`teacher-calendar`).
* Screens: the teacher page has "My calendar"; the centre's Team tab has "Hours and free time". The school app has no screen yet (the server calls exist).

## Known limits
* A school teacher appears only if the school has an AZIZ membership for them (accepted invitation or migration). Existing school teachers without one are added when the migration runs, which is still switched off.
* Coaching classes are matched through the teacher record linked to the AZIZ ID (the Link AZIZ ID button) or the old centre membership.
