# Exam Hub — Mark 09 (Phases 17–18): Previous year papers

Batch 146 · 2 Jan 2027

## What is built

| # | Item | Where |
|---|------|-------|
| 1 | Seven original papers (2021 S1, 2021 S2, 2022 S1, 2022 S2, 2023, 2024, 2025) run on the same exam engine | `/exam-hub#/mocks/previous` |
| 2 | Questions are shown as the printed scan (English + Bengali as printed), so the original wording, options and diagrams are kept exactly | `examScans` (server only), `attemptScans` |
| 3 | Exam mode (timed, scored, reattempts numbered), Practice mode (check each answer, then it locks; not counted as a first attempt), Solutions (answer sheet after an attempt) | `exam-modes.js`, `exam-hub.js` |
| 4 | Year filter, attempt history per paper, first/best score, performance table, bookmarks, wrong-answer notebook (revision) | `exam-app.mjs` |
| 5 | Owner page: folder import as hidden drafts, dry run, review queue, key edit with reason and history, Bengali/English explanation editor, reports, publish (5 checks), withdraw, undo | `/admin-exam-pyq` |
| 6 | Scoring: official keys score normally; withdrawn "credit all" questions give full marks; held / pending / unresolved questions are **not scored** (never zero); 2021 editorial keys give a separate **provisional score** clearly marked "not an official score" | `exam-score.js` |
| 7 | The 20 mock sets are untouched and kept apart from previous-year papers | `exam-import.js` |

## Safety rules kept

- Answer keys and explanations stay in `examKeys` on the server. During an exam the client receives only scans and option letters. Practice mode reveals one question's key only after the learner checks it, and then locks it.
- Scans are served only to the learner's own attempt (max 6 per call), or to the owner.
- Nothing is published automatically. Publish needs all five owner checks: source permission, QR codes checked, keys checked, subject review, Bengali review.
- Review.html, review/data.js and the zip never go into the project folder or GitHub (`.gitignore`). The importer ignores them.
- Tests use synthetic papers only.

## How the owner imports

1. Unzip `AZIZ_PYQ_2021_2025.zip` to a folder **outside** `E:\AZIZ School Management System` (for example `D:\AZIZ_PYQ`).
2. Open `https://<site>/admin-exam-pyq` signed in as owner.
3. Choose folder → pick the unzipped folder → Dry run → check the table → Import all as hidden drafts.
4. Papers stay drafts and invisible to learners until you publish each one.

## Pending (not done in this batch)

| Rank | Item | Why |
|------|------|-----|
| 1 | Detailed Bengali explanations (why each wrong option is wrong) for the remaining ~570 questions | Must be written from each scan and checked by a subject reviewer; editor is ready. Will be done in later batches of ~20–50 per paper. |
| 2 | Text mode (typed questions instead of scans) | Needs transcription and checking of 630 questions |
| 3 | Time spent per question, rankings, "practise similar" | Rest of Mark 9 / Mark 10 |

## Blocked (needs owner decision)

| Rank | Item |
|------|------|
| 1 | Permission to publish the scanned question papers |
| 2 | QR codes visible in the 2025 scans — check before release |
| 3 | 2021 official keys not found — scored only provisionally |
| 4 | 2022 Shift 1 Q76 award policy (pending_policy) |
| 5 | Academic and Bengali reviewer sign-off |

## Evidence

- Emulator tests: `exam-pyq09` 5/5 plus pause08, recovery08, screen07, modes05, start06, dash04 — 24/24 pass.
- Unit tests: no new failures (156 old failures unchanged).
- Package check: all 7 real papers (630 questions, 630 scans) pass `checkPyq`; broken variants are rejected.
- Browser check (Playwright, desktop and phone): paper cards and year filter; exam screen with scan, zoom, failed-image Retry; Practice check locks; answer sheet with provisional and not-scored lines; owner page dry run reads 7 papers, 7 key files, 630 scans and ignores Review.html/data.js.
