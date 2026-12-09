# Pricing roadmap, Phase 08: subscription lifecycle and invoicing

Branch feat/aziz-one-mark1. Not published.

| ID | Requirement | Status | How |
|---|---|---|---|
| PRC071 | Collect setup and subscription before launch | Done | Go-live needs the setup fee recorded and no unpaid invoice |
| PRC072 | Itemized invoices and payment records | Done (existing) | Invoices, payment entries, invoice PDF |
| PRC073 | Server-side payment check, no duplicates | Partial | Signed Razorpay webhook with fixed entry id (existing); gateway not set up live |
| PRC074 | Reminders 30, 7, 1 day before | Done | renewalMilestones, in the school's inbox; no email or SMS |
| PRC075 | Grace period and expiry access | Done | 7 days unless the school has its own number (0 to 60), then read-only; approved 9 Dec |
| PRC076 | Upgrade credit and proration | Done, approved 9 Dec | Difference for the days left, if the box is ticked |
| PRC077 | Downgrade and capacity conflict | Done, approved 9 Dec | Over the new limits needs a confirm; no refund |
| PRC078 | Refunds and cancellation | Done, approved 9 Dec | Policy on the pricing page; refunds recorded by hand |
| PRC079 | Export and retention, no auto delete | Done (existing) | Export requests, retention is a dry run |
| PRC080 | Lifecycle tests | Done | tests/lifecycle.test.mjs, tests/billing2.test.mjs |
