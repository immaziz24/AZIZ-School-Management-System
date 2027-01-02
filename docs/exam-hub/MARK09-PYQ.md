# Exam Hub — Mark 09 (Phases 17–18): Previous year papers

Batch 146 · 2 Jan 2027 — first version (printed scans)
Batch 147 · 2 Jan 2027 evening — owner decisions applied (below)

## Owner decisions, 2 Jan 2027 evening (Batch 147)

| Rank | Decision | What was done |
|------|----------|---------------|
| 1 | Real questions, not page screenshots | All 630 questions typed word for word from the printed papers, English + Bengali (English-only sections stay English). Checked against OCR of every page. `delivery: text` |
| 2 | No QR codes | Text questions carry none. The 14 questions with a diagram show only the cropped diagram, with the page footer and its QR code cut off (each picture checked by eye). |
| 3 | 2021 has no official key: AZIZ makes one | New key status `aziz`: scored like a final key, always labelled "AZIZ answer key (WBJEEB published no final key)". All 130 questions checked, with English + Bengali explanations including why the other options are wrong. 2021 S1 Q25 keyed A (homologous) with a note that the printed question is imperfect. |
| 4 | 2022 S1 Q76 award | The 2022 notice only says W = withdrawn. WBJEEB's other final keys say W means marks to all appeared candidates, and the question has no correct option (answer 48/13 days). Set to `credit_all`. |
| 5 | Both languages | Language switch English / English + বাংলা on the question screen and answer sheet. |

The text package (`AZIZ_PYQ_TEXT`) is delivered to the owner outside the repo; it is never committed.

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
| 1 | Detailed Bengali explanations (why each wrong option is wrong) for 2022–2025 (440 questions; 2021 done in Batch 147) | Must be written from each scan and checked by a subject reviewer; editor is ready. Will be done in later batches of ~20–50 per paper. |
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

## Batch 149 · 2 Jan 2027 night — downloads for learners, owner list fixes

| Rank | Change |
|------|--------|
| 1 | Learners can download every published previous year paper at any time, before or after a test: **Question paper (PDF)** (questions only, no answers) and **Answer key & explanations (PDF)** (answer grid, each question with the answer marked, key source line, English + Bengali explanation). Language: English or English + Bengali. Diagrams included. Saved with the browser's Save as PDF. |
| 2 | Server actions `pyqDownload` (part `paper` or `key`) and `pyqPictures`: signed-in Exam Hub learners only; published papers only (drafts only for the owner's preview logins). Keys are built per request on the server, never put in the page code. |
| 3 | Owner page: 2021 key shows "AZIZ answer key (with explanations)"; the pictures column counts only questions with a diagram (publish is no longer blocked by 0/100); "Bengali note missing" ignores English-only sections. |
| 4 | The importer accepts the package folder or the folder above it. |

Tests: `tests/exam-pyq10.emulator.test.mjs` (5 tests, synthetic data only).

## Batch 150 · 2 Jan 2027 night — Practice mode like the real exam

| Rank | Change |
|------|--------|
| 1 | Practice mode uses the paper's own time (90 minutes), not 24 hours. |
| 2 | No "Check answer" in any test. Answers and explanations show on the answer sheet after submission (and in the Answer key download). The server refuses `checkAnswer`. |
| 3 | Already in place and now tested for previous year papers: one test at a time (a running or paused test blocks a new start); Pause and Exit stop the clock (Exit uses one of the 7 pauses). |
