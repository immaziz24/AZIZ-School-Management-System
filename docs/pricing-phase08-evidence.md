# Pricing roadmap, Phase 08: subscription lifecycle and invoicing

Branch feat/aziz-one-mark1. Not published.

| ID | Requirement | Status | How |
|---|---|---|---|
| PRC071 | Collect setup and subscription before launch | Done | Go-live needs the setup fee recorded and no unpaid invoice |
| PRC072 | Itemized invoices and payment records | Done (existing) | Invoices, payment entries, invoice PDF |
| PRC073 | Server-side payment check, no duplicates | Partial | Signed Razorpay webhook with fixed entry id (existing); gateway not set up live |
| PRC074 | Reminders 30, 7, 1 day before | Done | renewalMilestones, in the school's inbox; no email or SMS |
| PRC075 | Grace period and expiry access | Partial | Per school, 0 to 60 days, then read-only; owner has not chosen a standard |
| PRC076 | Upgrade credit and proration | Built, awaiting approval | Difference for the days left, if the box is ticked |
| PRC077 | Downgrade and capacity conflict | Built, awaiting approval | Over the new limits needs a confirm; no automatic refund |
| PRC078 | Refunds and cancellation | Partial | Recorded by hand (existing); policy text not written |
| PRC079 | Export and retention, no auto delete | Done (existing) | Export requests, retention is a dry run |
| PRC080 | Lifecycle tests | Done | tests/lifecycle.test.mjs, tests/billing2.test.mjs |
