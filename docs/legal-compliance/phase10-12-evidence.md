# Mark 04 Phases 10 to 12 — command centre, public design and navigation, support operations (Batch 116, 30 Dec 2026)

| ID | What was built | Where |
|---|---|---|
| LC-034 | **Command centre** (first tab of Legal & Compliance): what is waiting for the owner, policies in force and drafts, owner acceptance coverage (schools, coaching, tuition), open data requests and complaints, enquiries open and overdue, refund queue, disputes, failed webhook events and plan starts, each tile linking to its screen. | `adminCompliance` overview, `compliance-admin.mjs` |
| LC-035 | Editor already had preview, changes, drafts, approval, publish, dated effect and rollback (Batch 111). Added: change notices (an important change shows in the Account Centre until it takes effect; can be switched off), and tests that `<script>` and other markup cannot get in (all text is plain). Emailing owners about a change is **not** built and the screen says so. | `policies.js` `policyNotices`, Account Centre |
| LC-036 | Separate roles: legal editor, legal publisher, support agent, privacy officer, finance approver. An administrator without a role list is the owner and keeps today's full access. Editors cannot publish; refunds, disputes, activations and reconciliation need the finance role; only the owner gives roles and nobody changes their own; every refusal is logged (`denied-role`). Sensitive actions keep the recent-sign-in check. | `legalRoleGate`, Permissions tab |
| LC-037 | Numbers by month (India time) for acceptances, data requests, enquiries and completed refunds, and acceptance records per institution; counts only, no student or parent details. | `adminCompliance` analytics |
| LC-038 | Same black and gold design; footer and policy tools in the site style sheet; reduced motion respected; print style (no header, footer or tools). Accessibility check clean on desktop and phone width. | `site.css` |
| LC-039 | New footer on all 11 public pages: Product, Company, Legal & policies, Contact; verified business identity, support hours, current year, a plain payment note (Razorpay, no badges or endorsements). Every policy page: contents list, search inside the policy, "Print or save as PDF", version and date (published versions), related policies, contact support and back-to-top. Existing addresses unchanged. Account Centre bill payment shows the final amount, how long it holds and the policies before Razorpay opens. | `public/site/*.html`, `site.js`, `account.mjs` |
| LC-040 | Bengali and Hindi: a translation starts from the English version in force, is published only after the owner ticks that a qualified person checked it, never asks anyone to accept again by itself, and is offered on the page (`?lang=bn` / `?lang=hi`); without a checked translation the English version is shown and the page says so. Acceptance records carry the language. **No translation exists yet.** | `policies.js`, Policies & versions › Language |
| LC-041 | The inbox already had topic filters, search, assignment, status timeline, private notes and customer emails (LC-006, verified). Unchanged. | Enquiries tab |
| LC-042 | Privacy tickets hidden from anyone without the privacy permission; payment tickets (billing, refunds) from staff without the payments permission. A privacy ticket needs an identity check (how it was checked, never by asking for an OTP or PIN), then becomes a data request once, with its 48-hour, 30-day and 90-day dates; both steps are internal notes and audited. | `support-enquiry.js` `verify`, `toPrivacy` |
| LC-043 | Support report for chosen dates in India time: received by topic and status, median and average hours to first reply and to resolution, open tickets by age; counts only, download as CSV; people see only the tickets their permission allows. | `support-enquiry.js` `report` |

Also: the Merchant separation check now shows a shared **test** key as a note ("fine for testing, change before live"); a shared live key stays a problem.

## Tests
- `tests/lc1012-compliance.test.mjs` (6) and `tests/lc1012-compliance.emulator.test.mjs` (4): pass.
- Full runs: no new failures (non-emulator 156 old; emulator only `school-finance-b2-emulator`, failing before this batch too).
- Browser: Terms page at 1280 and 390 px (contents 16 sections, search "refund" 7 hits, print hides header and footer, accessibility clean); Command centre and Permissions screens (accessibility clean).

## Not built / needs the owner
- Contact page and About page editors (Part 10, items 6 and 7): the pages stay as approved files; their business details already come from Business identity.
- Email notices to owners about a policy change.
- Bengali and Hindi translations: a qualified translator is needed; nothing is machine-translated.
- The owner-app plan payment screen (`platform.mjs`) still shows the old payment line; the Account Centre one shows the quote and policies.
