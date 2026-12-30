# Mark 05 · Phases 13 to 15: evidence (Batch 117, 30 Dec 2026)

Nothing here is counted as verified until its live check is done. Only synthetic records are used; no real card, OTP, UPI PIN or password is entered by Claude.

## Phase 13 · Security and payment QA

| Task | What was checked | Result |
|---|---|---|
| LC-044 | `tests/lc13-security.emulator.test.mjs` on the real `firestore.rules`: 21 server-only records (policy drafts, versions, pointers, acceptances, notices, quotes, plan and fee orders, refunds, disputes, webhook log, activations, invoice snapshots, payment keys, support enquiries, privacy requests, private configuration) refused for read and write to anonymous visitors, a school owner, platform staff and the platform administrator | 5 of 5 pass |
| LC-044 | Cross-school reads and writes; making oneself an administrator; changing one's own legal roles or staff permissions; rewriting payment history; deleting a paid invoice; rewriting an invoice; changing or deleting the audit log | all refused |
| LC-044 | `tests/lc13-secrets.test.mjs`: every website file scanned for live Razorpay key ids, private keys, service-account keys, key secrets, Resend keys and webhook secrets (the Firebase web key is public by design and allowed only in the Firebase setup) | pass |
| LC-045 | `tests/lc13-payments.emulator.test.mjs` with the real webhook endpoint and a test-only secret: success, replayed event, same payment under a new event, failed payment, wrong amount, fee payment sent to the AZIZ webhook, forged signature, authorized then captured by the sweep, webhook after the sweep, partial refund pending then processed by webhook, full refund of the rest, nothing left to refund, Razorpay's own cap, retry after a time-out reuses the refund already made | 3 of 3 pass |
| LC-046 | Sweep after a missed webhook (above); replays done once; restore never removes newer records (`backup.test.mjs` SA-107); rollback steps in `RELEASE.md` | tested locally; live rehearsal open |

Still to do live: the owner runs the Test Mode card matrix in `RELEASE.md` §3 himself.

## Phase 14 · Experience QA

`scripts/lc14-site-check.mjs` opens the 11 public pages at 360, 390, 768, 1024 and 1440 px with reduced motion on (55 page views): sideways scrolling, a long Bengali paragraph, axe WCAG 2 A/AA (contrast included), 25 Tab stops each with a visible focus ring, reduced motion, script errors, every internal link, title, description and canonical address. Results: `phase14-site-check.json`.

First run: 37 problems. Fixed in Batch 117:
1. Footer pushed every page 37 px sideways at 1024 px → footer columns may now shrink and long words wrap.
2. Contact form fields had no focus ring → ring added.
3. Pricing: selected billing cycle failed contrast → it now has its own gold background.
4. Pricing: link inside text not underlined → links inside text are underlined.
5. Features: role tabs used a tab list without tab roles → now a group of buttons that say which one is pressed.
6. Features: the wide comparison table could not be reached by keyboard → it is now a focusable, named region.

Second run: **0 problems**.

LC-048: `robots.txt` now keeps /admin, /account, /institution, /teacher, /pay, /verify, /track and /timetable out of search engines; the sign-in app page (`index.html`) is now `noindex`. Test `lc13-secrets` checks robots, sitemap, noindex and the SEO tags.

LC-049: non-emulator suite 1,955 pass, 156 old failures, none new; emulator suite 2,689 pass, only the known old `school-finance-b2` failure. Live role checks need the owner's sign-ins. Android is blocked (no Android project).

## Phase 15 · Release and handover

- LC-050: `APPROVAL-PACK.md`. Every decision has an owner tick box; Claude ticked none.
- LC-051: blocked: there is no staging project, so every deploy goes to production after the owner's OK. `RELEASE.md` has the deploy order, the smoke test (`node scripts/lc15-smoke.mjs`) and the rollback.
- LC-052: `HANDOVER.md`.

## Live check, 30 Dec 2026 (after the Batch 116 and 117 deploy)
1. `node scripts/lc15-smoke.mjs` on the owner's computer: all checks passed.
2. Super Admin → Legal → Command centre: opens; 12 count tiles; "Waiting for you" lists 4 items (Terms waiting for a lawyer and your publish, 1 open item in the data agreement, retention approval, live payments not approved).
3. Permissions: the owner is shown with every role; no support staff yet.
4. Enquiries → Show report: 2 received, 2 open (3 to 7 days old), counts only.
5. Public pages: all 11 at 360 and 1024 px with no sideways scrolling; Terms has 16 contents links, search for "refund" finds 7, Print or save as PDF is present; footer year 2026; Features role buttons report which one is pressed; the comparison table can be reached by keyboard.
