# Phase 0 audit: AZIZ Super Admin 2.0

Date: 2 Dec 2026. Scope: read-only. Nothing in production, Firebase or the database was changed. The only files added are in `docs/`.

## 1. What exists today

**Repository.** GitHub `immaziz24/AZIZ-School-Management-System`. Working branch `main` at commit `aae858d`. A second branch, `feature/tuition-coaching`, is also configured. Whether `aae858d` has been pushed could not be seen from the files read.

**Frontend (Hostinger).** Plain JavaScript modules in `public/`, no build step. The GitHub Action `.github/workflows/hostinger.yml` copies only `public/` and `.htaccess` to a `hostinger-production` branch on every push to `main`. Hostinger then publishes that branch.

**Backend (Firebase project `aziz-school-management-system`, region asia-south1).** One Cloud Functions file, `functions/index.js` (5,047 lines, 165 exported functions, Node 22). `firestore.rules` (3,462 lines) and `storage.rules`. Functions and rules are deployed by hand from the owner's PC (`firebase deploy`, and `publish-rules.mjs` as a workaround for a CLI 409 error). There is no staging project.

**Two tenant families.**
- **Schools**: Firestore `schools/{schoolId}/...`, read directly by browsers under the security rules.
- **Tuition teachers and coaching centres**: Firestore `institutions/{tenantId}/...`. **No browser rule exists for this collection**, so browsers are denied by default and everything goes through Cloud Functions (`tuition*`, `coaching*`, `institution*`, via the `institutionApi` gateway). Tested in `institution.rules.test.mjs`.

**Super Admin app.** `public/admin.html` + `admin.mjs` (2,385 lines) + `institutions-admin.mjs`. It has 23 screens: dashboard, schools, owners, plans, billing, analytics, notifications, trials, domains, themes, features, storage, infrastructure, backups, support, incidents, staff, audit, reports, settings, insights, security and institutions.

**Access model.**
- `platformAdmins/{uid}` is a flat list created only in the Firebase console. There are no sub-roles for platform admins.
- Internal staff (`platformStaff`) have roles with permissions (support, finance, auditor, operations), created only by accepting an invitation.
- To read a school's records, the admin needs a short access pass (`platformGrants`): 60 minutes for ordinary records, 15 for sensitive ones. A pass cannot be created without an audit entry. `platformAudit` is append-only in the rules.
- Sensitive passes require a recent second factor only when `platformConfig/security.requireMfa` is on.

**Tests.** `tests/run-tests.cmd` runs 88 test files in the Firestore emulator. Last full run: **739 pass, 0 fail**.

## 2. Security risks, ranked

1. **No server-side MFA or recent-login check.** Not one Cloud Function checks `sign_in_second_factor` or `auth_time`. Every `admin*` function only asks "is this uid in `platformAdmins`?". The MFA check exists only inside the Firestore rules for sensitive access passes, and only when the switch is on. The handbook requires recent MFA for sensitive actions. Affects SA-021, 096, 144, 170 and every later admin action.
2. **Feature entitlements are advisory.** The Super Admin screen computes which features a school may use in the browser and saves the result. Nothing on the server blocks a school from using a feature it is not entitled to. Only student, staff and storage-record limits are enforced. Affects SA-038, 074 to 080.
3. **Cloud Storage uploads are not quota-limited.** `storage.rules` checks file type and size only. The plan storage limit is applied to Firestore records, not to files. Affects SA-083, 085.
4. **Exports are made in the browser.** CSV and print-to-PDF are built from data already loaded in the page, with no server check of scope and no audit record. Affects SA-127 to 132.
5. **Invoices that are never made overdue.** `billSchool` returns immediately unless the plan has `autoBilling = true`, so an invoice created by hand stays "due" forever. This is the likely cause of the 5 November invoice still showing as due on 2 December. **I have not read the production record, so this is a hypothesis, not a confirmed cause.**
6. **Mixed money units.** Plans, invoices and school billing use whole rupees. The new registration quotes use paise. The handbook requires integer minor units everywhere. Needs a backward-compatible migration, not a rewrite.
7. **App Check is switched off** (`APP_CHECK_SITE_KEY` is empty in `public/firebase-client.mjs`).
8. **Release process.** No staging environment, manual deploy of functions and rules, no lint, typecheck or build commands (there is no root `package.json`), and `AZIZ-frontend-release.zip` sits in the repository root. Whether it is tracked by git was not checked.
9. **Old domain.** `azizschoolmanagement.plateria.in` is still in the canonical and social tags of at least the About, Features, Pricing and Privacy pages, in the domain instructions text in `platform.mjs`, and in one test.

**Checked and clean:** the secrets scan of the functions, rules, scripts and pages found no private keys or live payment keys. The one match is the Firebase web API key in `firebase-client.mjs`, which is public by design.

## 3. Scalability problems found

- `loadSchools()` in `admin.mjs` reads every school, then 3 more documents per school, in the browser, every time the dashboard or school list opens. The handbook says to avoid scanning every tenant on dashboard load.
- The dashboard counts schools only. Tuition and coaching accounts, which live in a different collection, are not in any headline number. This matches the screenshot finding.
- `adminInstitutionList` reads up to 2,000 institutions in one call.

## 4. Duplicate or overlapping features

See the list in `super-admin-tracker.md`. Eight groups of IDs describe the same capability (for example SA-017 and SA-060 subdomains, SA-007 and SA-051 MRR). They share one implementation and are tracked at each ID.

## 5. Missing integrations

- **Payment gateway** (SA-047): not wired. Needs a verified Razorpay account, sandbox keys stored as server secrets and a webhook. Owner decision needed.
- **SMS and WhatsApp** (SA-282, 283): no provider chosen.
- **Email**: a test-email function exists. The provider setup was not verified.
- **Google Cloud monitoring**: the usage job needs the `roles/monitoring.viewer` role. Production status unknown.
- **Billing export** to BigQuery (SA-258): not configured.
- **DNS and TLS** (SA-061 to 064): status fields only. Certificates are issued outside the app.
- **Identity Platform with TOTP** (SA-096): the enrolment screen exists. Whether TOTP is enabled in the console was not checked.

## 6. Not checked in this audit (needs the owner or a later step)

- The live Firebase console: current value of `requireMfa`, IAM roles, TOTP setting, deployed function versions.
- Production data: the November invoice, real tenant counts.
- Hostinger and DNS settings.
- Whether `aae858d` is pushed.
- Chrome Android and Safari iOS testing of the Super Admin screens. Only the public website was tested at 15 widths (batch M1).

## 7. Migration plan (backward compatible, no data deleted)

1. Add new code paths next to the old ones. Keep every old route, function and collection.
2. New aggregate documents (for example a `platformDirectory` read model) are filled by a server job from the existing `schools` and `institutions`, so nothing existing is rewritten.
3. Money: add minor-unit fields next to the rupee fields, read both, write both, switch readers last. Back up before any migration and ask for approval first.
4. Server-side MFA starts as a **no-op while `requireMfa` is off**, so the owner cannot be locked out. It only takes effect once the switch is turned on after TOTP enrolment.
5. Each deploy: tests first, then only the changed functions, then `institutionApi` last, with owner approval.

## 8. Mark 1 plan (dependency order, one batch at a time)

Mark 1 has 60 features. Current: 16 verified, 25 partial, 17 not started, 2 unverified.

| Batch | Foundation | Features | Gate evidence |
|---|---|---|---|
| M1-B1 | FND-AUTH: one server helper for platform-admin checks with recent-MFA parity, audit-before-read, and tests for denied calls | SA-096, 021, 170, 144 | Unauthenticated, non-admin, stale-login and MFA-missing calls refused |
| M1-B2 | FND-TENANT: typed directory read model for schools, tuition and coaching, paginated | SA-151, 152, 012, 013, 169, 153 | Two synthetic tenants isolated; pagination test |
| M1-B3 | Dashboard on the directory aggregates, tuition and coaching included | SA-001 to 010 | Figures match seeded data; responsive at 320 to 1440 |
| M1-B4 | Owner and account gaps | SA-025, 027, 028, 030 | Ownership transfer revokes prior access |
| M1-B5 | Institution 360 extras | SA-154 to 160 | Bulk action on synthetic tenants only |
| M1-B6 | Data explorer, masked and paginated | SA-161 to 168 | Scope and grant checks, audited reads |
| M1-B7 | Privacy workflows | SA-261 to 265 | Request lifecycle tests |
| M1-B8 | Security detection | SA-097, 101 | Failed-login and suspicious-activity tests |

Mark 1 gate (from the handbook): two test tenants isolated; admin access and grants verified; directory and core dashboard responsive.

## 9. Decisions needed from the owner

1. Is `requireMfa` currently on in production, and is an authenticator app enrolled on your admin account? (Decides whether B1 can go live safely.)
2. Payment gateway: Razorpay, or keep recording payments by hand for now?
3. May the 5 November invoice be inspected in production (read-only) to confirm the overdue cause?
