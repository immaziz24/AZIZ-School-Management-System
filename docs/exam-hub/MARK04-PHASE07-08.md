# Website & Database Volume 01 — Mark 04 (Phases 07–08, W025–W032)

Batch 130, 31 Dec 2026. Status: built and tested on the emulator and in a browser check; **live check pending** (owner).

| Item | What was built | Test |
|---|---|---|
| W025–W029 Sidebar | All 21 destinations listed by their own names, in order, in five groups (Start, Practice, Progress, Revision, Account). Each opens its own route; the header shows its name. | exam-dash04 (static) |
| W030 Mobile | ≤760px: bottom bar Home, Tests, Results, Revision, More. More opens the full 21-item menu (with the exam choice). The selected exam is kept on the server, so it stays when moving between screens. | static + browser |
| W031 Statistics | Tests attempted = every submitted attempt for the exam. Average and highest marks compare full mocks with the same maximum only (no retries, no old pattern). Accuracy = fully correct ÷ attempted; partly correct shown apart. Practice questions = answered items, retries included. Bookmarks and questions to revise are counted from the learner's own saved items. | unit + emulator |
| W032 Personalisation | "Next for you": recommended topic (lowest accuracy with ≥10 answers, else next unticked syllabus subject, else a dash), next live window from published live papers, alert setting with a link. Streak = distinct consecutive study days in Asia/Kolkata. Dash for missing rank or averages. | unit + emulator |
| Acceptance | New learner: zeros for counts, dashes for scores, rank and streak — nothing invented. Returning learner: own numbers; Resume opens the module of the running attempt (daily → Daily Practice). Switching to another exam changes the exam cards; switching back shows the same history; nothing is deleted. | emulator |

Not built here (later Marks): the test engine itself, ranks, saving bookmarks and revision items during a test. Their cards show 0 or a dash until then.
