# Legal & Compliance — Mark 01 · Phase 01 · LC-001 Inventory

Recorded 24 December 2026 from the repository (`immaziz24/AZIZ-School-Management-System`, main at `0a3a2f1`, plus the
Financial Centre batches and the policy-page draft delivered on 24 December). Nothing live was changed to make this list.

## 1. Hosting and deployment pipeline

| Part | Where | How it ships |
|---|---|---|
| Public website, app and admin HTML/JS | `public/`, routed by `.htaccess` | `git push` to `main` → Hostinger pulls and serves it (1–2 minutes). |
| Cloud Functions (v2, Node 22, `asia-south1`) | `functions/index.js` (596 exports) + modules | `firebase deploy --only functions:<names>` from the owner's PC. |
| Firestore rules | `firestore.rules` | `firebase deploy --only firestore:rules`. Size is at the limit (estimate 256,269 vs budget 252,000): **no new browser rule should be added**; new legal data is server-only. |
| Storage rules | `storage.rules` | `firebase deploy --only storage`. |
| Secrets | Google Secret Manager: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `FEE_GATEWAY_KEY`, `RESEND_API_KEY`, `ANTHROPIC_API_KEY` | Set with `firebase functions:secrets:set NAME --data-file file`. Never in code or chat. |
| Firebase project | `aziz-school-management-system` (Auth, Firestore, Storage, Functions) | — |

## 2. Public routes (`.htaccess`)

| Route | File |
|---|---|
| `/` | `public/site/index.html` |
| `/features` `/pricing` `/about` `/contact` `/security` `/privacy` `/terms` `/register` | `public/site/<name>.html` |
| `/refund-policy` (+ `/refund`, `/refunds`, `/cancellation-policy`, `/refund-and-cancellation`, `/refund-cancellation-policy`) | `public/site/refund-policy.html` |
| `/delivery-policy` (+ `/shipping-policy`, `/shipping`, `/delivery`, `/service-delivery-policy`) | `public/site/delivery-policy.html` |
| `/terms-and-conditions` `/terms-of-service` · `/privacy-policy` · `/contact-us` · `/about-us` | aliases of terms, privacy, contact, about |
| `/app` · `/admin` · `/tuition` `/coaching` · `/teacher` · `/verify` · `/pay` · `/track` · `/school` | the signed-in apps and tools |
| `/robots.txt` `/sitemap.xml` | `public/` (sitemap: 11 public URLs on azizschoolmanagementsystem.com) |

## 3. Payment endpoints

**AZIZ's own revenue (Part 1, AZIZ's Razorpay; Test Mode today):** `planPayInfo`, `planPayBegin`, `planPayConfirm`, `planPaySweep`,
`razorpayWebhook` (HTTP, signature-checked), `autoRenewStart`, `autoRenewCancel`, `adminRefundReconcile`, `adminRefundProcess`,
plus `quoteSubscription`, `adminPlanChangeQuote`, `adminQuoteSave/List`, `planInvoicePdf`, `adminInvoicePdf`, `invoiceGstStamp`.
Checkout signature: HMAC-SHA256 of `order_id|payment_id` (`functions/plan-pay.js`), then Razorpay is asked whether the payment is captured
for that order and amount before anything is recorded. Amounts are whole rupees today (`amountInr`) — Phase 08 (LC-025) moves the quote to integer paise.

**Institution fees (Part 2, each school's own Razorpay; AZIZ never holds the money):** `schoolFeeGatewayGet/Save/Remove/Report`,
`institutionFeeGateway*`, `schoolFeePayInfo/Begin/Confirm`, `feeLinkInfo/Begin/Confirm`, `institutionFeeLinkCreate`, `feeOrderSweep`,
`schoolFinance` (Financial Centre), `finGatewaySync`, `schoolFinMine`, `schoolReceiptVerify`. Keys are encrypted with `FEE_GATEWAY_KEY`.

**Refunds and cancellations:** `adminRefundSettingsGet/Save`, `adminRefundCreate/Approve/Reject/Cancel/Complete/Process/List`
(`functions/refunds.js`), `adminCancelSettings*`, `adminSchoolCancel*`, `cancellationsApplyDue` (`functions/cancellations.js`),
coaching refunds (`coachingRefund*`), school refunds inside the Financial Centre.

## 4. Existing legal acceptance and privacy tools

| What | Where |
|---|---|
| Terms/privacy version constant | `LEGAL_VERSIONS = { terms: '2026-11-1', privacy: '2026-11-1' }` in `functions/index.js` |
| School owner acceptance | `getConsentStatus`, `acceptSchoolConsent` → `schools/{id}/registration/consent` (+ `platformAudit`) |
| Tuition / coaching acceptance | `consent: { terms, privacy, acceptedAt }` on the institution record at registration |
| Consent explorer | `adminConsentList` (Super Admin › Privacy › Consent records) |
| Teacher portfolio consent | `teacherPortfolioConsent` |
| Public legal links | `platformConfig/legal` (terms/privacy URLs and versions, public) and `platformConfig/branding` (support email, public) |
| Commercial terms notes | `platformConfig/commercialTerms` (`functions/terms.js`) |
| Privacy requests | `adminPrivacyInventory`, `adminPrivacyRequestCreate/List/Update` → `platformPrivacyRequests` |
| Retention and legal holds | `platformConfig/retention`, `adminRetentionPolicySet`, `adminRetentionReport`, `adminLegalHoldPlace/Release/List` |
| Backups | `nightlyBackup` (02:30 IST), `backupWatch`, `listBackups`, `restoreBackup`, `adminBackupHealth` |
| Support tickets | `supportTickets` (school owners create; rules allow owner create, admin/support staff update), `classifyTicket`, `ticketDeadline`, `adminSupportSla`, `supportSlaWatch`, `emailOnFlowTicket` |
| Contact page form | `public/site/site.js` opens the visitor's email app (`mailto:`). **No server-side enquiry intake exists yet** → Phase 02 (LC-005). |
| GST | `platformConfig/gst` + draft (`functions/gst-api.js`), `adminGst*` |

## 5. AZIZ One launch status

No central release flag was found in the code. Phase 01 adds `appName` / `appStatus` (`coming-soon`, `beta`, `available`) / `appUrl`
to the business identity, so every page can read one source (Phase 03, LC-008). It starts as **coming soon**.

## 6. Findings that later phases must handle

1. The contact form sends nothing to the server (LC-004/005).
2. Plan amounts are whole rupees, not paise (LC-025/026).
3. Firestore rules are at the size limit: every new legal record is server-only and read through Functions (done this way in Phase 01).
4. `platformConfig/branding.supportEmail` and `platformConfig/legal` are older public settings; Phase 10 makes them follow the business identity instead of being typed twice.
5. The admin settings screen still asks the Super Admin for a reason on save; per the owner's standing instruction this goes in Phase 10.
