# AZIZ four-plan roadmap: Phase 09 acceptance report

Generated 2026-12-11T04:26:29.046Z

Verified 22, partial 3, failing 0 of 25.

Automatic tests only. Browser, real-device, staging, real-payment and owner-approval checks are separate and not counted here.

| ID | Capability | Status | Evidence | Gap or note |
|---|---|---|---|---|
| 01 | Create subscription plans | VERIFIED | fourplan-phase04.test.mjs, fourplan-autoprice.test.mjs, plancfg.test.mjs, fourplan-phase09c.test.mjs |  |
| 02 | Edit names and descriptions | VERIFIED | fourplan-phase04.test.mjs, fourplan-autoprice.test.mjs, plancfg.test.mjs |  |
| 03 | One-time setup fees | VERIFIED | fourplan-phase04.test.mjs, fourplan-autoprice.test.mjs, plancfg.test.mjs |  |
| 04 | Monthly prices | VERIFIED | fourplan-phase04.test.mjs, fourplan-autoprice.test.mjs, plancfg.test.mjs |  |
| 05 | Quarterly prices | VERIFIED | fourplan-phase04.test.mjs, fourplan-autoprice.test.mjs, plancfg.test.mjs |  |
| 06 | Half-yearly prices | VERIFIED | fourplan-phase04.test.mjs, fourplan-autoprice.test.mjs, plancfg.test.mjs |  |
| 07 | Annual prices | VERIFIED | fourplan-phase04.test.mjs, fourplan-autoprice.test.mjs, plancfg.test.mjs |  |
| 08 | Manage all 158 IDs | VERIFIED | fourplan-phase03.test.mjs, fourplan-phase05c.test.mjs |  |
| 09 | Enable/disable eligible features | PARTIAL | fourplan-phase03.test.mjs, fourplan-phase08.test.mjs, fourplan-phase09c.test.mjs | Waiting for you: approve the dependency list and tick each feature that is ready on the Trial, custom plans, approvals screen. |
| 10 | Cumulative inheritance | VERIFIED | fourplan-phase03.test.mjs, fourplan-phase05b.test.mjs |  |
| 11 | Student capacity | VERIFIED | fourplan-phase04.test.mjs, fourplan-autoprice.test.mjs, plancfg.test.mjs, quota.test.mjs |  |
| 12 | Staff capacity | VERIFIED | fourplan-phase04.test.mjs, fourplan-autoprice.test.mjs, plancfg.test.mjs, quota.test.mjs |  |
| 13 | Storage quotas | PARTIAL | fourplan-phase04.test.mjs, fourplan-autoprice.test.mjs, plancfg.test.mjs, fourplan-phase08.test.mjs | Waiting for your decision: storage limits are enforced by Storage rules and a nightly check, but uploads go straight from the browser, so there is no atomic server reservation. |
| 14 | Paid add-ons | VERIFIED | fourplan-phase06-real.test.mjs, fourplan-phase07.test.mjs, fourplan-phase09c.test.mjs |  |
| 15 | Discounts and coupons | VERIFIED | billing.test.mjs, fourplan-phase07.test.mjs |  |
| 16 | Free trial duration | VERIFIED | billing.test.mjs, fourplan-phase06-real.test.mjs, fourplan-phase09c.test.mjs |  |
| 17 | School-specific pricing | VERIFIED | fourplan-phase06.test.mjs, fourplan-phase06-real.test.mjs, fourplan-phase06-gaps.test.mjs, fourplan-pricetools.test.mjs |  |
| 18 | Upgrades | VERIFIED | fourplan-phase06.test.mjs, fourplan-phase06-real.test.mjs, fourplan-phase06-gaps.test.mjs |  |
| 19 | Downgrades | VERIFIED | fourplan-phase06.test.mjs, fourplan-phase06-real.test.mjs, fourplan-phase06-gaps.test.mjs |  |
| 20 | Proration | VERIFIED | fourplan-phase07.test.mjs, fourplan-gst.test.mjs |  |
| 21 | Price history | VERIFIED | plancfg.test.mjs, fourplan-gate05.local.test.mjs, fourplan-pricetools.test.mjs |  |
| 22 | Protect existing agreements | VERIFIED | fourplan-phase06.test.mjs, fourplan-phase06-real.test.mjs, fourplan-phase06-gaps.test.mjs, fourplan-gate05.local.test.mjs |  |
| 23 | Preview public changes | VERIFIED | fourplan-phase05.test.mjs, fourplan-gate05.local.test.mjs |  |
| 24 | Publish to public website | VERIFIED | fourplan-phase05.test.mjs, fourplan-phase05b.test.mjs, fourplan-phase05c.test.mjs, fourplan-gate05.local.test.mjs |  |
| 25 | Plan subscribers and recurring revenue | PARTIAL | fourplan-phase07.test.mjs, fourplan-gst.test.mjs, fourplan-refund-cancel.test.mjs | Refunds through the card service and the card autopay cancellation have not been tried in Razorpay test mode. GST is off until you enter your details. |
