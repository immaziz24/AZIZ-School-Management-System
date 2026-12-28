# Access Control Centre — Mark 01, Phase 04: role and personal permissions (ACC019–ACC024)

Depends on the Phase 03 plan engine (live on 28 Dec 2026). Batch 67 had already built most of this engine (`functions/role-perms.js`, the Role permissions screen). This phase checked it against each requirement and fixed the gaps, without rewriting it. Database rules are unchanged.

## What changed

| Where | Change |
|---|---|
| `functions/role-perms.js` | Unknown switch names count as **off** (fail closed). A save naming an unknown or non-true/false switch is **refused**, not silently dropped. Personal exceptions only for an **active** teacher of that school. A personal "on" for a screen outside the school's plan is refused, when the setting for all teachers has it off. Every save needs the **revision** it was based on; a stale save gets a conflict. The new record and its audit entry are written in **one transaction**, and the audit entry records before and after values |
| `functions/control10.js` | The same for coaching: active teacher only, known switches only, revision check, record and audit entry in one transaction. The old call shape `{ teacherId, permissions }` still works |
| `public/role-perms-ui.mjs` | Sends the revision with every save. On a conflict it reloads the current settings and explains, instead of overwriting another owner's change |
| Version tags | `role-perms-ui.mjs?v=rp-3`, `control-ui.mjs?v=ct-4`, `institution.mjs?v=tc-113-b72`, `sign-in.mjs?v=batch-199-b72` |

## Requirement results

| ID | Result |
|---|---|
| ACC019 | Done. Settings live under each institution: `schools/{id}/settings/rolePermissions` and `institutions/{id}/config/teacherPermissions`. They are keyed by that institution's membership or teacher id, never a global id, so one teacher's school and coaching settings stay independent. An inactive teacher, a non-teacher or someone from elsewhere is refused |
| ACC020 | Done. Nothing needs migrating: no record still means today's access. Old coaching records (from before Batch 67) keep their meaning, and Principal access is unchanged. A missing record never means unrestricted access, because the plan, role and class or batch scope still apply |
| ACC021 | Done. A personal choice beats the setting for all teachers, both ways. The switch is only one of the checks: the plan (Phase 03) and the class or batch scope still apply, so a personal "on" never opens a locked screen or another class. Unknown names fail closed |
| ACC022 | Done. Owner only. Unknown or invalid switches are refused. A personal "on" for a screen outside the plan is refused. A revision check means two owners saving at once get a conflict and reload; nothing is overwritten. The size of a save is bounded by the number of known switches |
| ACC023 | Done. One audit entry per saved change, in the same transaction as the change. It records the institution, who changed it, for whom, which switches, before, after, revision and the server time. A refused save writes nothing. Browsers cannot edit or delete audit entries, or write the server's fields. Owner and principal can read the school activity log (unchanged) |
| ACC024 | Done. Nothing is cached: the rules and the server read the current record on every request, so a switch-off applies to the teacher's next action. The screen gets the new revision with every load and save |

**Still open from Phase 02 (ACC009):** 118 registry entries still have the plain action set. Checking each against the code fits Phase 05 (ACC025, every collection), so it moves there.

## Test evidence (28 Dec 2026)

- `node --test tests/acc04-perms.test.mjs tests/role-perms67.test.mjs tests/unified-phase10.test.mjs`: pass 24, fail 0.
- Emulator (real server code and rules): `role-perms67-callables.emulator`, `role-perms67.emulator`, `acc03-plans.emulator`: pass 17, fail 0.
- Full suite without the emulator: pass 1821, fail 156. These are the same 156 old failures.
- Full suite on the emulator: no new failures. One parallel-run clash (the quota race test) passes when run on its own.
- Browser check of the screen: a stale save is refused, the screen reloads the other owner's settings, and the next save works. The full message is shown.

## Deploy

- Functions: `schoolRolePerms`, `tuitionPermsGet`, `tuitionPermsSave`, `institutionApi`.
- Then push (website files).
- No rules change.
