# Legal, Compliance & Razorpay — implementation register (V2.0)

Separate from the 158-feature school roadmap, the 150-capability Financial Intelligence Centre and the 160-capability AZIZ One launch register.
Status: **not started / partial / blocked / verified**. Completion = verified ÷ 52. A draft page or mockup is never counted as verified.

Owner approval gates (from the owner): no unresolved legal policy published, no commercial term changed and no live payment enabled without approval.

| Mark | Phase | ID | Task | Status | Evidence / next action |
|---|---|---|---|---|---|
| 01 | 01 | LC-001 | Inventory of routes, Firebase, functions, rules, payments, pipeline, legal acceptance | verified | `docs/legal-compliance/phase01-inventory.md` |
| 01 | 01 | LC-002 | Versioned public business identity + KYC/mailbox/phone checks | verified | v1 live 24 Dec 12:10; KYC match, mailbox code and test call confirmed ("All checks passed", 12:37). |
| 01 | 01 | LC-003 | Baseline: tag, commit SHA, backup, test failures before changes | verified | Tag `lc-baseline-2026-12-24` pushed; Backup tools: 3 of 3 schools backed up nightly, 0 failed (24 Dec); test baseline 158 old failures. |
| 01 | 02 | LC-004 | Contact page with approved email/phone, categories, verified hours, accessible form | verified | Live 30 Dec 2026: Contact page shows the approved email and phone, Mon to Sat 10:00 to 18:00 IST, 9 "I am a" choices and 13 topics, privacy tick; an empty send is refused field by field. |
| 01 | 02 | LC-005 | Server ticket intake: IDs, validation, throttling, dedupe, private attachments | verified | Live 30 Dec 2026: test enquiry AZ-261230-E6P4P from the website: reference in the right form, acknowledgement and staff emails sent, due times set; an empty send is refused by the server. |
| 01 | 02 | LC-006 | Ticket states, assignment, notes, replies, SLA, redacted export | verified | `adminEnquiries`: 5 states, assignment, internal notes, emailed replies, targets, redacted CSV, mail retry every 30 min; emulator + browser tests. |
| 01 | 03 | LC-007 | About page: seven roles, schools, tuition, coaching (verified capabilities) | verified | Live 30 Dec 2026: About page covers the seven roles, schools, tuition and coaching; every claim matches the product (data in Mumbai, free portal for tuition and coaching, fee money to the school's own account). One typo fixed in Batch 117c. |
| 01 | 03 | LC-008 | AZIZ One status from one source | verified | Pages read `appStatus` from the published record; store link only for a Google Play address when available (5/5 simulated cases). |
| 01 | 03 | LC-009 | Verified claims only; anonymous access, canonical URLs, links | verified | Live 30 Dec 2026: smoke test (11 pages anonymous 200, canonical, links) plus a wording check of every page. |
| 02 | 04 | LC-010 | Data inventory incl. minors, photos, location, device auth | verified | Live 30 Dec 2026: Privacy › Data inventory lists every kind of personal data with purpose, source, recipients, keeping time, who can see it, how it is deleted and child data; CSV download; reviewed 2026-12-30. |
| 02 | 04 | LC-011 | Legal review with official citations (DPDP, IT, consumer rules) | partial | `phase04-legal-review.md` (30 Dec 2026): DPDP Rules commencement (May 2027), 90-day rights limit, 48 h / 1 month consumer grievance rule (in force), children and Fourth Schedule, logs 1 year, erasure notice. Needs a lawyer's confirmation before publishing. |
| 02 | 04 | LC-012 | Rights workflow: access, correction, export, deletion, grievance | verified | Live 30 Dec 2026: request path tested end to end (identity check required, 30-day target, 90-day legal limit, close with a reason); people raise requests themselves in My account › Privacy and legal. |
| 02 | 04 | LC-013 | Retention matrix, legal holds, deletion jobs with dry-run/audit | verified | Live 30 Dec 2026: owner approved the retention matrix at 13:21; server shows mode "on", matrix phase04-retention-matrix v1. Dry run R-2026-12-30-24d520 found 0 records past the schedule. Nightly at 03:40: selfies and visitor logs over 365 days, messages over 730 days; 48-hour notice; 30-day restore bin; legal holds skipped. |
| 02 | 05 | LC-014 | Role-specific terms draft | partial | Built (Phase 05): 33-section role-tagged draft covering all 63 topics (`policy-drafts.js`), students never see billing, statutory rights kept. Draft until a lawyer reviews and the owner publishes. |
| 02 | 05 | LC-015 | Owner approval matrix (refund, renewal, grace, onboarding, tax, disputes) | partial | All 13 decided (11 on 24 Dec; grace 7 days and free tuition/coaching plans on 30 Dec). Terms draft revision 2 on the live site has no open items; not published (lawyer review, then owner publishes). |
| 02 | 05 | LC-016 | Institution data-processing schedule | partial | Draft DPS (11 sections): institution fiduciary / AZIZ processor, children, sub-processors (asia-south1 confirmed), breach, exit. Blocked from publishing until a lawyer reviews it. |
| 02 | 06 | LC-017 | Immutable policy versions, hash, rollback | partial | `adminPolicy`: create-once versions, SHA-256, effective date, publisher, rollback as new version, revision and concurrency checks; public pages read `publicPolicy`. Emulator 4/4. Live check pending. |
| 02 | 06 | LC-018 | Acceptance records (notice vs contract vs optional consent) | partial | One create-once ledger (`policyAcceptances`) for contract, notice, optional and guardian records with server time; Acceptance records screen. Live check pending. |
| 02 | 06 | LC-019 | Role handling: adults accept, guardians authorise, marketing separate | partial | Owners accept for the institution (+DPS), staff only for themselves, parents authorise per child (link checked), students asked nothing; marketing consent/withdraw separate. |
| 02 | 06 | LC-020 | Migration of acceptance records; stale tabs, concurrency, offline Android | partial | Old records kept and copied once (dry run first); new acceptance only for important versions from their date; stale tab and retry handled. Offline Android blocked (no Android project, ACC158). |
| 03 | 07 | LC-021 | Merchant separation of AZIZ and institution ledgers | partial | Orders now record merchant side, test/live mode and workspace; Merchant separation check (pooling, wrong side, live key). Live check pending. |
| 03 | 07 | LC-022 | Refund workflow with caps, idempotency, provider reconciliation | partial | Razorpay cap and duplicate check before a card refund; pending kept until processed (webhook or sync). Emulator test. Live check pending. |
| 03 | 07 | LC-023 | Disputes and chargebacks | partial | Disputes from webhooks with deadlines, outcomes never undone, admin-only notes that refuse OTP/CVV/PIN/card numbers. Needs dispute events added in Razorpay. |
| 03 | 07 | LC-024 | Refund policy content | partial | Draft with Section A (AZIZ) and Section B (institution fees), approved figures only. Lawyer review, then owner publishes. |
| 03 | 08 | LC-025 | Versioned prices in integer paise from Super Admin config | verified | Live Test Mode 30 Dec 2026, ABCD School inv-2026-10 (Rs 4,999), payment pay_UIC6aYPdHWUnJV, order order_UIC6B7edPQdLB8: order amount held in paise (499900) and matched to the bill. |
| 03 | 08 | LC-026 | Server quote with expiry and version | verified | Live Test Mode 30 Dec 2026, ABCD School inv-2026-10 (Rs 4,999), payment pay_UIC6aYPdHWUnJV, order order_UIC6B7edPQdLB8: server quote Q-MY9VQWRNDDFBCC made with the order and checked before checkout. |
| 03 | 08 | LC-027 | Server orders, signature + captured amount check | verified | Live Test Mode 30 Dec 2026, ABCD School inv-2026-10 (Rs 4,999), payment pay_UIC6aYPdHWUnJV, order order_UIC6B7edPQdLB8: server-made order, signature and captured amount checked; bill marked paid once (one payment entry), paid on 2026-12-30. |
| 03 | 08 | LC-028 | Recurring subscriptions audit | partial | Audit done: mandates listed, price mismatch flagged for owner re-authorisation; AZIZ never changes a mandate. |
| 03 | 08 | LC-029 | Webhooks: raw-body signature, dedupe, monotonic states | verified | Live Test Mode 30 Dec 2026, ABCD School inv-2026-10 (Rs 4,999), payment pay_UIC6aYPdHWUnJV, order order_UIC6B7edPQdLB8: two signed webhook events (payment.captured UIC6nIB3a9yHHc and order.paid UIC6nYddyp0GVr) each logged once, redacted (no contact or card details), both "done"; the payment was recorded only once. |
| 03 | 08 | LC-030 | Reconciliation incl. fees and settlements | partial | Monthly gross/fee/refund/settled/unsettled with settlement id and UTR; unmatched list. Needs a live month to verify. |
| 03 | 09 | LC-031 | Activation from verified capture | partial | Activation states pending/active/failed/manual with retry; only after verified capture. |
| 03 | 09 | LC-032 | Onboarding milestones separate from activation | verified | Live 30 Dec 2026: Payments and delivery checks › Onboarding opens for abcd-school with its four parts, apart from activation. |
| 03 | 09 | LC-033 | Immutable invoices/receipts, credit notes, secure links | verified | Live Test Mode 30 Dec 2026, ABCD School inv-2026-10 (Rs 4,999), payment pay_UIC6aYPdHWUnJV, order order_UIC6B7edPQdLB8: receipt copy invoiceSnapshots/abcd-school__inv-2026-10__receipt kept with its fingerprint; the invoice itself is unchanged apart from being paid. |
| 04 | 10 | LC-034 | Compliance dashboard | verified | Live 30 Dec 2026: Command centre: 12 count tiles, Waiting for you (4), policies, acceptance by kind, numbers by month. |
| 04 | 10 | LC-035 | Policy editor: preview, diff, draft, approve, publish, schedule, rollback | partial | Live 30 Dec 2026: editor, Changes (33 sections added, 0 open items) and the Bengali view work. Publishing waits for the lawyer and the owner. Privacy Policy draft was empty: written in Batch 117c. |
| 04 | 10 | LC-036 | Separate permissions, reauthentication, logs | partial | Five separate roles, owner keeps full access, editor cannot publish, finance actions gated, refusals logged. Live check pending. |
| 04 | 10 | LC-037 | Aggregate analytics | verified | Live 30 Dec 2026: counts only (acceptances and enquiries by month, by institution, no student or parent details). |
| 04 | 11 | LC-038 | Design system reuse | verified | Live 30 Dec 2026: new screens use the existing Super Admin and site styles; 55 page views clean. |
| 04 | 11 | LC-039 | Footer/navigation, TOC, print, version and date | verified | Live 30 Dec 2026: footer, 16-item contents, search, Print or save as PDF, version and date on Terms. |
| 04 | 11 | LC-040 | English/Bengali/Hindi with exact locale binding | partial | Checked-translation workflow and language switch built; no Bengali or Hindi translation exists yet. |
| 04 | 12 | LC-041 | Support inbox | verified | Live 30 Dec 2026: Enquiries inbox with status and topic filters, overdue marks and redacted CSV. |
| 04 | 12 | LC-042 | Privacy requests separated from payment tickets | verified | Live 30 Dec 2026: privacy ticket box shown only on the privacy topic; moving it before the identity check is refused; after the check it became data request P-274VJH2PQC536 (30-day and 90-day limits) and was closed as a test. Fixed in Batch 117d: the data-request list now shows every status by default. |
| 04 | 12 | LC-043 | Redacted support reporting | verified | Live 30 Dec 2026: Show report: received, first-reply median and average, by topic, open by age, counts only. |
| 05 | 13 | LC-044 | Isolation and secret-leak tests | partial | `lc13-security.emulator` (5 tests: 21 server-only records denied to every browser role, cross-school, privilege escalation, audit log, private config) and `lc13-secrets` pass. Live owner/teacher/parent sign-ins still to run. |
| 05 | 13 | LC-045 | Test-mode payment matrix | partial | `lc13-payments.emulator` passes: success, replay, same payment twice, failed, wrong amount, wrong merchant, forged signature, authorized+sweep, out of order, partial/full refund, cap, retry. Real Test Mode card payments by the owner still to run. |
| 05 | 13 | LC-046 | Recovery: webhook outage, replay, restore, rollback | partial | Sweep after a missed webhook and replays tested; restore covered by `backup.test` SA-107; rollback steps in `RELEASE.md`. Not yet rehearsed on live. |
| 05 | 14 | LC-047 | Device widths, keyboard, contrast, reduced motion | verified | Local: 11 pages × 5 widths, 0 problems. Live 30 Dec 2026 after deploy: all 11 pages at 360 and 1024 px, no sideways scrolling; role buttons and table region work. |
| 05 | 14 | LC-048 | Seven pages anonymous 200, links, SEO, sitemap | verified | Live 30 Dec 2026: `lc15-smoke` all checks passed (11 pages 200 with title, description, canonical; robots; sitemap; private areas noindex; server files not served; publicPolicy answers). |
| 05 | 14 | LC-049 | Regression of seven roles, registration, pricing, login, finance, Android | partial | Full suites: 1,955 pass (156 old failures, none new); emulator 2,689 pass (only the known old finance-b2 failure). Live role sign-ins need the owner; Android blocked (no Android project). |
| 05 | 15 | LC-050 | Approval pack and explicit publication / live payment approval | partial | `APPROVAL-PACK.md`; Batch 118 adds the owner-only Live payments switch (no new AZIZ order, plan or mandate on a live key until it is on; refunds never blocked; audit-logged) and RELEASE.md §5 go-live steps. Verified once the owner has switched it on and made one real payment. |
| 05 | 15 | LC-051 | Deploy via existing pipeline, smoke test | blocked | No staging project exists; deploy goes straight to production with the owner's approval. `RELEASE.md` has the smoke test and rollback. |
| 05 | 15 | LC-052 | Handover pack | partial | `HANDOVER.md` written; complete once the owner has read it. |

**Completion: 27 verified of 52 = 52%.** (Partial: 24 · Not started: 0 · Blocked: 1.) Phases 04 to 12 built 30 Dec 2026 (Batches 109 to 116); they become verified after their live checks (`phase04-evidence.md` to `phase10-12-evidence.md`).

## Release blockers and decisions

| Decision | Owner | Status |
|---|---|---|
| Legal merchant name and address match Razorpay KYC | Munna Aziz | done 24 Dec 2026 |
| Support mailbox receives email | Munna Aziz | done 24 Dec 2026 (code check passed) |
| Support phone answered | Munna Aziz | done 24 Dec 2026 |
| GST registration / invoice treatment | Munna Aziz | decided 24 Dec 2026: not registered, GST not charged |
| Refund window and timeline, cancellation and renewal | Munna Aziz | decided 24 Dec 2026 (terms 2, 3, 8, 9) |
| Retention periods, grievance contacts, jurisdiction | Munna Aziz | decided 24 Dec 2026 (terms 6, 7, 11) |
| Live payments | Munna Aziz | not approved — Test Mode stays |
