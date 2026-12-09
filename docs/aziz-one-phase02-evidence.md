# Mark 01, Phase 02: AUID engine (ECO016 to ECO030). Evidence, 8 Dec 2026

Code: `functions/auid.js` (engine), `functions/auidapi.js` (the two server calls), `public/auid-card.mjs` ("My AZIZ ID" card),
a `user:` counter in `functions/gate.js`. `index.js` now exports `institutionAuidGet` and `institutionAuidCheck`, so the NEXT Functions deploy
publishes them. The card is published only when this code reaches `main`. Nothing is deployed or merged; no rules or live data changed.

| ECO | Status | How it is verified |
|---|---|---|
| 016 12-character format | Verified | auid.test: 600 generated IDs, no I, L, O, 0, 1; blueprint examples pass |
| 017 Keep existing prefixes | Verified | auid.test: TC-, BT-, ins- IDs still recognised. COA is used; CCH is rejected until you decide |
| 018 ID is not a credential | Verified | check returns type and status only |
| 019 Map to Firebase UID and tenant keys | Verified | auidapi.test: coaching centre ID held by the tenant; school ID held by the school; one personal teacher ID across school, tuition and coaching. Bulk issue to existing accounts is Phase 04 |
| 020 Server-only unique reservation | Verified | one transaction creates registry and holder; no browser rule |
| 021 No reuse of retired IDs | Verified | auid.test |
| 022 Generate on trusted backend | Verified | `crypto.randomInt` in `functions/`; the browser cannot choose the type |
| 023 Atomic reservation with retry | Verified | auid.test |
| 024 Idempotent requests | Verified | auid.test: parallel calls for one account give one ID |
| 025 Display and copy authorized AUID | Verified in tests | card in tuition/coaching and in the school owner and teacher panels; display and copy checked in a headless browser with a stand-in server. Check on the live site after publishing |
| 026 Registry reads for services only | Verified | no browser rule for auidRegistry, auidOwners, userRates |
| 027 Rate-limit exact-ID checks | Verified in tests | auidapi.test: 20 per hour per account, wrong guesses counted, nothing looked up if the counter fails |
| 028 Simultaneous generation | VERIFIED. Fake database and the real Firestore emulator (9 Dec 2026, owner's PC: 1 pass, 0 fail, 0 skipped) | `tests/auid.emulator.test.mjs` |
| 029 Collision and partial failure | VERIFIED. Fake database and the real emulator (same run, 9 Dec 2026) | same |
| 030 Existing IDs unchanged | Verified | no existing ID is read or rewritten |

Gate "Concurrent requests cannot duplicate IDs": passed. The emulator test is inside the emulator run on the owner's PC (8 Dec, 0 failures).

Count: Phase 02 has 15 of 15 verified. With Phase 01 (15 of 15), ECO completion is 30 of 300.

Not published: `institutionAuidGet`, `institutionAuidCheck` and `schoolAuidGet` need a Functions deploy, and the card needs a merge to `main`.
