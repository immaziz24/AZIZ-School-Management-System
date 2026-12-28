# Access Control PDF 02, Mark 04 (Phases 14–17, ACC071–ACC090): release notes and release gate

Batch 82, 28 December 2026. Status: **Implemented, not Completed.** Completed needs the owner's live check with real logins and the owner's approval of the deploy (ACC090).

## What changed for the owner

Set up your school → Role permissions, on every tab (Teacher, Principal, Student, Parent, Office staff):

1. **Counts (ACC072).** On / off among the screens you can switch, then locked by the plan, always on and owner only, each counted separately.
2. **Search and filters (ACC073).** Search by screen name or ID. Filter chips All / On / Off / Locked. Searching and filtering never change a switch.
3. **Bulk (ACC077).** "Turn these N on/off" acts on exactly the screens shown. Each group has All on / All off. Locked and always-on screens are never changed, and the message says how many were left out. Turning a Principal, Student, Parent or Office screen on gives View, never Manage.
4. **Review before save (ACC075).** The bar at the bottom counts the changes not saved yet. "Review changes" lists each one (before → after) and says who it is for. "Cancel changes" puts everything back. Save is disabled while a save is running (ACC080).
5. **Who it reaches (ACC076).** "Applies to N active logins" (principal, parents, students, fee office, admission office). Teachers: how many follow All teachers and how many have their own settings, which a role-wide change does not touch.
6. **Copy (ACC078).** A teacher can copy from All teachers or from another teacher. Students and Parents can copy from each other. Screens the source does not have, locked screens and values that are not allowed are left out and listed. Classes, subjects and batches are never copied. Nothing is saved until you press Save.
7. **Reset (ACC079).** Asks first, then saves today's access as a new version. History keeps the old one.
8. **History (ACC081–ACC083).** The server's own audit entries for this role: version, date and time, who, for whom, every change, and anything left out. Filter by teacher and by date, 10 per page. **Download CSV** exports what the filters show (up to 500 saves); cells that start like a spreadsheet formula are made safe. **Restore this version** loads an old version into the switches (locked screens are left out) for you to review and save as a new version. The old version is never rewritten.
9. **Warnings (ACC074).** A note next to every Manage tick box, and a legend for Locked, Always on and Owner only.
10. **Leaving the page (ACC080)** with unsaved changes asks first.

For principal, parent, student and teacher logins (ACC087): the screens follow the owner's switches **while the app is open**. A screen switched off disappears; if it was open, it closes with the message "The school owner has just switched that screen off for you." The database rules and server checks refuse its records either way, so an old tab cannot save anything.

## Server

- `schoolRolePerms` gets `action: 'history'` for every role (owner only). It reads only audit entries the server wrote (`kind: permission-changed`, `source: server`), so an entry a browser could add never appears. Names only, no email addresses. School A never sees school B.
- Every permission save now keeps the full settings (`state`) in its audit entry, plus `copiedFrom`, `restoredFrom` and the `skipped` list (cleaned by `cleanMeta`: short labels and known keys only).
- Principal and family saves leave out any **grant** the school's plan does not include (bulk, copy, restore or a hand-made request) and list it as left out. Lowering a locked screen to View or Off is still allowed.
- The Get answer includes `members`: the count of active logins for that role (an aggregate count, no names).

## Changed files

- `functions/role-policy.js`: history, `cleanMeta`, locked-grant skip, member counts, audit `state` and metadata.
- `functions/role-perms.js`: the `history` action (all roles), names for the history, audit `state` and metadata for teacher saves.
- `public/role-perms-ui.mjs`: counts, search, filters, bulk, review, Cancel, copy, history, export, restore, warnings, phone layout.
- `public/sign-in.mjs`: live policy listeners (ACC087), history and copy wiring, version pins.
- `public/control-ui.mjs`, `public/institution.mjs`, `public/institution.html`, `public/index.html`: version pins only.
- New: `scripts/acc-coverage-map.mjs`, `docs/access-control/coverage-map.md`, `scripts/acc-migrate-dryrun.mjs`, `tests/acc14-17.test.mjs`, `tests/acc14-17-callables.emulator.test.mjs`, `tests/acc17-migrate.emulator.test.mjs`, this file.
- Tests with new version pins: `acc06-teacher`, `acc07-09`, `acc10-13`, `refresh50`, `setup-fix35`, `stay-signed-in`, `activation`, `school-link51`.

No database rules, indexes, prices or plan entitlements changed.

## Coverage map (ACC086)

`node scripts/acc-coverage-map.mjs` lists every registry entry (171) plus the 6 office switches: 116 switches with a rules or server guard, 50 hide-only, 6 always on, 5 owner only, 0 unmapped. The full table is in `coverage-map.md`.

## Migration (ACC088)

**No data migration is needed.** A school without a policy record keeps today's access, and the first save writes the records. `scripts/acc-migrate-dryrun.mjs` proves it on any data. It only reads, and it reports:

- schools on today's access;
- any disagreement between the old Principal access switches and the new policy;
- rule markers that are missing or left over;
- family links to a student record that no longer exists.

Tested on synthetic fixtures (`acc17-migrate.emulator.test.mjs`). Running it on production is read-only, but it still needs the owner's approval first: `node scripts/acc-migrate-dryrun.mjs aziz-school-management-system --read-only` (it needs Google credentials on the PC).

## Rollback

1. Functions: redeploy the previous code of `schoolRolePerms` (`git checkout <previous commit> -- functions` then `firebase deploy --only functions:schoolRolePerms`). The new audit fields are ignored by the old code.
2. Website: `git revert <batch 82 commit>` and push. Hostinger redeploys from GitHub main.
3. Data: nothing to undo. No record was migrated, and the policy records keep the same shape as Mark 03.

## Regression (ACC089)

Automated (this workspace, synthetic data only):

- `node --test` over every non-emulator test: same failures as the baseline (156 known, listed in `/tmp/acc01/f_old_s.txt`), no new failure.
- Every emulator test with `FIRESTORE_EMULATOR_HOST`: no new failure. The Mark 04 suites (acc14-17-callables 6/6, acc17-migrate 1/1) pass.
- Browser checks (real `role-perms-ui.mjs`, fake server running the real `role-policy.js`):
  - principal: search, group All off, Cancel, review, save, history, CSV, restore, reset;
  - parent: copy from students;
  - teacher: copy from a teacher, the exception note, the locked filter;
  - phone width 375 px: no sideways scroll;
  - axe (WCAG 2 A/AA): 0 issues.

**Manual matrix, not run (owner):** owner, principal, teacher, student, parent, fee office, admission office and a coaching teacher, with real logins on the live site. Never marked as passed until done.

## Known limits

- **Hide-only screens.** 50 principal screens only hide from the dashboard. Their records are shared with other screens the principal keeps, so the database still serves those records through the other screens.
- **Coaching.** The coaching centre keeps its own screen. Copying a coaching policy to a school is not offered, and coaching tabs get no history yet.
- **No Android app in the repo.** The server change is backward compatible: older pages ignore the new fields.
- **History limit.** History reads up to 1000 permission saves per role, newest first. Export takes up to 500.

## Owner approval

Before production deploy the owner approves:

1. the deploy of `schoolRolePerms`, plus the website push;
2. the principal counts per plan (25 / 32 / 78 / 109), still pending from Mark 03;
3. the live check with real logins.
