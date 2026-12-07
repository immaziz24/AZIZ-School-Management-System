# Oxford Royal, Phase 1 evidence (7 Dec 2026)

Source: the repository at `feature/oxford-royal-authenticated-theme`, plus read-only live checks. No code outside the Oxford files was changed.

## OR-001, OR-014: routes by role
| Role | Entry | Pages / modules | How counted |
|---|---|---|---|
| Tuition Teacher | /tuition | 7: Dashboard, Students, Batches, Fees, Attendance, Reports, Settings | `NAV.tuition` in institution.mjs; walked live |
| Coaching Centre | /coaching | 13: Dashboard, Students, Teachers, Subjects, Batches, Fees, Expenses, Attendance, Timetable, Examinations, Announcements, Reports, Settings | `NAV.coaching`; walked live earlier |
| Coaching staff teacher | /coaching | 6: Dashboard, Batches, Attendance, Timetable, Examinations, Announcements | `NAV.teacher`; code only |
| School Owner | /app | 104 module ids in 8 groups (102 tiles shown live) | `OWNER_CATS` in ui.mjs; walked live |
| School Principal | /app | Same shell and module list as Owner, limited by Principal access; account does not exist yet | code only |
| School Teacher | /app | 18 modules in 3 groups (Teaching, My work, School) | `TEACHER_CATS`; code only (owner skipped the live walk) |
| Student | /app | 16 tiles live; 23 portal ids shared with Parent | `PORTAL_CATS`; walked live |
| Parent | /app | 21 tiles live | `PORTAL_CATS`; walked live |

index.html holds 147 `<section>` modules. 142 are in a category list. The other 5 are containers or setup screens: owner-dashboard, teacher-dashboard, portal-dashboard, departments, platform-section.

## OR-002: excluded areas
Public site, /app and /admin sign-in, Super Admin (/admin), school public sites (/school and school domains), printables and receipts, AZIZ One Android repo. tests/oxford.test.mjs checks that none of those files mention Oxford.

## OR-003: sign-in lifecycle
School app: `refreshShell` in ui.mjs sets `body.signed-in` and calls `oxfordOn(signedIn,'school')`. Tuition and Coaching: `onAuthStateChanged` path in institution.mjs calls `oxfordOn(true, type)` after sign-in and `oxfordOn(false)` on the sign-in panel. Logic is unit-tested. A live end-to-end run needs the branch deployed or `?oxford=1`, so this stays Partial.

## OR-004: styles inventory
| File | Size | Colour values | Variables | Dark hex values |
|---|---|---|---|---|
| sign-in.css | 23.4 KB | 149 | 11 | 34 |
| tuition-obsidian.css | 44.8 KB | 147 | 70 | 39 |
| oxford-royal.css | before this change 12.4 KB | 42 | 39 | 5 |
Hard-coded dark surfaces in tuition-obsidian.css (header, brand, sidebar, metric cards, quick actions, tables, profile studio, receipt actions) are all overridden under `[data-theme="oxford-royal"] body.t-obs`. Receipt paper stays white as before.

## OR-005: shared layouts and overlay mount points
- institution.html shell: `header.bar`, `nav.side` drawer, `.layout`, `main`; overlay `.ovl` with `.drawer`; `.receipt-sheet` for receipts.
- index.html: dashboards (`owner-dashboard`, `teacher-dashboard`, `portal-dashboard`) hold `.mod` sections.
- Dialog or drawer code sites: academic-ui.mjs (`.ovl`, `.drawer`, dialog), profile-studio.mjs (3), fees-ui.mjs, accounts-ui.mjs, receipt.mjs, sign-in.mjs.

## OR-006: 158 school features
The numbered list of 158 features is not in the repository. Only 36 feature numbers appear in code comments. The module-to-group map above is complete (142 of 147 sections), but mapping the 158 numbers needs the owner's feature list. Status: Blocked until that list is supplied.

## OR-007: plan behaviour
- Free accounts: Tuition has 20 features, 25 active students, 10 batches, 10 MB storage. Coaching has 30 features, 150 active students, 20 batches, 5 extra teachers, 50 MB (functions/index.js `FREE_PLANS`).
- School feature switches in Firestore `featureCatalogue`: finance, library, portal, premium-themes, transport, website. All "live", rollout 100, no plan or role restriction set.
- Starter, Elite and Growth feature rules come from each school's billing plan and per-school overrides on the server; they are not written in the front end, and the Oxford theme does not read or change them. A plan-by-plan table needs the owner's plan sheet. Status: Partial.

## OR-008: Tuition and Coaching workflows and exports
Tuition: students, batches, fees with receipts, attendance, reports (see docs/oxford-route-matrix.md). Coaching adds teachers (profile card PNG and PDF export), subjects, expenses, timetable, examinations, announcements. Receipts, cards and PDFs are produced by receipt.mjs, teacher-card.mjs, coaching-ui.mjs and intelligence-export.mjs; the theme does not touch them.

## OR-012, OR-013
Commands: `tests\run-tests.cmd` (1477 pass, 0 fail at the Phase 2 gate); publishing is the `hostinger.yml` action on push to `main`; there is no build step. Firebase rules, Functions, Storage rules and the Android repo are unchanged, and tests/oxford.test.mjs checks the rules files.

## OR-009, OR-010, OR-015: still open
Image screenshots cannot be saved from the browser tool into the repo. The public computed-style baseline is in docs/oxford-baseline-public.json. The owner must approve the baseline and the list of blockers (OR-006, plan sheet, image baselines).
