# Pricing roadmap, Phase 03: pricing and billing engine

Date: 8 Dec 2026. On branch `feat/aziz-one-mark1`. Not published; no live data changed.
Tests: `tests/pricing.test.mjs`, `tests/billing2.test.mjs`, `tests/billing3.rules.test.mjs`.

| ID | Status | Evidence |
|---|---|---|
| PRC021 | Verified | Quarterly Rs 2899, 5799, 7249, 11599 (test) |
| PRC022 | Verified | Half-yearly Rs 5399, 10799, 13499, 21599; 6-month cycle in billing, rules and card renewal |
| PRC023 | Verified | Yearly Rs 9999, 19999, 24999, 39999 |
| PRC024 | Verified | Four prices per plan, each editable in the draft |
| PRC025 | Verified | Savings against monthly x months match the proposal |
| PRC026 | Verified | First year with setup once: Rs 13998, 28998, 44998, 89998 |
| PRC027 | Verified | Renewal is the cycle price, without setup |
| PRC028 | Blocked | GST treatment waits for the owner. Quotes say taxes are not included |
| PRC029 | Verified | Server works out quotes in INR; the charged amount is whole rupees |
| PRC030 | Verified | `schools/{id}/billing/quote-*` keeps each purchase; `billing/price` is the current agreed amount |

Verified means passed in automated tests, not yet used on the live site.

Gate: 16 prices and 4 setup fees match the proposal and totals reconcile. Passes. The prices still need the owner's approval before publishing.

Also fixed: a longer-cycle school was invoiced as months x monthly price, and registration wrote billing fields that the browser billing form could not save again.

Needs at publish time: Firestore rules deploy (cycle 6) and Functions deploy.
