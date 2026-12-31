# Website & Database Volume 01 — Mark 06 (Phases 11–12, W043–W051)

Batch 135, 31 Dec 2026. Status: built; acceptance passed on the emulator with synthetic questions; instructions screen checked in a browser.
**Live:** keep `platformConfig/examHub.newStartsOpen` OFF until the question screen (Mark 07) and saving (Mark 08) are live and real papers are published.

| Item | Built | Test |
|---|---|---|
| W043–W048 Template | `BLUEPRINTS['wb-anm-gnm']` version `wb-anm-gnm-2027-v1`: Life Science Q1–40 (Q31–40 Category II, 50 marks), Physical Science Q41–60 (Q56–60 Cat II, 25), Basic English Q61–75 (15, English only), Mathematics Q76–85 (10), General Knowledge Q86–95 (10), Logical Reasoning Q96–100 (5, English only). 85 single + 15 multiple = 100, 115 marks, 90 minutes. A full mock that does not match question by question is refused. A pattern change = a new version id. | unit + emulator |
| Language | Owner decision 31 Dec 2026: English only (the template allows English and Bengali where available). | unit |
| W049 Instructions | Counts, marks, time, paper pattern, marking (+1 / −0.25 / 0; Category II partial credit), language, result release, live close time, online behaviour; "I have read the instructions" tick; Start Examination. | static + browser |
| W050 Readiness | Server: signed in, new tests open, no other running test, paper/pool ready (missing content explained), live/daily eligibility. Browser: online, IndexedDB available, more than 5 MB free. No question ids in preflight. | emulator + static |
| W051 Start once | Only `startAttempt` with `confirmed: true` and a per-screen `startKey` creates an attempt; the same key returns the same attempt (transaction + `examStarts/{uid}_{key}`). Reply: attempt ID, server time, deadline; live = earlier of start + duration and the event close. Paper, marking and language copied into `attempt.frozen`. `attemptStatus` gives the clock after a refresh. | emulator + browser (double click → 1 start) |
| Acceptance | Unconfirmed start, expired event, missing paper → no attempt. Double click → one attempt. 17 minutes after starting a standard mock → 73 minutes left. | emulator |
