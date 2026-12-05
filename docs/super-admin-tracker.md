# AZIZ Super Admin 2.0 master tracker

Source of truth: `docs/AZIZ_Super_Admin_Master_Roadmap_V2_300_Features.pdf`. Full rows: `docs/super-admin-tracker.csv` (300 rows, one per SA ID). Audit report: `docs/super-admin-phase0-audit.md`.

Baseline: branch `main`, commit `aae858d`, audited 2 Dec 2026. Mark 1 batches M1-B1 to M1-B8 are committed and deployed. Mark 2 batches M2-B1 to M2-B8 and M3-B1 to M3-B8 and M4-B1 to M4-B8 are pending commit. Last full test run: **1174 of 1174 pass** (owner run, 3 Dec 2026, after M4-B3, covering M3-B7, M3-B8 and M4-B1 to M4-B3); M4-B4 to M4-B6 add 58 more (1232, which the owner run confirmed passing; M4-B7 and M4-B8 add 22 and 20 more (expected 1328), not yet run on the PC; the PC run of B4 and B5 gave 1208 passing and 2 older tests that needed a one-line limit change, now fixed), not yet re-run on the PC. B1 to B5 built items are Verified on the earlier full run. Built Mark 2 items B1 to B5 are marked Verified on that run.

## How statuses are decided

- **Verified completed**: the feature exists in the backend (rules or Cloud Function), has a UI, enforces who may use it, and a passing automated test covers the behaviour. Evidence is emulator tests plus reading the code. **Nothing here has been checked against production data**, and none of it has been re-checked live yet.
- **Partially completed**: some of that exists, or it works but misses something the handbook requires (named in the row note).
- **Not started**: no code found after searching the functions, rules, admin pages and tests.
- **Blocked**: cannot progress without something outside the code (provider account, credentials, console setting) or an owner decision.
- **Unverified**: code exists but I could not establish what it does or whether it is tested.

## Totals (sum = 300)

| Status | Count | % of 300 |
|---|---|---|
| Verified completed | 132 | 44.0% |
| Partially completed | 131 | 43.7% |
| Not started | 33 | 11.0% |
| Blocked | 4 | 1.3% |
| Unverified | 0 | 0.0% |
| **Total** | **300** | |

Overall verified percentage = 132 / 300 = **44.0%**.

## By mark

| Mark | Features | Verified | Partial | Not started | Blocked | Unverified | Verified % |
|---|---|---|---|---|---|---|---|
| 1 | 60 | 56 | 4 | 0 | 0 | 0 | 93.3% |
| 2 | 65 | 57 | 6 | 1 | 1 | 0 | 87.7% |
| 3 | 65 | 4 | 60 | 0 | 1 | 0 | 6.2% |
| 4 | 60 | 10 | 46 | 2 | 2 | 0 | 16.7% |
| 5 | 50 | 5 | 15 | 30 | 0 | 0 | 10.0% |

## By module

| Module | V | P | N | B | U |
|---|---|---|---|---|---|
| 01 Command Dashboard | 10 | 0 | 0 | 0 | 0 |
| 02 School Registration & Management | 10 | 2 | 0 | 0 | 0 |
| 03 School Owner & Account Management | 8 | 0 | 0 | 0 | 0 |
| 04 Subscription Plans & Pricing | 8 | 2 | 0 | 0 | 0 |
| 05 Billing, Payments & Invoices | 8 | 1 | 0 | 1 | 0 |
| 06 Revenue & Business Analytics | 8 | 0 | 0 | 0 | 0 |
| 07 School Website & Domain Management | 1 | 7 | 0 | 0 | 0 |
| 08 Theme Marketplace | 0 | 6 | 0 | 0 | 0 |
| 09 Feature Access & Permissions | 1 | 7 | 0 | 0 | 0 |
| 10 Cloud Storage & Usage | 0 | 8 | 0 | 0 | 0 |
| 11 Firebase & Infrastructure Monitoring | 0 | 6 | 0 | 0 | 0 |
| 12 Security & Audit Logs | 7 | 1 | 0 | 0 | 0 |
| 13 Backup & Disaster Recovery | 0 | 6 | 0 | 0 | 0 |
| 14 Customer Support & Tickets | 4 | 2 | 0 | 0 | 0 |
| 15 Notifications & Announcements | 1 | 5 | 0 | 0 | 0 |
| 16 School Onboarding & Trials | 5 | 1 | 0 | 0 | 0 |
| 17 Reports & Data Exports | 0 | 6 | 0 | 0 | 0 |
| 18 Platform Settings & Configuration | 5 | 1 | 0 | 0 | 0 |
| 19 Staff & Internal Admin Management | 4 | 2 | 0 | 0 | 0 |
| 20 Advanced Automation & AI | 0 | 6 | 0 | 0 | 0 |
| 21 Institution 360 Management | 9 | 1 | 0 | 0 | 0 |
| 22 Centralized Data Explorer | 10 | 0 | 0 | 0 | 0 |
| 23 Tuition Teacher Administration | 6 | 4 | 0 | 0 | 0 |
| 24 Coaching Centre Administration | 5 | 4 | 1 | 0 | 0 |
| 25 Platform User and Activity Intelligence | 0 | 5 | 5 | 0 | 0 |
| 26 Product and Feature Usage Analytics | 0 | 5 | 5 | 0 | 0 |
| 27 AZIZ Business Expenses and Profitability | 10 | 0 | 0 | 0 | 0 |
| 28 Advanced Billing and Financial Control | 7 | 3 | 0 | 0 | 0 |
| 29 Sales CRM and Lead Management | 0 | 10 | 0 | 0 | 0 |
| 30 Marketing and Customer Growth | 0 | 5 | 5 | 0 | 0 |
| 31 Firebase FinOps and Cost Intelligence | 0 | 9 | 0 | 1 | 0 |
| 32 Data Privacy and Governance | 5 | 5 | 0 | 0 | 0 |
| 33 Platform Quality and Release Management | 0 | 8 | 2 | 0 | 0 |
| 34 Communication and Messaging Centre | 0 | 3 | 5 | 2 | 0 |
| 35 Executive Business Intelligence | 0 | 0 | 10 | 0 | 0 |

## Capabilities listed more than once (tracked at each ID, counted once in effort)

- SA-017 and SA-060: subdomains
- SA-007 and SA-051: MRR
- SA-029 and SA-095: sign-in history
- SA-145 and SA-221: recurring renewal
- SA-019 and SA-026: activation (school vs owner)
- SA-021 and SA-170: administrative school access vs record inspection
- SA-093, SA-214 and SA-259: infrastructure cost figures
- SA-123 and SA-126: trial expiry and grace

## Foundation dependencies used in the CSV

- **FND-AUTH**: server-side authorization for every privileged function (actor, tenant, action, recent MFA), plus audit helper.
- **FND-TENANT**: one typed directory and aggregate read model for schools, tuition and coaching.
- **FND-LEDGER**: money in integer minor units, payment events, invoice state machine.
- **FND-EVENTS**: activity and feature-usage events without sensitive payloads.

## Batch log

| Batch | Date | Scope | Result | Commit |
|---|---|---|---|---|
| Phase 0 | 2 Dec 2026 | Audit and tracker (no production changes) | Done | docs only |
| M1-B1 | 2 Dec 2026 | Server-side recent-MFA check for six sensitive admin functions (SA-021, SA-170 verified; SA-096, SA-144 still partial) | Tests written; owner to run tests, then deploy | pending commit |
| M1-B2 | 2 Dec 2026 | Unified paged directory: adminDirectoryList, #/directory screen, search and filters (SA-151, 012, 013, 169 now Verified) | 8 pure tests pass here; 8 emulator tests passed on the owner run (857 pass, 0 fail) | pending commit |
| M1-B3 | 2 Dec 2026 | Dashboard on the server: adminDashboardSummary covers schools, tuition and coaching (SA-001 to 010 now Verified) | 9 pure tests pass here; 5 emulator tests passed on the owner run (857 pass, 0 fail) | pending commit |
| M1-B4 | 2 Dec 2026 | Staff revoke and owner changes on the server with sign-out (SA-144, SA-028 built; SA-025 tested; SA-027, SA-030 examined and moved to Partial) | 12 pure tests pass here; 5 emulator tests passed on the owner run (857 pass, 0 fail) | pending commit |
| M1-B5 | 2 Dec 2026 | Institution 360: tags, notes, health score, compare, duplicate scan, relationships, confirmed bulk status (SA-154 to 158 and 160 now Verified; SA-159 stays Partial: no parent-and-branch groups) | 10 pure tests pass here; 8 emulator tests passed on the owner run (857 pass, 0 fail) | pending commit |
| M1-B6 | 2 Dec 2026 | Data explorer: adminExplorerList, #/explorer screen; masked per-account views of students, guardians, teachers, staff, attendance, academic, finance, documents (SA-161 to 168 built and tested but stay Partial: no global cross-account list) | 12 pure tests pass here; 7 emulator tests passed on the owner run (857 pass, 0 fail) | pending commit |
| M1-B7 | 2 Dec 2026 | Privacy workflows: data inventory, consent console, access, correction and deletion request tracking with 30 day due dates (SA-261 to 265 now Verified; no automatic erasure or retention) | 7 pure tests pass here; 6 emulator tests passed on the owner run (857 pass, 0 fail) | pending commit |
| M1-B8 | 2 Dec 2026 | Security detection: failed sign-in rules, audit-trail scan every 30 minutes, alerts screen with acknowledge and resolve (SA-101 now Verified; SA-097 stays Partial: the live sign-in log connection is unverified) | 8 pure tests pass here; 5 emulator tests passed on the owner run (857 pass, 0 fail) | pending commit |
| M1 gate | 2 Dec 2026 | Owner full test run 859 pass, 0 fail. All B1-B8 functions deployed (29 new functions listed live). Live check as Super Admin: Dashboard shows real numbers, Directory lists 5 accounts (matches the Dashboard), Data explorer, Privacy and Security alerts open without errors, failed sign-in scan runs. Owner decision: Super Admin is desktop-only, so the 320 and 768 width check is not required. Still open: MFA requirement is switched off (1 authenticator is enrolled, not tested on a sensitive action) and the live Logging connection for failed sign-ins is unverified | Gate closed by owner, 2 Dec 2026 | d4d0659 |
| M2-B1 | 2 Dec 2026 | Revenue analytics on the server: adminRevenueAnalytics (MRR, ARR, total revenue, monthly collections, new subscriptions, trial conversion, churn, plan-wise revenue, receivable ageing); Revenue analytics screen rebuilt; stale page titles fixed; dashboard retry message (SA-051 to 058 and SA-228 built, move to Verified after the owner emulator run) | 10 pure tests pass here; 3 emulator tests to run on the owner machine | pending commit |
| M2-B2 | 2 Dec 2026 | Billing core: invoice state fixed (old paid invoices counted, past-due invoices shown overdue), account statements, credit and debit notes, coupons, plan-change proration quote, GST settings, month closing, revenue forecast; Statements and notes screen (SA-044, SA-222 to 226, SA-229, SA-230 built; they move to Verified after the owner emulator run) | 18 + 3 tests pass here; 6 emulator tests to run on the owner machine | pending commit |
| M2-B3 | 2 Dec 2026 | AZIZ business expenses: expense ledger (add, void, list), recurring costs with a nightly job, category costs for hosting, domain, Firebase, salaries, contractors, marketing and commissions, cash-basis profit and loss with gross and operating margins and product rows; Business expenses screen (SA-211 to SA-220 built; they move to Verified after the owner emulator run) | 16 tests pass here; run on the owner machine next | pending commit |
| M2-B4 | 2 Dec 2026 | Plans and trials on the server: plan change with proration quote, contract check and entitlements refresh; trial extension; trial progress overview; plan limits report; entitlements publish; Plan tools screen (SA-037 to 039, 122, 124 built and kept Partial: storage uploads are not hard-stopped and the old browser plan-change path remains) | 18 tests pass here; emulator run pending | pending commit |
| M2-B5 | 2 Dec 2026 | Tuition and coaching admin insights, read-only: setup funnel, seat use, attendance, fee records, receipts, exams, retention, per-batch and per-subject report; Tuition and coaching insights screen (SA-171 to 177, 179, 181, 183 to 185 built; SA-182 needs an owner decision because there is no branch data) | 12 tests pass here; emulator run pending | pending commit |
| M2-B6 | 2 Dec 2026 | Invoice schedule and bank reconciliation: per-school automatic billing schedule view and controls; bank statement import, suggested matches, match, undo and ignore (records only, never marks an invoice paid) (SA-221 and SA-227 built and kept Partial) | 22 tests pass here; emulator run pending | pending commit |
| M2-B7 | 2 Dec 2026 | Quarterly and yearly automatic invoices: the nightly job bills monthly price x 1, 3 or 12 months and moves the renewal date by the whole cycle; cycle set from the Invoice schedule screen (SA-222 stays Partial until seen live) | 5 new tests on the real nightly job code pass here; owner run pending | pending commit |
| M2-B8 | 2 Dec 2026 | Billing rule fix and plan-change path: the billing rule accepts the cycle field (1, 3 or 12), the old browser Change plan button goes to Plan tools, and the old plan form merges instead of overwriting (SA-039 and SA-222 stay Partial) | 4 tests pass here; 3 emulator rule tests pending owner run | pending commit |
| M3-B1 | 2 Dec 2026 | Sales CRM: lead directory, eight-stage pipeline, demo scheduling, follow-up reminders (in-screen), rep assignment, quotations (records only), lead sources, conversion analytics, lost reasons and monthly targets; Sales CRM screen (SA-231 to SA-240 built, kept Partial until the owner run) | 21 tests pass here; owner run pending | pending commit |
| M3-B2 | 2 Dec 2026 | Account money and coaching growth, read-only: class-wise students, fee ageing and collections, salary and expense summaries for one tuition or coaching account, and monthly growth of coaching centres; Account money screen (SA-186 to SA-188 and SA-190 built, kept Partial until seen live) | 13 tests pass here (10 on the real functions with mutation checks, 3 on the screen); owner run pending | not committed |
| M3-B3 | 2 Dec 2026 | Activity pipeline: each app open by a tuition or coaching user is recorded as one small server-only record per person, account and day; nightly clean-up after 120 days; daily, weekly and monthly active users, people online now, session estimates and last activity by role; User activity screen (SA-191 to SA-195 built, kept Partial until live data shows) | 16 tests pass here (13 on the real sign-in hook and report with break-tests, 3 on the screen); owner run pending | not committed |
| M3-B4 | 2 Dec 2026 | Cost per account (estimate): each tuition and coaching account is given a share of the project Firestore reads, writes and deletes, Cloud Functions and sign-in cost, by its app opens; a setting for the tuition and coaching share of the project; Cost per account screen (SA-251 to SA-255 built, kept Partial: Google gives these only for the whole project) | 11 tests pass here (8 on the real report and setting with break-tests, 3 on the screen); owner run pending | not committed |
| M3-B5 | 2 Dec 2026 | Feature checks on the server: why a feature is on or off for a school, preview of schools that would gain or lose a feature before a change, stale-settings check, server change history and a reasoned Save the correct settings; the server rules are tested equal to the browser rules; Feature checks screen (SA-074 to SA-080 kept Partial: the Feature access screen still saves from the browser and settings do not block records) | 13 tests pass here (10 on the rules and real functions with break-tests, 3 on the screen); owner run pending | not committed |
| M3-B6 | 2 Dec 2026 | Domain health: the server checks each custom address for real DNS (CNAME or our own address) and the HTTPS certificate (valid, right name, days left) connecting only to public addresses, a nightly watch of published addresses, and an overview of problems and orphan entries; Domain health screen (SA-061 to SA-064 kept Partial: publishing is still in the browser, certificates are issued outside the app) | 16 tests pass here (13 on the real probe, check, overview and nightly job with a fake DNS and certificate, 3 on the screen); owner run pending | not committed |
| M3-B7 | 3 Dec 2026 | Theme tools: marketplace themes saved on the server (name, hex colours, readability check, duplicate names, twelve-theme limit, version number, history entry and audit entry in one step), update with a stale-screen guard, rollback as a new version, removal with the list of schools affected, giving one school a theme, a list of schools wearing a premium theme without the plan feature or a removed theme; Theme tools screen (SA-067 to SA-072 kept Partial; SA-068 and SA-070 moved from Unverified to Partial; the old Themes screen is unchanged and owners can still pick a premium theme from the browser) | 22 tests pass here (18 on the real callables with break-tests, 4 on the screen), screen rendered in a real browser with a stand-in server; owner run pending | not committed |
| M3-B8 | 3 Dec 2026 | Storage tools: files counted per school from the real bucket (nightly for 60 schools, on demand for 25), use against allowance with 80, 90 and 100 percent levels, reported-versus-counted reconciliation with a button to correct the reported figure, allowance set on the server with reason and audit, storage requests approved or rejected with an optional invoice, read-only retention dry run, #/storagetools screen (SA-081 to 084, 086 to 088 built and tested but stay Partial; SA-087 moved from Unverified to Partial; SA-085 upload blocking not built: it needs a file-deleting trigger and an owner decision) | 19 storage tests and 4 screen tests pass here on the real code on a stand-in database and bucket, 26 break-tests with no survivor; all older non-emulator tests unchanged; owner run pending | pending commit |
| M4-B1 | 3 Dec 2026 | Backup and infrastructure: tests for the existing nightly backup, retention and owner restore code (none existed); backup health for every school and night with failure alerts in Security alerts (backupWatch); retention check per school; read-only Super Admin restore preview; restore drill log written by the server only for a real backup; monitoring data status that never shows figures from a failed source; #/backuptools screen (SA-089 to 093 and SA-103 to 108 built and tested but stay Partial; SA-094 unchanged; finding: pre-restore safety copies take one of the newest-three places and are never removed) | 14 new and 9 backup tests plus 3 screen tests pass here on the real code, 30 break-tests with no survivor; all older non-emulator tests unchanged; owner run pending | pending commit |
| M4-B2 | 3 Dec 2026 | Data governance and support deadlines: legal holds (block retention eligibility and export approval), server-side retention policy, two-person bulk export approval record (no export is produced), staff access review, support deadline report with a morning alert; #/governance screen (SA-113, SA-114, SA-266, SA-268 to SA-270 built and tested but stay Partial; SA-267 unchanged) | 17 new backend tests and 3 screen tests pass here on the real code, 39 break-tests with no survivor; all older non-emulator tests unchanged; owner run pending | pending commit |
| M4-B3 | 3 Dec 2026 | Platform quality and releases: release register (you record each version, notes and commit), a rollback record (record only, no automatic rollback), app errors grouped by problem with a 7-day chart, how each release compares with the day before it, health-check uptime and speed, and alerts for error spikes, repeated errors and a stale or failing health check; #/quality screen (SA-271, SA-273, SA-275, SA-279, SA-280; SA-274 and SA-272 not possible without a staging copy or GitHub link) | 11 new backend tests and 3 screen tests pass here on the real code, 40 break-tests with no survivor; all older non-emulator tests unchanged; owner run pending | pending commit |
| M4-B4 | 3 Dec 2026 | Reminders and delivery: server-side list of schools due a renewal or overdue-payment reminder, send-now, an automatic daily send that stays OFF until switched on (with a wait between reminders and a 100-school daily cap), and delivered and read counts per message with a list of schools that read nothing; #/notifytools screen (SA-116, SA-117, SA-120 improved; SA-118 and SA-119 unchanged; delivery stays in-app only) | 12 new backend tests and 3 screen tests pass here on the real code, 40 break-tests with one equivalent survivor (an early return that changes nothing); all older non-emulator tests unchanged; owner run pending | pending commit |
| M4-B5 | 3 Dec 2026 | Product usage analytics: the tuition and coaching apps report which section is opened (name only, once per 5 minutes) to one new function that keeps daily counts per account; Super Admin #/usage screen with most and least used sections, adoption by kind of account and by plan, and weekly trends (SA-201 to SA-205 now Partial) | 15 new backend tests and 3 screen tests pass here on the real code, 42 break-tests with two equivalent survivors; all older tests unchanged; owner run pending | pending commit |
| M4-B6 | 3 Dec 2026 | Message templates and scheduled sending: saved templates with school-name and plan fill-ins, and messages scheduled for a chosen India time (reason and recent-second-factor check, audit, cancel while waiting, sent in-app by a 15-minute check, never twice); #/comms screen (SA-281 and SA-284 now Partial) | 19 new backend tests and 3 screen tests pass here on the real code, 72 break-tests with two equivalent survivors; all older tests unchanged; owner run pending | pending commit |
| M4-B7 | 3 Dec 2026 | Marketing and referrals: partner and referral codes, campaign tracking links with UTM tags, signup source captured at registration, rewards record (payouts stay manual); #/marketing screen (SA-241 to SA-245 now Partial) | 18 new backend tests and 4 screen tests pass here on the real code, 50 break-tests with 4 equivalent survivors; all older tests unchanged; owner run pending | pending commit |
| M4-B8 | 3 Dec 2026 | Site monitoring: a check of 12 public pages every 3 hours (up or down, how fast), database read time, and a coarse browser and device report counted once a day per signed-in person; #/monitor screen (SA-276, SA-277, SA-278 now Partial; SA-272 and SA-274 stay Not started) | 16 new backend tests and 4 screen tests pass here on the real code, 48 break-tests with 9 equivalent or edge survivors; no older test changed except the marketing test slice end; owner run pending | pending commit |
| M1-B9 | 3 Dec 2026 | Global explorer (SA-161 to SA-168): totals from a nightly summary, search by exact value, masked results, reveal with reason, 20 per hour and audit, drill-down, groups, lifecycle timeline, server-side owner list, server-prepared password reset, direct activation test. 28 backend tests, 7 screen tests, 3 activation tests pass here; 129 break-tests, 101 killed, rest equivalent or fallbacks. Deployed to asia-south1 on 3 Dec 2026 (all B5 to B9 functions, deploy complete). Items stay Partial until the live checks. | pushed and deployed | pending live checks |
| M2-B9 | 5 Dec 2026 | Mark 2 Partial features: server PDF invoices (SA-049), storage hard stop in storage rules (SA-037), plan/limits/price locked against browser writes (SA-039); live checks given for SA-221, SA-222, SA-227. +16 tests (1328 expected). | Built; owner run and deploy of functions:adminInvoicePdf, storage and firestore rules pending |
