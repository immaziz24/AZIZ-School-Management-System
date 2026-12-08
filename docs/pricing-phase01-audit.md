# Pricing roadmap, Phase 01: existing system audit

Date: 8 Dec 2026. Read-only: no live data, rules, functions or website changed.
Source: AZIZ Pricing Phase Feature Implementation Roadmap, version 1.0 (PRC001 to PRC100).

| ID | Status | Evidence |
|---|---|---|
| PRC001 | Verified | Branch `feat/aziz-one-mark1`. `.github/workflows/hostinger.yml`: a push to `main` copies `.htaccess` and `public/` to `hostinger-production`. Functions and rules are deployed by hand |
| PRC002 | Verified | `/pricing` and `/register` are `public/site/*.html` (`.htaccess`). Prices on `/pricing` are typed into the page, not read from plans. School registration: `platform.mjs` self-service trial and `onboarding.mjs` (Super Admin) |
| PRC003 | Verified | `admin.mjs` Plans and pricing (create, edit, price history); `plans2-admin.mjs` Plan tools (change, trials, limits, feature access); branch adds `plan-terms-admin.mjs` |
| PRC004 | Verified | `plans`, `planHistory`, `schools/{id}/billing`, `invoices`, `entitlements`, `storageAddons`, `featureCatalogue`, `platformConfig`. Plan, billing and quote functions in `functions/index.js`, `autopay.js`, `storagebill.js`. Rules are close to the size limit, so new collections are functions only |
| PRC005 | Verified | The code held no list of the 158 IDs. `docs/feature-registry-158.csv` (copied from tracker v11) is now the one list. Names only |
| PRC006 | Verified | Live: 0 plans. Live `featureCatalogue`: 6 areas, none limited to a plan. The app hides only website, finance, library, transport (by section) and premium themes. The `portal` entry is not enforced |
| PRC007 | Verified | Nightly invoices, overdue marking and suspension after grace days; GST settings; credit and debit notes; invoice PDF; revenue analytics. Razorpay renewal code exists but is not set up. No payment is taken |
| PRC008 | Verified | Onboarding drafts and launch checklist; support tickets with priority and an SLA view; storage is the only add-on that is billed |
| PRC009 | Verified | See below |
| PRC010 | Verified | Owner approved on 8 Dec 2026 |

## Gaps, most important first

1. The live `/pricing` page shows sample plans (Basic Rs 4,999, Standard Rs 9,999, Premium Rs 19,999), a sample address, email and phone number.
2. Automatic invoices charge `monthlyPrice` x months. Quarterly and yearly offer prices are not used. A yearly registration stores yearly/12, so Light yearly would invoice Rs 9,996 (12 months) in place of Rs 9,999, or Rs 833 a month if the cycle is not set.
3. No half-yearly cycle. Registration offers monthly and yearly only; billing accepts 1, 3 or 12 months.
4. Plans do not limit features, and Light cannot block student and parent logins.
5. No draft, preview or effective date for price changes. Plan details boxes save at once and billing does not read them.
6. Renewal reminder is a single notice (1 to 30 days before, default 7), not 30, 7 and 1.
7. The welcome message links to `azizschoolmanagement.plateria.in/app`, not the main domain. Owner to confirm that address.

## Dependencies

Payment gateway account (PRC071, 073). SMS or WhatsApp provider (PRC067). Owner decisions: GST, cycle prices, limits, support hours, grace, refunds, upgrade and downgrade rules.

## Test environment and rollback

Tests run on the local Firestore emulator (`tests/run-tests.cmd`). The staging Firebase project has no database. Rollback: revert the merge on `main` for the website; redeploy the earlier commit for functions; new plans start switched off; the database has daily backups (7 days).

## Existing school data

Contracted prices live in each school's `billing/main`, so editing a plan does not change them until a plan change is made.
