# Mark 01, Phase 02: AUID engine (ECO016 to ECO030). Evidence, 8 Dec 2026

Code: `functions/auid.js` (engine), `functions/auidapi.js` (the two server calls), `public/auid-card.mjs` ("My AZIZ ID" card),
a `user:` counter in `functions/gate.js`. `index.js` now exports `institutionAuidGet` and `institutionAuidCheck`, so the NEXT Functions deploy
publishes them. The card is published only when this code reaches `main`. Nothing is deployed or merged; no rules or live data changed.

| ECO | Status | How it is verified |
|---|---|---|
| 016 12-character format | Verified | auid.test: 600 generated IDs, no I, L, O, 0, 1; blueprint examples pass |
| 017 Keep existing prefixes | Verified | auid.test: TC-, BT-, ins- IDs still recognised. COA is used; CCH is rejected until you decide |
| 018 ID is not a credential | Verified | check returns type and status only |
| 019 Map to Firebase UID and tenant keys | Partial | auidapi.test: coaching centre ID held by the tenant; teacher ID (tuition owner, coaching teacher) held by the account. School accounts wait for Phase 04 |
| 020 Server-only unique reservation | Verified | one transaction creates registry and holder; no browser rule |
| 021 No reuse of retired IDs | Verified | auid.test |
| 022 Generate on trusted backend | Verified | `crypto.randomInt` in `functions/`; the browser cannot choose the type |
| 023 Atomic reservation with retry | Verified | auid.test |
| 024 Idempotent requests | Verified | auid.test: parallel calls for one account give one ID |
| 025 Display and copy authorized AUID | Partial | callable tested with a fake database; card at the top of Settings (owners) and Dashboard (coaching teachers). Not yet seen in a browser |
| 026 Registry reads for services only | Verified | no browser rule for auidRegistry, auidOwners, userRates |
| 027 Rate-limit exact-ID checks | Verified in tests | auidapi.test: 20 per hour per account, wrong guesses counted, nothing looked up if the counter fails |
| 028 Simultaneous generation | Verified in tests (fake database) | `tests/auid.emulator.test.mjs` repeats it on the real emulator; result still owed |
| 029 Collision and partial failure | Verified in tests (fake database) | same |
| 030 Existing IDs unchanged | Verified | no existing ID is read or rewritten |

Gate "Concurrent requests cannot duplicate IDs": passes on the fake database. Close it after the emulator test passes on the owner's PC.

Count: Phase 02 has 13 verified and 2 partial. (An earlier note said 10 verified; that was a miscount.) With Phase 01's 8 verified
(001, 002, 005 to 010), ECO completion is 21 of 300.
