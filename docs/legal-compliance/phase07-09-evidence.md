# Mark 03 Phases 07 to 09 — refunds, disputes, pricing, Razorpay and digital delivery (Batch 114, 30 Dec 2026)

Live payments stay **off** (Test Mode). Nothing here takes, refunds or moves money by itself, and no Razorpay mandate is ever changed.
Super Admin › Money › **Payments and delivery checks** (`public/commerce-admin.mjs`, callable `adminCommerce`) shows every check below.

| ID | What was built | Where |
|---|---|---|
| LC-021 | AZIZ plan orders record `merchantScope: 'aziz'`, `mode` (test/live from the key), `workspaceId`, `amountPaise`; institution fee orders record `merchantScope: 'institution'`. "Merchant separation" check flags an institution using AZIZ's key (pooling), wrong-side orders, and a live AZIZ key while live payments are not approved. | `commerce.js` `merchantCheck`, `plan-pay.js`, `fee-gateway.js` |
| LC-022 | Before a card refund: Razorpay's own captured-minus-refunded figure caps it; a refund Razorpay already made for the same request is reused (no double refund on retry). Razorpay "pending" is kept as **pending** (money not sent yet); `refund.processed` / `refund.failed` webhooks or "Check pending refunds now" finish it once. | `refunds.js` `process`, `providerUpdate`, `sync` |
| LC-023 | Disputes and chargebacks from `payment.dispute.*` webhooks: amount, phase, reason, respond-by deadline, school, side. Later events never undo an outcome. Notes are platform-admin only after a recent sign-in, audited, and refuse OTP, CVV, UPI PIN, card or account numbers. | `platformDisputes`, `commerceWebhook` |
| LC-024 | Refund and Cancellation Policy draft (9 sections): Section A (what schools pay AZIZ) and Section B (fees parents pay an institution: the institution's money and decision). Only approved figures. | `policy-drafts.js` `REFUND` → Policies & versions |
| LC-025 | New quotes and orders carry amounts in integer paise and the plan's version. Stored rupee fields are unchanged (no migration of existing records). | `platformQuotes` |
| LC-026 | Server quote per payment: lines, tax 0, discount 0, total in paise, plan version, 30-minute expiry, SHA-256 fingerprint; written once. A changed quote, a different amount or another order's quote is refused; an expired quote is not reused for checkout (a payment already taken is still recorded). | `buildQuote`, `quoteCheck`, `plan-pay.js` |
| LC-027 | Kept and tested: server-side order, checkout signature check, Razorpay asked that the payment is captured for that order, amount and INR before anything is recorded. | `plan-pay.js` |
| LC-028 | Audit: automatic renewal exists (Razorpay subscriptions, owner switches it on). "Automatic renewals" lists every mandate and flags one whose amount differs from the plan price: the owner must authorise again; AZIZ never changes a mandate. | `recurringRow` |
| LC-029 | Webhook: signature on the raw body first (unchanged), then each event is logged once under Razorpay's event id, redacted (no email, phone, card, UPI, bank or notes), with processing status and retry count; an event already done is answered without running again. | `platformWebhookEvents` |
| LC-030 | Reconciliation by month: AZIZ paid orders vs Razorpay payments (fee, tax, refunded) vs Razorpay's settlement report (settled, settlement id, bank UTR). Gross, fees, refunds, settled and not-settled are shown separately; unmatched items listed for manual review. | `reconcile` |
| LC-031 | Plan activation tracked per start invoice: pending, active, failed (with error and tries) or done by hand; "Try again" runs only for a paid start invoice still waiting. | `platformActivations` |
| LC-032 | Onboarding milestones per school (workspace, website and domain, data import, training), separate from activation; a done step needs its date. Delivery policy draft (7 sections) with only the approved times. | `schools/{id}/onboarding/milestones`, `policy-drafts.js` `DELIVERY` |
| LC-033 | Each invoice gets an "issued" and, once paid, a "receipt" snapshot (create-once, fingerprint). Rules: an issued invoice's amount, month and type cannot be changed from the browser; a paid or part-paid invoice cannot be deleted; mistakes use credit/debit notes. Emails carry links and codes, never passwords (test). | `invoiceSnapshot`, `firestore.rules` |

## Tests
- `tests/lc0709-commerce.test.mjs` (9 tests) and `tests/lc0709-commerce.emulator.test.mjs` (4 tests, real rules): pass.
- Full runs: no new failures (non-emulator 156 old; emulator: only `school-finance-b2-emulator`, which also fails on the code before this batch).
- Rules size kept under the Batch 92 limit by sharing the audit check in one rule function (`auditAfter()`).
- Browser check of all 9 tabs (synthetic data), accessibility check clean; an OTP in a dispute note is refused on screen.

## Not done / needs the owner
- Live payments stay off until the owner approves them (`platformConfig/payments.liveApproved`).
- Refund and Delivery policy drafts: lawyer review, then the owner publishes them in Policies & versions.
- Razorpay dashboard: add the events `refund.processed`, `refund.failed` and `payment.dispute.*` to AZIZ's webhook (the owner does this; Claude never sees the webhook secret).
- Existing records keep rupee amounts; paise is used for new quotes and orders only.

## Live checks, 30 Dec 2026 11:17–11:25 IST (Claude in the Super Admin panel, Test Mode)
1. Merchant separation: AZIZ key in test mode. **Finding:** ABCD School's fee gateway (`payGateways/S_abcd-school`) uses AZIZ's own Razorpay key, so its student fees would land in AZIZ's account. Owner to connect ABCD's own Razorpay account (Test Mode today, so no real money moved). Orders made before Batch 114 show "not recorded" for mode, as expected.
2. Disputes, Webhook events, Automatic renewals, Activations: load without errors; nothing recorded yet (no events since the deploy).
3. Reconciliation, December 2026: one AZIZ payment (pay_UFXGdhsfVQ9kwA, ABCD School, Rs 4,999; fee Rs 117.98 incl. Rs 18 tax; settlement setl_UHKrWeCjJrvqKv). **Bug found:** "settled" showed gross Rs 4,999 instead of the Rs 4,881.02 credited → fixed in Batch 115 (uses Razorpay's `credit`). One settled payment (pay_UFjrm8B0iTQ7j7) has no AZIZ order: most likely an ABCD fee payment that went to AZIZ's account because of the shared key (finding 1); to check in the Razorpay dashboard.
4. Refunds at Razorpay: "Checked 0 pending refund(s); 0 updated." Pass.
5. Onboarding (abcd-school): opens with approved times; no milestones saved (left for the owner).
6. Invoice records (abcd-school): 6 invoices, none changed; the older ones had no copies → Batch 115 adds "Make copies of the older invoices" (marked "copied later").
