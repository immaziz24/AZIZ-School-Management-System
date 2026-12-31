# Website & Database Volume 01 — Mark 05 (Phases 09–10, W033–W042)

Batch 133, 31 Dec 2026. Status: selection engine and setup forms built; acceptance passed on the emulator with synthetic questions.
**Live:** no question or paper is published yet, so every form shows 0 available. Start stays switched off until the test screen
(Marks 06–07) exists and the owner turns on `platformConfig/examHub.newStartsOpen`.

One engine (`functions/exam-modes.js`) serves all ten modes. Each attempt records `mode` and `policy` (how the questions were chosen,
the filters, requested and served counts, pool size). Only `live` attempts are ranked; practice scores stay out of rankings.
The question list stays on the server (`examAttempts.itemIds`); the learner gets counts, marks and time only.

| Item | Rule built | Test |
|---|---|---|
| W033 Full mock | Latest published paper of the current template (100 questions, 90 minutes, 115 marks), same published order for every attempt; an incomplete paper is refused. | unit + emulator |
| W034 Subject | One subject and a count; the form shows the pool and the real maximum before starting. | unit + emulator + browser |
| W035 Chapter | A chapter within a subject; the policy carries the syllabus node `subject/chapter`. | unit + emulator |
| W036 Topic | A subtopic and difficulty; unpublished items out; no repeat within the run. | unit + emulator |
| W037 Previous year | Year, shift and version; historical order and marking kept; only papers with `clearedForUse` and items cleared for `previousYear`. | unit + emulator |
| W038 Daily | Same set for everyone on an India day (resets at midnight IST); one attempt per day (`daily_{uid}_{date}`), so it counts once to the streak. | unit + emulator |
| W039 Live | Join opens, final joining time, last submission and results release shown; one ranked attempt per person per event (`live_{event}_{uid}`). | unit + emulator |
| W040 Custom | Subjects, chapters, difficulty, count and duration (5–180 min); shortfall offered. | unit + emulator + browser |
| W041 Weakness | Topics ranked by wrong (+½ partial) per answer, at least 5 answers each; fewer than 30 answers → a diagnostic across six subjects; reasons shown. | unit + emulator |
| W042 Revision | Wrong, partly right and bookmarked items with filters; "mastered" takes an item out without touching past scores. | unit + emulator |
| Acceptance | 20 distinct from a pool of 12 → "Only 12 questions match. Use 12 or change the filters." with a Use 12 button; no filler, no repeats, nothing invented; a staging attempt started in every mode. | unit + emulator + browser |

Bank records are server-only (no Firestore rules): `examItems`, `paperVersions`, `examRevisionItems`, `examBookmarks`. The formal
publication records and the owner's question-entry screen come with Marks 10 and 12. Questions themselves must be supplied by the owner.
