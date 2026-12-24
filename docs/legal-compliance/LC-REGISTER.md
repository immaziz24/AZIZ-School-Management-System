# Legal, Compliance & Razorpay — implementation register (V2.0)

Separate from the 158-feature school roadmap, the 150-capability Financial Intelligence Centre and the 160-capability AZIZ One launch register.
Status: **not started / partial / blocked / verified**. Completion = verified ÷ 52. A draft page or mockup is never counted as verified.

Owner approval gates (from the owner): no unresolved legal policy published, no commercial term changed and no live payment enabled without approval.

| Mark | Phase | ID | Task | Status | Evidence / next action |
|---|---|---|---|---|---|
| 01 | 01 | LC-001 | Inventory of routes, Firebase, functions, rules, payments, pipeline, legal acceptance | verified | `docs/legal-compliance/phase01-inventory.md` |
| 01 | 01 | LC-002 | Versioned public business identity + KYC/mailbox/phone checks | partial | Live: v1 published 24 Dec 12:10, mailbox confirmed. Open: KYC match, test call. Built and tested (`functions/legal-business.js`, `public/legal-admin.mjs`, `tests/legal-business.test.mjs` 6/6, browser check 14/14). Owner: deploy, publish v1, confirm KYC match, mailbox code, test call. |
| 01 | 01 | LC-003 | Baseline: tag, commit SHA, backup, test failures before changes | partial | Test baseline recorded (`phase01-baseline.md`). Owner: run the tag + backup commands. |
| 01 | 02 | LC-004 | Contact page with approved email/phone, categories, verified hours, accessible form | partial | Built (Phase 02): real form, 12 topics, FAQ, one email, no unapproved hours or reply times. Goes live with the seven pages after owner approval. |
| 01 | 02 | LC-005 | Server ticket intake: IDs, validation, throttling, dedupe, private attachments | partial | `publicEnquiry` built and tested (emulator 7/7, browser 16/16). Gap: attachment check is type/size/active-content screening, not an antivirus scan. Live check after deploy. |
| 01 | 02 | LC-006 | Ticket states, assignment, notes, replies, SLA, redacted export | verified | `adminEnquiries`: 5 states, assignment, internal notes, emailed replies, targets, redacted CSV, mail retry every 30 min; emulator + browser tests. |
| 01 | 03 | LC-007 | About page: seven roles, schools, tuition, coaching (verified capabilities) | partial | Rebuilt (Phase 03): all 24 required topics, seven role cards, table of contents, demo and contact calls to action. Goes live with the seven pages after owner approval. |
| 01 | 03 | LC-008 | AZIZ One status from one source | verified | Pages read `appStatus` from the published record; store link only for a Google Play address when available (5/5 simulated cases). |
| 01 | 03 | LC-009 | Verified claims only; anonymous access, canonical URLs, links | partial | Automated claim scan on all 11 pages, security page softened, canonical + route + link checks pass. Live check after publication. |
| 02 | 04 | LC-010 | Data inventory incl. minors, photos, location, device auth | partial | `adminPrivacyInventory` exists; needs the LC-010 fields. |
| 02 | 04 | LC-011 | Legal review with official citations (DPDP, IT, consumer rules) | not started | — |
| 02 | 04 | LC-012 | Rights workflow: access, correction, export, deletion, grievance | partial | `platformPrivacyRequests` workflow exists (admin-logged only). |
| 02 | 04 | LC-013 | Retention matrix, legal holds, deletion jobs with dry-run/audit | partial | Retention settings + legal holds exist; no deletion job. |
| 02 | 05 | LC-014 | Role-specific terms draft | partial | Draft terms page (15 sections) awaiting approval. |
| 02 | 05 | LC-015 | Owner approval matrix (refund, renewal, grace, onboarding, tax, disputes) | blocked | 12 terms sent to owner 24 Dec; awaiting answer. |
| 02 | 05 | LC-016 | Institution data-processing schedule | not started | — |
| 02 | 06 | LC-017 | Immutable policy versions, hash, rollback | not started | — |
| 02 | 06 | LC-018 | Acceptance records (notice vs contract vs optional consent) | partial | School/institution acceptance exists with fixed versions. |
| 02 | 06 | LC-019 | Role handling: adults accept, guardians authorise, marketing separate | not started | — |
| 02 | 06 | LC-020 | Migration of acceptance records; stale tabs, concurrency, offline Android | not started | — |
| 03 | 07 | LC-021 | Merchant separation of AZIZ and institution ledgers | partial | Separate Razorpay accounts and collections exist; scope fields to audit. |
| 03 | 07 | LC-022 | Refund workflow with caps, idempotency, provider reconciliation | partial | `functions/refunds.js` exists; audit against LC-022. |
| 03 | 07 | LC-023 | Disputes and chargebacks | not started | — |
| 03 | 07 | LC-024 | Refund policy content | partial | Draft page awaiting approval. |
| 03 | 08 | LC-025 | Versioned prices in integer paise from Super Admin config | partial | Prices come from Super Admin config; amounts in rupees today. |
| 03 | 08 | LC-026 | Server quote with expiry and version | partial | Quotes exist; expiry/version to verify. |
| 03 | 08 | LC-027 | Server orders, signature + captured amount check | partial | `plan-pay.js` does this in Test Mode; to be covered by the payment matrix. |
| 03 | 08 | LC-028 | Recurring subscriptions audit | partial | `autoRenewStart/Cancel` exist; audit pending. |
| 03 | 08 | LC-029 | Webhooks: raw-body signature, dedupe, monotonic states | partial | `razorpayWebhook` exists; audit pending. |
| 03 | 08 | LC-030 | Reconciliation incl. fees and settlements | partial | `adminRefundReconcile`; settlements view in Financial Centre for schools. |
| 03 | 09 | LC-031 | Activation from verified capture | partial | Plan activation after capture exists. |
| 03 | 09 | LC-032 | Onboarding milestones separate from activation | not started | — |
| 03 | 09 | LC-033 | Immutable invoices/receipts, credit notes, secure links | partial | Invoices + school receipts exist; audit pending. |
| 04 | 10 | LC-034 | Compliance dashboard | partial | Legal & Compliance menu created (identity screen only). |
| 04 | 10 | LC-035 | Policy editor: preview, diff, draft, approve, publish, schedule, rollback | not started | — |
| 04 | 10 | LC-036 | Separate permissions, reauthentication, logs | partial | Identity publish uses the recent-sign-in check and audit log. |
| 04 | 10 | LC-037 | Aggregate analytics | not started | — |
| 04 | 11 | LC-038 | Design system reuse | partial | Draft pages use the site palette. |
| 04 | 11 | LC-039 | Footer/navigation, TOC, print, version and date | partial | Shared footer and routes done; TOC/print/version per page pending. |
| 04 | 11 | LC-040 | English/Bengali/Hindi with exact locale binding | not started | — |
| 04 | 12 | LC-041 | Support inbox | not started | — |
| 04 | 12 | LC-042 | Privacy requests separated from payment tickets | not started | — |
| 04 | 12 | LC-043 | Redacted support reporting | not started | — |
| 05 | 13 | LC-044 | Isolation and secret-leak tests | partial | Rules tests deny identity records to browsers. |
| 05 | 13 | LC-045 | Test-mode payment matrix | not started | — |
| 05 | 13 | LC-046 | Recovery: webhook outage, replay, restore, rollback | not started | — |
| 05 | 14 | LC-047 | Device widths, keyboard, contrast, reduced motion | not started | — |
| 05 | 14 | LC-048 | Seven pages anonymous 200, links, SEO, sitemap | partial | Local page checker passes; live check after publication. |
| 05 | 14 | LC-049 | Regression of seven roles, registration, pricing, login, finance, Android | not started | — |
| 05 | 15 | LC-050 | Approval pack and explicit publication / live payment approval | not started | — |
| 05 | 15 | LC-051 | Deploy via existing pipeline, smoke test | not started | — |
| 05 | 15 | LC-052 | Handover pack | not started | — |

**Completion: 3 verified of 52 = 6%.** (Partial: 28 · Not started: 20 · Blocked: 1.)

## Release blockers and decisions

| Decision | Owner | Status |
|---|---|---|
| Legal merchant name and address match Razorpay KYC | Munna Aziz | open — confirm in Legal & Compliance › Business identity |
| Support mailbox receives email | Munna Aziz | done 24 Dec 2026 (code check passed) |
| Support phone answered | Munna Aziz | open — test call |
| GST registration / invoice treatment | Munna Aziz | open (term 1 of the 12) |
| Refund window and timeline, cancellation and renewal | Munna Aziz | partly decided (7-day setup refund, no plan refund); timelines open |
| Retention periods, grievance contacts, jurisdiction | Munna Aziz | open (terms 7, 8, 11) |
| Live payments | Munna Aziz | not approved — Test Mode stays |
