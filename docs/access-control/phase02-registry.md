# Access Control Centre — Mark 01, Phase 02: central feature registry (ACC007–ACC012)

Depends on the Phase 01 audit (accepted on 28 Dec 2026, with testing on the emulator only). **No app behaviour changed**: nothing in the server or the screens loads the registry yet (a test checks this), so nothing needs deploying.

## Files

| File | What it is |
|---|---|
| `functions/acc-registry.json` | The registry: schema 1, version 1.0.0, 171 entries |
| `scripts/acc-registry-build.mjs` | Builds the JSON from the existing sources: plan-modules.mjs, index.html headings, role-perms.js, institution.mjs, and the Phase 01 audited facts. Run `node scripts/acc-registry-build.mjs` |
| `functions/acc-registry.js` | Pure engine: `validate`, `resolve`, `eligible`, `inScope`, `summary`, `compatible`. A registry that fails its check refuses everything |
| `tests/acc02-registry.test.mjs` | 14 tests |

## What is in it

| Surface | Entries | Made from |
|---|---|---|
| school-owner | 119 | 113 plan modules (including 2 print sheets) + 6 always-open |
| school-teacher | 20 | `TEACHER_MODULES`; 19 carry the Role permissions switch, "My assignment" is mandatory |
| school-portal | 25 | 23 plan modules + Live Classes and the bus view (unmetered) |
| coaching-teacher | 7 | `NAV.teacher`; coaching keeps its own entitlements (no school plan) |

Each entry holds:
- **id**: stable and namespaced, e.g. `school.owner.fees`;
- the old screen **key**;
- **label**, **plan** and **kind** (module, print, always-open, unmetered or menu);
- the **institution types** that have it;
- **role defaults** (on / view / off);
- **actions**, each with the record **scope** it may reach;
- **owner-only** flags;
- **aliases** (old names).

## Requirement results

| ID | Result |
|---|---|
| ACC007 | Every plan-controlled screen has exactly one entry with the same plan; only the 8 audited always-open or unmetered screens are extra. Every section maps to an entry; system routes (`school-setup`, `invite-accept`, `sign-in`, `platform-section`) map to none. Missing or duplicate ids fail the test |
| ACC008 | Roles are kept apart from plans. Principal defaults are copied from Principal access: fees and admissions on, payroll off. The principal is view-only except where the rules already let a principal act: approving leave, posting notices, writing the activity log. Fee office: Fees & Finance (view, record payment, print, export) and Finance (view). Admission office: Enquiries. Counts are worked out from the entries: 29/36/82/113, 5/10/19/20, 0/9/15/16, 0/10/20/22 |
| ACC009 | Unknown actions are refused. Marking attendance gives no correction or export; marks entry gives no publish; coaching teachers can only read announcements. **Partial:** 53 entries have their actions checked against the code. The other 118 have the plain set (owner: view, create, edit, delete; family and teacher: view) and are marked `actionsVerified: false`, to be checked one by one in Phase 04 |
| ACC010 | Scopes: institution, class, subject, batch, assigned staff, self, linked child. `inScope` works only from a context the server builds, so a record from another school, another child or another class is refused even when the request claims it |
| ACC011 | Owner-only screens: Backup, Plan and billing, Principal access, Role permissions, People and roles. Owner-only actions: payment keys (`manage-keys` on Fees & Finance) and receipt settings. The check refuses a registry that hands any of these to another role |
| ACC012 | Schema and version are checked when it loads; `compatible()` refuses another schema. An old name gives the same entry, never extra rights. `summary()` gives ids, names, plans and counts worked out from the entries, with no tenant data. The test fails if the saved JSON is out of date |

## Test evidence (28 Dec 2026)

- `node --test tests/acc02-registry.test.mjs tests/acc01-baseline.test.mjs`: pass 20, fail 0.
- Full suite `node --test --test-reporter=tap tests/*.test.mjs`: pass 1798, fail 156. The same 156 old failures as before (the 20 new tests account for the rise from 1778).

## Not done here (on purpose)

- **Android routes:** there is no Android project. When one exists, add its route names as aliases.
- **Wiring:** nothing uses the registry yet. Phase 03 uses it for plan locks on the server and in the rules; Phase 04 uses it for role and personal permissions.
