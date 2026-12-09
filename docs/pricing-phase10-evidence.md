# Pricing roadmap, Phase 10: security, testing and deployment

Branch feat/aziz-one-mark1. Nothing is published. Owner approval is needed before rules, deploy, data changes or the merge to main.

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| PRC091 | Commercial settings only for Super Admin | Done | tests/pricingsecurity.test.mjs: 16 functions refuse a school owner before touching the database |
| PRC092 | New collections are Functions-only | Done | Same test: no rule exists for setupProjects, serviceAddons, addonPrices, commercialTerms |
| PRC093 | Rules size, no duplicated entitlement logic | Done | Estimated compiled size 248,400 of the 252,000 budget; plan checks reuse the existing billing record |
| PRC094 | Happy path, denial, failure, concurrency | Partial | Unit and emulator tests on the owner's PC. There is no staging database, so nothing ran against a copy of live |
| PRC095 | Four plans, all cycles, tampering, duplicate payments | Done | tests/pricing.test.mjs (16 prices), pricingsecurity.test.mjs (price sent by a browser is ignored; the same payment sent twice counts once) |
| PRC096 | Website and Android use the same entitlement record | Partial | Website publishes it. The Android project has documents only and no code reading it yet |
| PRC097 | Regression, responsive, accessibility | Partial | Full test run before each commit. Pricing page checked at 1280 px and 375 px. The Super Admin screens were not checked on a phone |
| PRC098 | Evidence, files, commits, rollback | Done | This file, docs/pricing-release-plan.md |
| PRC099 | Owner approval before release | Waiting | See the release plan |
| PRC100 | Verify live pricing, monitor, update tracker | Not started | Follows the release |

Bug found and fixed in this phase: a card payment sent twice by Razorpay could pay a second unpaid invoice. A payment now counts once (functions/index.js, applyAutopayEvent).

Not done, on purpose: student and staff adding was not moved to the server. Limits stay checked after the fact. Do it as its own batch after release.
