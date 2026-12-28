# PDF 05 Super Admin integration — SA-M01 audit (Phase SA-01, ACC116–ACC120) and registry integration (Phase SA-02, ACC121–ACC125)

Batch 85, 28 December 2026. Status: **Implemented, waiting for the owner's acceptance of this audit** (PDF 05 asks for this before SA-02 is used and before SA-M02 starts). Nothing in this batch changes what any school, staff member or customer can open, and no plan, price, role or school record was changed.

The evidence is generated from the code, not typed in:

- `node scripts/sa01-audit.mjs --write` produces `sa01-inventory.md` (every function and its check, plus the counts) and `sa01-crosswalk.md` (the ACC-to-SA cross-reference).
- The live facts below were **read only** with the Firebase tools: plan documents, plus the plan name and status of each school. Only counts and plan names were read, no personal data.

## ACC116 — Repository and deployment map

| Area | Where | Notes |
|---|---|---|
| Super Admin web | `public/admin.html`, `public/admin.mjs` (router), `public/admin-nav.mjs` (14 areas), 55 `*-admin.mjs` screens | 72 page addresses (`#/…`), listed in `sa01-inventory.md` |
| Plans and pricing | `plan-hub-admin.mjs`, `functions/plancfg.js` (draft, preview, publish to `plans/{id}` + `planHistory`), `featuremgr.js` (Feature Manager: **draft only**), `custom-plans.js`, `school-price.js`, `trial-settings.js`, `gst-api.js`, `addons.js`, `pricingrev.js` | Publishing never rewrites a school's billing or an issued invoice |
| Feature lists | `functions/acc-registry.json` (171 screens: the permission registry, used by the rules and server checks), `functions/plan-registry-v2.json` + `plan-features.json` (the 158 commercial features on the plan cards), `docs/feature-registry-158.csv` | Two different units: screens and commercial features. They are never added together |
| Entitlement engines | `acc-registry.js` + `plan-gate.js` (**live**: used by role permissions, fees, files and mirrored in `firestore.rules`); `entitlement.js` (Phase 08 guard, **shadow mode**: logs only, because `platformConfig/entitlementMode` does not exist live); `entitlements.js` (four-plan engine, used by `school-entitlement.js` for the family-portal check) | PDF 05 asks for one evaluator. SA-02 adds `acc-evaluator.js`, which reuses the live rules. The other two are merged in SA-M02, one caller at a time |
| Platform identity | `platformAdmins/{uid}` (founder; `requireAdmin`, `requirePlatformAdmin`, and a recent second factor when `sensitive`); `platformStaff/{uid}` {status, perms: support / finance / audit / ops} (rules `staffCan`, server `rpWho`) | Live: **0 staff members** |
| Audit | `platformAudit` (Super Admin actions), `schools/*/auditLog` (school actions, including permission saves) | |
| Server | `functions/index.js` plus 99 modules: **626 exported functions** | Each one's check is listed in `sa01-inventory.md` |
| Deploy | GitHub `main` → Hostinger (website); Firebase Functions deployed by name | **No staging project** (tests run on the Firestore emulator). **No Android source in this repository** |

## ACC117 — Crosswalk with the 300-feature Super Admin roadmap

`sa01-crosswalk.md` maps every item ACC116–ACC165 to the Super Admin IDs PDF 05 gives. It references 33 distinct SA IDs, and every one exists in `docs/super-admin-tracker.csv` (still 300 features; none added or renumbered).

The tracker marks 30 of them "Verified completed" and 3 "Partially completed":

- SA-037 Storage limits;
- SA-039 Plan changes;
- SA-267 Sensitive data masking.

As PDF 05 says, these statuses come from earlier work and are treated as unverified until live evidence is supplied.

Most of what PDF 05 describes already exists in some form and will be **extended, not rebuilt**:

- feature catalogue (SA-073), plan mapping (SA-074), school overrides (SA-075);
- global switches, beta and rollout (SA-076–078);
- staff roles (SA-139–142), audit (SA-099–101), governance (SA-266–270).

## ACC118 — Counts by plan

| Role | PDF 05 baseline | Registry today |
|---|---|---|
| Owner | 29 / 36 / 82 / 113 | 29 / 36 / 82 / 113 ✓ |
| Teacher | 5 / 10 / 19 / 20 | 5 / 10 / 19 / 20 ✓ |
| Student | 0 / 9 / 15 / 16 | 0 / 9 / 15 / 16 ✓ |
| Parent | 0 / 10 / 20 / 22 | 0 / 10 / 20 / 22 ✓ |
| Principal | at most 29 / 36 / 82 / 113 | 25 / 32 / 78 / 109 ✓ |

- **Principal:** 4 owner-only screens are left out on every plan: Principal access, Data Backup, Plan billing and support, People and roles. Role permissions is the fifth owner-only entry, but it is always open, so it is not in the plan counts.
- **113 vs 115:** settled in the PDF 01 audit (`phase01-audit.md`). The 115 was 111 tiles plus 4 always-open tiles; it is now 117 with Role permissions. The plan cards keep 82 and 113 because the two print sheets are counted.
- **Not counted in any plan number:**
  - always-open school screens: Teacher, Principal and staff, and Parent profiles; Fee settings and receipts; Role permissions; Account and security;
  - always-on family entries: Profile and ID card;
  - two family entries on every plan: Live Classes and Where is the bus?
- **Coaching:** its 7 menus and 2 individual controls (full student profile, add notes) are separate and use the coaching entitlement model, never school plan labels.
- **The 158 commercial features** (45 / 70 / 136 / 158 by plan) are a different unit and are never compared with screen counts.

**No discrepancy was found, so nothing needs your approval before migration.**

## ACC119 — Commercial and institution state (live, read only)

**Plans** (whole rupees, as stored):

| Plan | Monthly | Quarterly | Half-yearly | Yearly | Setup | Students | Staff |
|---|---|---|---|---|---|---|---|
| AZIZ Light | 999 | 2,899 | 5,399 | 9,999 | 3,999 | 150 | 15 |
| Starter | 1,999 | 5,799 | 10,799 | 19,999 | 8,999 | 300 | 30 |
| Elite | 2,499 | 7,249 | 13,499 | 24,999 | 19,999 | 750 | 75 |
| Growth | 3,999 | 11,599 | 21,599 | 39,999 | 49,999 | 1,500 | 150 |

These match PDF 05's starting prices. GST is in `platformConfig/gst` (draft, publish and history in `gst-api.js`). Storage and student add-ons are in `addons.js`, and per-school special prices are in `school-price.js`.

**Schools:** 4.

- 1 on an older plan with no plan lock: ABCD, on "standard".
- 1 on Growth: the AZIZ demo school.
- 1 on a free trial: Kalam Scholars.
- 1 with no billing record: the second demo school, which means no restriction.

**Tuition and coaching:** 6 accounts (5 tuition, 1 coaching), on their own institution entitlements (SA-178 and SA-189 overrides).

**Existing override mechanisms:**

- feature overrides per school (`entitlements`, SA-075);
- institution limits and features (`adminInstitutionSetLimits` / `SetFeatures`);
- custom plans "based on" a tier;
- special school prices;
- trial lengths.

**Money is kept apart:** platform revenue (AZIZ invoices) is separate from each school's own fee and salary records, which the Super Admin does not administer.

## ACC120 — Authorisation and risk

`sa01-inventory.md` lists all 626 functions. Every function named `admin…` starts with the founder-or-staff check (`requireAdmin`, `requirePlatformAdmin` or `rpWho`), either directly or passed into its module. Every callable has a check, a deliberately public answer or a link token:

- **Public:** `publicPlans`, `institutionPlanSummary`, sign-in steps.
- **Link token:** `tuitionReceiptVerify`, `scheduleShared`.

The only functions without a user check are 39 scheduled jobs, 11 database triggers and `razorpayWebhook`, which verifies Razorpay's signature.

**Findings (reported, not changed in this batch):**

1. **`adminMigrationApply` is defined twice** in `functions/index.js` (lines 5581 and 9110). The later one, the migration module, is what runs. The earlier one asked for a **recent second factor** (`sensitive: true`), but the one that runs does not. Proposed fix (SA-07/SA-08): remove the dead copy and pass `sensitive: true` to the migration module's admin check.
2. **`teacherWorkspaceOpen` is defined twice** (lines 2873 and 9163). The later one, the membership module, runs. Proposed fix: remove the dead copy after checking nothing calls the old behaviour.
3. **Three entitlement engines** (see ACC116). Only one is live; one is in shadow mode. PDF 05 wants a single evaluator. SA-02 adds it without changing live checks, and SA-M02 moves callers onto it.
4. **A reason is required on Super Admin access changes:** `accessReason` needs at least 10 characters on the staff and owner status changes. This conflicts with your rule of no reason box for your own actions. Proposed: in SA-07, make it optional for the founder and keep it required for staff.
5. **Founder second factor:** it is enforced only when `platformConfig/security.requireMfa` is on. PDF 05 wants recent sign-in for publishing and other risky actions. Proposed: in SA-03, publishing requires a recent sign-in, even without the setting.

**Denial tests in place:** `tests/acc*.emulator.test.mjs` (tenant, role and plan) and `tests/sa01-02.test.mjs`.

**Still to write (SA-08):**

- forged institution, role and action;
- a revoked staff member;
- a cross-tenant support grant;
- duplicate requests.

## SA-02 — what was built (ACC121–ACC125)

1. **ACC121 `functions/acc-catalogue.js` `catalogue()`:** every registry ID with its minimum plan, model (plan-controlled, always open or coaching), roles, actions, owner-only actions, prerequisites ("part of"), sensitivity (financial, health, biometric, personal, security), aliases and the system routes that are never a commercial switch. Totals are counted, never typed. Unknown names are refused.
2. **ACC122 `contract()`, `parseContract()`, `offered()`:** a versioned policy snapshot (`aziz-acc-policy` schema 1, revision 0 = the registry as audited), separate from drafts. A newer schema, a missing field or an unknown plan opens nothing, and an unknown role value becomes "off". The website copy is `public/acc-contract.mjs`; a test proves it gives the server's answer for every feature, role and plan.
3. **ACC123 `validateDraft()` and `impact()`:** a proposed change is refused, with the feature and reason, if any of these is true:
   - it opens a family portal on Light;
   - it gives an owner-only screen away;
   - it takes a screen from the owner;
   - it locks an always-open screen, or plan-locks coaching;
   - it names an unknown plan, feature or role;
   - it changes any field other than the plan and the roles (so never a price);
   - it puts a prerequisite on a higher plan, or creates a loop.

   PDF 05's example (Homework from Starter to Elite) moves only that feature: Starter owner 36 → 35, principal 32 → 31, teachers unchanged.
4. **ACC124 `functions/acc-evaluator.js` `decide()`:** one decision in PDF 05's order:
   1. global state;
   2. plan or approved exception (on server time);
   3. eligibility;
   4. the owner's Role permissions;
   5. resource scope.

   It reuses `acc-registry` and `plan-gate` rather than copying them. The 30 shared cases in `acc-decision-fixtures.json` all pass; they cover Light family denial, Starter fee view but no online pay, the 30-day Live Classes exception and its expiry, the global disable, maintenance, beta cohort, scope and coaching isolation. **Live requests still use the existing checks**: this is the single decision the Super Admin screens and the next phases build on.
5. **ACC125 Super Admin → Plans and pricing → Feature catalogue (`#/acccatalogue`):**
   - counts of all, plan-controlled, always-open, coaching, owner-only and actions, kept separate;
   - registry health: version, baseline check, the 30 decision checks, unmapped entries;
   - counts by plan and role;
   - a searchable list with filters (where, plan, role, sensitivity, protected);
   - "Check a plan change": validate and show the counts before and after, with **nothing saved**.

   Server function `adminAccCatalogue`: the founder, or staff with the ops or audit permission. It writes nothing.

## Rollback

There's no data to undo. To remove the screen, push the previous `public/` files. To remove the server function, delete `adminAccCatalogue`: `firebase functions:delete adminAccCatalogue --region asia-south1`.

## Owner decisions needed before SA-M02

1. **Accept this audit.** PDF 05 asks for this before SA-02 is used and SA-M02 starts.
2. **Findings 1 and 2:** may I remove the two dead duplicate functions and require a recent second factor for migration apply, in SA-M04?
3. **Finding 4:** no reason box for you, required for staff. Confirm.
4. **Publishing (SA-03):** should it require a recent sign-in with your authenticator app, every time?
