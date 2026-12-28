# Access Control Centre — Mark 01, Phase 01: codebase and feature audit (ACC001–ACC006)

Requirements baseline: *AZIZ ACC Core Engine and Security, PDF 01, V1.0 (28 Dec 2026)*. Read-only audit: no app behaviour, rule, function or data was changed.

**ID clash:** `docs/ACC-register.md` already uses ACC001–ACC150 for the Account Centre roadmap. This audit therefore lives in `docs/access-control/`, and its IDs mean the PDF 01 items only.

## Evidence base

| Item | Value |
|---|---|
| Repository | github.com/immaziz24/aziz-school-management-system, branch `main` |
| Audited commit | `1a25473` "Batch 68: Role permissions shows teacher names" (28 Dec 2026 06:52 IST). The tracked and new files in the working copy were compared with `origin/main`: 0 differences |
| Firebase | one project, `aziz-school-management-system` (`.firebaserc`). **There is no staging project** |
| Android | **No Android project is in this repository**, and none is in the GitHub account (5 repos listed) |
| Test baseline | `node --test --test-reporter=tap tests/*.test.mjs`: pass 1778, fail 156. The failed tests are the same 156 as before this audit, so nothing new broke. They are older failures, not caused by this work |
| New baseline test | `node --test tests/acc01-baseline.test.mjs`: pass 6, fail 0 |
| Baseline script | `node scripts/acc-baseline.mjs` prints every count below |
| Live screen evidence | ABCD owner, live site, 28 Dec 2026: the launcher shows **All 117**. 119 titled sections; excluded are `payslip` (hidden) and `school-setup` (no tile); 0 plan locks (ABCD's plan is `standard`) |

## ACC001 — Inventory (source-to-feature map)

| Layer | Where | Notes |
|---|---|---|
| Web pages | `public/index.html` (school: owner, principal, teacher, accountant, office, staff, parent, student), `public/institution.html` + `institution.mjs` (coaching and tuition), `public/admin.html` (Super Admin), `public/account.html` | Static files on Hostinger, served through the `.htaccess` whitelist |
| Plan registry (screens) | `public/plan-modules.mjs` | `OWNER_MODULES` 113, `TEACHER_MODULES` 20, `PORTAL_MODULES` 23, `ALWAYS` 1. Plan locks are set by `applyPlanModules` (adds `data-plan-lock`) |
| Plan registry (server) | `functions/plan-registry.js` + `plan-registry-v2.json` (158 numbered features), `functions/entitlements.js` (`canUse`) | `canUse` is called from one place: `school-entitlement.js`, which `index.js:1047` uses (`resetFamilyPassword`) |
| Navigation | `public/ui.mjs` (`OWNER_CATS`, `TEACHER_CATS`, `PORTAL_CATS`, `SETUP_ITEMS`), `public/institution.mjs` (`NAV`) | |
| Memberships | `schools/{id}/members/{uid}` (role, active); `schools/{id}/familyAccess/{uid}` (parent and student); `institutions/{id}/members` + `teachers` (coaching) | School roles: owner, principal, teacher, accountant, office, staff, plus parent and student through familyAccess. Coaching: owner, teacher |
| Permission records | `schools/{id}/settings/principalAccess` (payroll, fees, admissions), `schools/{id}/settings/rolePermissions` (teacher, byTeacher), `institutions/{id}/config/teacherPermissions` | Engine: `functions/role-perms.js` (B67) |
| Server | `functions/index.js`: 624 exports (564 callable, 1 HTTP webhook, 46 scheduled, 13 database triggers) plus 88 module files | |
| Database rules | `firestore.rules` (3568 lines) | |
| File rules | `storage.rules` | Deny by default; 2 school paths (staffDocs, ebooks) |
| Tests | `tests/` (338 files, 13 emulator files) | |

Every institution type (school, coaching, tuition) and every current role is covered above.

## ACC002 — Owner module counts reconciled

| Plan | Plan-controlled modules (registry) | Of which print layouts, not tiles | Tiles open on every plan | **Launcher shows** |
|---|---|---|---|---|
| Light | 29 | 0 | 6 | **35** |
| Starter | 36 | 0 | 6 | **42** |
| Elite | 82 | 2 | 6 | **86** |
| Growth | 113 | 2 | 6 | **117** (matches the live screen) |

- **Print layouts (counted, but never tiles):** `bulk-cards` (Report cards print sheet, part of Report card) and `payslip` (Payslip print, part of Payroll). They are sections with no heading, opened only for printing.
- **Open on every plan:** Teacher profiles, Principal and staff profiles, Parent profiles, Fee settings and receipts, Role permissions (added in B67), Account and security.
- **115 vs 117:** "115" was 111 real tiles + 4 always-open tiles. Two always-open tiles were added after that, including Role permissions in B67, so today it is 117. The old "40/115" example fits Starter: 36 + 4 = 40.
- **Principal:** the principal sees the owner's dashboard in view-only mode. Hidden from the principal: Principal access and Role permissions, plus whatever the 3 Principal access switches turn off (payroll off by default; fees and admissions on). So the principal's ceiling is the plan's tiles minus those. The plan-registry figures in the PDF (≤29/36/82/113) hold.
- **For your review:** the plan cards say 82 (Elite) and 113 (Growth) modules, but a school sees only 80 and 111 plan tiles, because 2 of the counted modules are print sheets.

## ACC003 — Teacher and family portals

| Role | Light | Starter | Elite | Growth | Notes |
|---|---|---|---|---|---|
| School teacher | 5 | 10 | 19 | 20 | 20 screens. Live classes is Growth only, so Elite shows 19 (this explains "19 vs 20"). The owner can switch 19 of them on or off; "My assignment" is always on |
| Student | 0 | 9 | 15 | 16 | Hidden from students: Fees, Reminders, Push notices, Consents, Pickup, PTM, Messages. Homework submit is for students only |
| Parent | 0 | 10 | 20 | 22 | Hidden from parents: Homework submit |
| Not metered | — | — | — | — | **Live Classes** (`portal-live`) and **Where is the bus?** (`portal-bus`) show for families on every plan with a portal. This explains 18 vs 16 (student) and 24 vs 22 (parent) |

No teacher screen was added: the 20 teacher screens and their plan gates are unchanged.

## ACC004 — Coaching membership

- **Teacher menu (7):** Dashboard, Batches, Attendance, Timetable, Examinations, Announcements, Student 360 (`institution.mjs` NAV.teacher).
- **Owner switches today (6):** `viewProfile` (See full student profile) and `addNotes` (Add notes) are the original two. **Batch 67 added `attendance`, `timetable`, `exams` and `announcements`.** These are switches for screens that already existed, not new features, but the PDF counts only two controls, so they need your OK (decision 4).
- **Default:** every switch is on; a missing record means "on", which is how coaching worked before.
- **Scope:** a teacher reaches a batch only if it is in the batch's `teacherIds` or its class is in the teacher's classes (`canReachBatch`, index.js:3011). A teacher with no batch and no class sees no students.
- **Switching between institutions:** one login can hold school and coaching memberships. Each permission record is stored under its own institution, so the two never mix (role-perms67 emulator test).

## ACC005 — Security and sensitive data

**Server exports (624):**

| Group | Count | Guard |
|---|---|---|
| Guard written in index.js | 383 | require* checks of sign-in, membership and role |
| Handed to a module | 161 | the module checks (spot-checked; full review is ACC026) |
| Background jobs | 59 | no caller; run with full server rights |
| Public by design | 8 | receipt verify, public plans, tax info, sign-in steps, shared timetable link (token) |
| Checked by hand | 13 | all guarded (rpWho, auth passed to the module, webhook signature). `institutionPlanSummary` needs no sign-in, but returns only platform-wide plan counts |

**Weaknesses found (ranked):**

1. **Plan locks are enforced mostly on the screen only.** The server and the rules check the plan only for:
   - family logins on Light (rules `familyPlan`, storage `familyPlanOk`, `resetFamilyPassword`);
   - online fee payment on Starter and Light (`fee-gateway` `schoolPlanOk`);
   - student and staff limits (`withinLimit`);
   - read-only schools (`canChange`).

   A Starter school's owner who writes to Firestore directly can use Elite or Growth modules (for example hostel or canteen records). This is the ACC013–ACC016 work.
2. **Four different plan readers disagree** (see ACC006): the screen (`gateOf`), the entitlement engine (`planOf`), the online-payment gate (`tierOf`) and the rules (the plain word `'light'`).
3. **Teacher switches:** 8 of the 19 are enforced in the database rules: Attendance, Marks, Homework, Submissions, Assessments, Lesson plans, Materials, Live classes. The other 11 only hide the screen; those screens mostly read data the teacher may read anyway.
4. **The server uses Admin SDK access everywhere**, which skips the rules, so every callable depends on its own code checks (ACC026).
5. **E-books (Growth):** the storage rules let teachers and families read e-books whatever the plan, except families on Light.

**Owner-only today:** Backup, Plan and billing, People and roles, Principal access, Role permissions, payment keys (fee-gateway). Principal access is enforced in the rules (`principalAllows`, 5 places).

**Negative tests to write in Phase 05 (ACC029):**
- a Starter owner writes a hostel or canteen record directly, and it is refused;
- a teacher with a switch off writes attendance, marks or homework directly, and it is refused (already covered for the 8 switches);
- a teacher reads another class's marks;
- a parent reads another child's fees or results;
- a Light parent with an old token reads notices;
- a principal writes Principal access or Role permissions, and it is refused;
- a teacher saves coaching teacher permissions, and it is refused;
- a Starter parent calls `schoolFeePayBegin`, and it is refused;
- a teacher of school A reads school B, and it is refused;
- an inactive member reads, and it is refused;
- an unknown feature key in role permissions is refused.

## ACC006 — Legacy behaviour snapshot

| School's billing record | Screen (`gateOf`) | Entitlement engine (`canUse`) | Rules (family) |
|---|---|---|---|
| growth / starter / elite, active | that plan | that plan | open |
| light, active | light | family refused | family refused |
| **standard, active (ABCD)** | **no gate, all open** | **"no plan": refused** | open |
| **trial** | **no gate, all open** | **"no plan": refused** | open |
| **pending (registered, not paid)** | **no gate, all open** | **"no plan": refused** | open |
| custom plan | its `basedOn` plan | "no plan": refused | open |

**Effect today:** **Reset a parent or student password** (`resetFamilyPassword`) says "Your school plan does not include this feature" for ABCD, every free-trial school and every custom-plan school, while their screens show it as open. The fix belongs to ACC013, but it is a behaviour change, so it needs your decision (decision 1).

**Other behaviour recorded (the fixtures are the existing emulator tests):**
- Principal switches default to payroll off, fees on, admissions on.
- Coaching switches default to all on.
- School teacher switches default to all on.
- An inactive membership is refused by `requireMember` and by the rules (`active == true`).
- Online fee payment opens on Elite, Growth, trial and older plans, and is locked on Light and Starter.

**Backup and rollback:** this phase changes nothing. Before any migration (Phase 04), export `settings/principalAccess`, `settings/rolePermissions` and `config/teacherPermissions` for every institution. Each phase stays reversible by redeploying the previous function and rules files, which are kept in git.

**Blockers for "staging" items:** there is no staging Firebase project. Until there is one, the local Firestore emulator (demo projects) is the only isolated place to test.

## Owner decisions (28 Dec 2026)

1. **Plan names:** the server reads plans the same way the screen does. `standard`, `trial` and custom plans open everything (custom plans follow their base plan); unpaid schools still cannot add people. This is done in Phase 03 (ACC013) and fixes "Reset parent/student password" for ABCD and trial schools.
2. **Plan locks:** Phase 03 enforces them on the server and in the database rules, not only on the screen.
3. **Plan cards:** keep 82 (Elite) and 113 (Growth). The two print sheets stay counted.
4. **Coaching:** keep all 6 teacher switches.
5. **Still open:** no staging Firebase project and no Android project. Until the owner says otherwise, testing is emulator only.
