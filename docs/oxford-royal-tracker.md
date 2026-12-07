# Oxford Royal tracker

Started 7 Dec 2026. Scope: website UI only, signed-in screens only. No backend, rules, Functions or Android changes.
Status key: Pending / Audited / Redesigned / Verified. Nothing is "Verified" until it has been opened live and passed the checks in section 24 of the roadmap.

## Phase 1: audit (done 7 Dec 2026). Code scan only, nothing changed

Page counts below come from reading the code, not from a live walk-through. They are estimates until each portal is opened signed-in.

### How the signed-in screens are built today

| Area | Files | Address | Look today | Switch for "signed in" |
|---|---|---|---|---|
| Public Black & Gold site | `public/site/*.html`, `site.css`, `site.js` | `/`, `/features`, `/pricing`, `/about`, `/contact`, `/security`, `/privacy`, `/terms`, `/register` | Black & Gold | none, always public |
| School app: sign-in + Owner, Principal, Teacher, Student, Parent | `index.html`, `sign-in.mjs` (12,311 lines), `sign-in.css`, `ui.mjs` | `/app` | Black & Gold, one stylesheet for sign-in and all five roles | `body.signed-in` (set in `ui.mjs`) |
| Tuition Teacher portal | `institution.html`, `institution.mjs`, `tuition-ui.mjs`, `tuition-obsidian.css`, `obsidian-icons.mjs` | `/tuition` | Dark "Obsidian" (gold on black), scoped to `body.t-obs` | `body.t-obs` set by `obsidianOn()` |
| Coaching Centre portal | `institution.html`, `institution.mjs`, `coaching-ui.mjs`, `fees-ui.mjs`, `intelligence-ui.mjs`, `accounts-ui.mjs` | `/coaching` | Dark gold, inline CSS in `institution.html` | none, always dark |
| School public websites | `school.html`, `school.mjs` | school's own domain | each school's own theme | excluded |
| Super Admin | `admin.html`, `admin.mjs` and `*-admin.mjs` | `/admin` | excluded | excluded |

### Pages found (estimates)

| Portal | Pages found | Where |
|---|---|---|
| Tuition Teacher | 7 sections (Dashboard, Students, Batches, Fees, Attendance, Reports, Settings) plus sub-screens | `NAV.tuition` in `institution.mjs` |
| Coaching Centre | 13 sections (Dashboard, Students, Teachers, Subjects, Batches, Fees, Expenses, Attendance, Timetable, Examinations, Announcements, Reports, Settings) plus AZIZ Intelligence pages | `NAV.coaching` |
| Coaching/Tuition staff teacher | 6 sections | `NAV.teacher` |
| School Owner and Principal | about 109 shared sections in `index.html` (role rules in `sign-in.mjs`) | `index.html` |
| School Teacher | about 14 `teacher-*` sections | `index.html` |
| Student and Parent | about 24 `portal-*` sections | `index.html` |
| Total in school app | 147 sections | `index.html` |

### Things the roadmap does not know about (risks)

1. **Sign-in and the five school dashboards share one page and one stylesheet.** Oxford Royal must switch on `body.signed-in` only. `sign-in.css` also styles the sign-in box with `body:not(.signed-in)`, so those rules stay as they are.
2. **A new CSS file will not load unless it is added to `.htaccess`.** The file list in `.htaccess` is an allow-list. A forgotten entry means a 404 and an unstyled portal.
3. **Pushing to `main` publishes the front end straight away** (`.github/workflows/hostinger.yml` copies `public/` and `.htaccess`). A work branch is safe. Merging to `main` is the live release.
4. **Service worker cache.** `sw.js` caches `sign-in.css` and the app shell (`aziz-shell-v8`). The cache name must be bumped when the school app CSS changes, or users keep the old look.
5. **Fonts.** The school app loads Cormorant Garamond and Inter. Playfair Display is not loaded there. The roadmap's Noto Sans Bengali and Devanagari are not loaded anywhere. Fonts come from Google Fonts, which is a network request. Self-hosting is an option (`public/fonts` already holds a few).
6. **Dark flash.** The page background is dark by default and `#boot` shows while sign-in resolves. Oxford Royal must be set before first paint for returning users, or the portal will flash dark.
7. **Obsidian already exists for the Tuition owner** (not the staff teacher). Oxford Royal either replaces it or sits beside it. Owner decision needed.
8. **Hard-coded colours.** `sign-in.css` has dark and gold colours written directly in many rules (not only through variables), and some styles are injected by `tuition-ui.mjs`, `intelligence-ui.mjs`, `profile-studio.mjs`, `receipt.mjs` and `sign-in.mjs`. These need case-by-case checks.
9. **Print and receipts.** There are `@media print` rules in `sign-in.css` and `institution.html`. Receipts, report cards, ID cards and payslips are excluded from the redesign.
10. **Existing tests.** `tests/tuition.test.mjs`, `mobile.test.mjs`, `coaching.test.mjs` and `institution.test.mjs` read these files and must keep passing.

### Not done in Phase 1 (needs the owner)

- **Baseline screenshots of signed-in screens.** They need a signed-in session for each role. Only the public pages can be captured without one.
- **Git status check.** Branch and uncommitted work to be confirmed by the owner (command given in chat).

## Proposed Phase 2 approach

- One new file `public/oxford-royal.css`. Every rule starts with `[data-theme="oxford-royal"]`.
- A tiny script (in `ui.mjs` and `institution.mjs`) sets `data-theme` on the `<html>` element only when signed in, and removes it on sign-out.
- Add the new file to `.htaccess`, bump `sw.js` cache, bump the `?v=` tags.
- Tokens exactly as in the roadmap, page 4.

## Portal tracker

| # | Portal | Pages found | Redesigned | Verified | Status |
|---|---|---|---|---|---|
| 3 | Tuition Teacher | 7 + sub-screens | 0 | 0 | Pending |
| 4 | Coaching Centre | 13 + sub-screens | 0 | 0 | Pending |
| 5 | School Owner | est. 109 shared | 0 | 0 | Pending |
| 6 | Principal | shares Owner sections | 0 | 0 | Pending |
| 7 | School Teacher | est. 14 | 0 | 0 | Pending |
| 8 | Student | est. 24 shared with Parent | 0 | 0 | Pending |
| 9 | Parent | est. 24 shared with Student | 0 | 0 | Pending |
