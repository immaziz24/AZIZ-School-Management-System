# Website & Database Volume 01 — Mark 07 (Phases 13–14, W052–W057) + draft import

Batch 136, 31 Dec 2026. Built and tested on the emulator and in a browser with synthetic papers. Live check pending.

## Owner decisions (31 Dec 2026)
- **Language: the learner chooses** on the question screen — English, or English + বাংলা. Basic English and Logical Reasoning stay English only. Answers are kept when switching. (Replaces "English only" for questions; registration stays English.)
- **The 20 draft papers (AZIZ-WB27-M01…M20) are loaded as hidden drafts** through the owner page `/admin-exam-import`. Learners cannot see drafts. Keys, Bengali explanations, topics and difficulty go to server-only `examKeys`. Each paper still needs the subject teacher and Bengali reviewer before release (Mark 12). All 20 pass the structural checks (2000 questions, 2000 keys); that is not an academic check.
- **Draft preview**: logins the owner adds on that page see "Draft preview" under Full Mock Tests. A preview is never ranked and never counts in results, streak or rank.

## Built
| Item | What | Test |
|---|---|---|
| Import | Dry run → import as drafts → undo per batch. Checks IDs, duplicates, paper/key version pair, 100 questions in template order, subject and category per number, A–D options, keys (single = 1 answer), Bengali where required, figure type. Identical drafts are left as they are; a released paper is never overwritten. | unit + emulator |
| W052 Input | Radio buttons for Category I, independent checkboxes for Category II ("Choose one or more options" — never how many are correct). | static + browser |
| W053 Autosave | Every change is saved at once with a version number per question (an older save never wins); Clear Response saves an empty answer; Mark for Review is separate from the answer; Previous never loses anything; failed saves retry; leaving with unsaved answers warns. | emulator + browser |
| W054 Reading | Text size A− / A+, language switch, Alt+N/P/M/C keys, zoomable grid figures, Bengali font. | browser |
| W055 Palette | Five states with colour, icon and text: Answered ✓, Not answered ✗, Not visited ·, Marked for review ⚑, Answered and marked ✓⚑; each question in exactly one. | unit (42/8/40/6/4 → 46 answered, 54 blank) |
| W056 Navigation | Jump by number or subject; Save & Finish on the last question opens the summary; browser Back leaves the test without losing answers ("Return to test"). | browser |
| W057 Finish | Summary: attempted, blank, marked, not yet saved; Return to test / Confirm submission; edits locked after submission or when time runs out (the test is then submitted automatically). | emulator + browser |
| Scoring (W066–W069 core) | Server scorer in exact twelfths: Category I +1 / −0.25 / 0; Category II 2 × correct chosen ÷ all correct, any wrong 0. All correct 115, all wrong −21.25, all blank 0, three × 2/3 = 2.00. Release/review/learning/ranking come with Mark 09. | unit + emulator |

Server actions: `attemptPaper` (own started attempt only, pinned order, no keys), `saveResponses`, `submitAttempt`, owner callable `adminExamImport`. Collections: `examResponses/{attemptId}`, `examKeys`, `examImports` (server-only).

## Pause and resume (owner decision, 31 Dec 2026)

- A learner can pause a practice test (anything that is not ranked and not a live examination) at most 7 times per paper attempt.
- Pause saves the answers, stops the clock and keeps the time left on the server. While paused the questions are hidden and no answer can change.
- A paused test never runs out of time. Resume sets a new deadline of now + the time left. The dashboard shows "Test paused" with the time left and a Resume test button.
- A paused test can be submitted from the paused screen. A paused test also blocks starting another test until it is resumed or submitted.
- Every pause and resume is logged on the attempt (pauseLog, pauseCount, pausedTotalMs).
- Ranked and live examinations have no Pause button and the server refuses a pause.

## Learner screens and answer sheet (owner decision, 2 Jan 2027)

- Learners no longer see internal wording: no "(under review)" on set titles, no bank counts ("Published questions: 2000", "(800 available)"), no "approved pattern" or "published order" text. The review status stays on the paper and on the owner's Exam Hub papers page.
- Old attempt titles that carry "(under review)" are cleaned when shown (exam-stats cleanTitle).
- Answer sheet (route #/answers?id=…, server action answerSheet): after submission the learner sees every question with their answer, the correct answer, the marks for it and the explanation. Filters: All / Wrong / Partly correct / Not answered / Correct. Download (PDF) uses the browser's Save as PDF.
- It opens only for the learner's own submitted attempt; a ranked or live result opens only after its release time. Before submission the keys never leave the server.

## Full mock tabs and reattempts (owner decision, 2 Jan 2027)

- Full Mock Tests shows two tabs: New tests (sets not yet submitted) and Attempted. Each set is a card. A submitted set moves to Attempted.
- Attempted cards show the first score and date, any reattempts with the latest score, and the buttons Answer sheet (latest attempt) and Reattempt.
- A reattempt is stored with retryOf (the first attempt) and attemptNo (2, 3 …). Its score is kept separately. My Results shows it as "Reattempt 1, 2 …".
- Dashboard and performance numbers (tests attempted, full-mock average and best, accuracy, subject accuracy) use first attempts only (W072, W073). This replaces the earlier rule that a retry counted as answered items.
- A tip, not a block: within 7 days of the last attempt the card says a reattempt works best after 7 days.
