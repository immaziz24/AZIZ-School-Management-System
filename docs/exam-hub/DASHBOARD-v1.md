# Exam Hub student dashboard — Batch 120 (Dashboard Guide v1.0, 31 Dec 2026)

## Routes
- `/exam-hub` — the dashboard (signed-in aspirants). Not indexed (`noindex`, robots `Disallow: /exam-hub`).
- 21 destinations as stable hash routes with working Back:
  `#/dashboard`, `#/exams/overview|materials|syllabus`, `#/mocks/full|previous|live|custom`, `#/subjects/subject|chapter` (`?s=<subject>`), `#/daily`,
  `#/results`, `#/performance`, `#/leaderboard`, `#/bookmarks`, `#/revision/wrong|centre`, `#/profile/settings|payments|notifications`, `#/help`.

## Changed files
`functions/exam-stats.js` (new: Mark 04 number rules), `functions/exam-hub.js` (dashboard, profileSave, setExam, notifications, notificationsRead, syllabusSet, config),
`functions/index.js` (examHub actions), `public/exam-app.html` + `public/exam-app.mjs` (new), `public/exam-register.mjs` (done page → /exam-hub),
`public/site/register.html`, `exams.html`, `exam-wb-anm-gnm.html` (sign-in links), `.htaccess`, `public/robots.txt`, `scripts/lc15-smoke.mjs`, tests.

## Reused services
Firebase Auth (same login system), the `examHub` callable from Batch 119, `firebase-client.mjs`. Server-only collections: `examProfiles`, `examAttempts`, `examNotifications`.
No Firestore rules (default deny; the browser never reads them directly). No composite index: every query is a single `uid ==` filter, sorted on the server.

## Switches (owner, `platformConfig/examHub`)
- `dashboardOpen: false` → learners see "Exam Hub is paused". Default open.
- `newStartsOpen: true` → allows new starts once papers are published. Default **off**: no new test can start; an attempt already open still shows Resume, so it stays recoverable.
- `dailyCount` → Daily Challenge size (default 5).

## Mocks and missing services (not built yet — shown clearly as unavailable)
- No test engine yet (start, timer, answer saving, submit, scoring, receipt). Guide checks 04–06 are **blocked** until it exists and the owner supplies approved questions.
- No ranks (no AZIZ ranked events). Rank shows "—".
- Bookmarks, Wrong Answer Notebook, Study Materials, Custom Test Builder, Live Examinations: empty states only.
- Option A workspace rules (tuition-first can activate Exam Hub; switch workspace): not built. Today every business login is refused an Exam Hub profile (stricter than Option A).
- No staging project exists (LC-051), so the switches above are the release control.
