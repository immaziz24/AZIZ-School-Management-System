# Legal & Compliance handover (Marks 01 to 05, LC-001 to LC-052)

## Where things are
| Area | Server | Screen | Tests |
|---|---|---|---|
| Business identity, enquiries, support desk | `functions/support-enquiry.js`, `index.js` | Super Admin → Legal → Enquiries | `legal-business`, `support-enquiry`, `lc1012*` |
| Privacy, data requests, retention | `functions/index.js` (privacy requests, retention job) | Legal → Data requests, Retention | `lc04-privacy.emulator` |
| Policies, versions, acceptances, translations, notices | `functions/policies.js`, `policy-drafts.js` | Legal → Policies & versions, Acceptance records | `lc0506*` |
| Refunds, disputes, quotes, webhooks, reconciliation, activation, invoices | `functions/commerce.js`, `refunds.js`, `plan-pay.js` | Money → Payments and delivery checks | `lc0709*`, `lc13-payments*` |
| Command centre, permissions, analytics | `functions/compliance.js` | Legal → Command centre, Permissions | `lc1012*` |
| Public site, footer, policy tools | `public/site/*` | the website | `mobile`, `lc13-secrets`, `scripts/lc14-site-check.mjs` |
| Rules isolation | `firestore.rules` | — | `lc13-security.emulator` |

## Rules that must stay
1. AZIZ never holds school fee money; fee payments go to each school's own Razorpay account.
2. No OTP, CVV, UPI PIN, card number or password is ever asked for or stored.
3. Nobody but the owner gets backup, billing, people and roles, role permissions, payment keys or legal roles.
4. Students never see fees or payroll; parents see only their own child.
5. Policies publish only with the owner's tick; versions are never changed or deleted.
6. Payment history and paid invoices are never rewritten or deleted.
7. Functions are always deployed by name.

## Open items (ranked)
1. Lawyer review, then owner publishes the policies.
2. Live checks of Marks 04 and 05 after deploy.
3. Test Mode card matrix by the owner.
4. ABCD's own Razorpay account; webhook events.
5. Retention approval.
6. Live payments approval.
7. Android app (no project yet) and a staging project (none yet).
