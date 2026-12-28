# Access Control Centre — PDF 01 tracker (Mark 01, ACC001–ACC030)

Requirements baseline: *AZIZ ACC Core Engine and Security, PDF 01, V1.0*. These IDs are separate from the Account Centre IDs in `docs/ACC-register.md`.
Statuses: Not started / In progress / Partial / Implemented / Verified / Blocked / Completed. Implemented is not verified.

| ID | Phase | Requirement | Status | Owner/AI | Commit | Changed files | Test command / result | Blocker / next action |
|---|---|---|---|---|---|---|---|---|
| ACC001 | 01 | Inventory the codebase | Partial | Claude | audit of `1a25473` | docs/access-control/phase01-audit.md | n/a (inventory) | No Android project and no staging project. Owner to supply them or approve emulator-only |
| ACC002 | 01 | Reconcile module counts | Implemented | Claude | audit of `1a25473` | scripts/acc-baseline.mjs, tests/acc01-baseline.test.mjs | `node --test tests/acc01-baseline.test.mjs`: 6 pass | Decided: keep 82/113 on plan cards |
| ACC003 | 01 | Audit teacher and family portals | Implemented | Claude | audit of `1a25473` | same | same | none |
| ACC004 | 01 | Audit coaching membership | Implemented | Claude | audit of `1a25473` | same | same | Decided: keep all 6 switches |
| ACC005 | 01 | Audit security and sensitive data | Partial | Claude | audit of `1a25473` | phase01-audit.md | export scan: 624 exports classified | Negative tests listed, written in Phase 05; module-level review of 161 handed-off callables in ACC026 |
| ACC006 | 01 | Snapshot legacy behaviour | Partial | Claude | audit of `1a25473` | same | full suite: 1778 pass / 156 fail, same as before | Decided: server follows the screen (Phase 03, ACC013). No staging, so emulator fixtures only |
| ACC007 | 02 | Canonical identifiers | Implemented | Claude | (this batch) | functions/acc-registry.json, scripts/acc-registry-build.mjs | `node --test tests/acc02-registry.test.mjs`: 14 pass | Android route aliases when an Android project exists |
| ACC008 | 02 | Role eligibility | Implemented | Claude | (this batch) | functions/acc-registry.js | same | none |
| ACC009 | 02 | Action catalogue | Partial | Claude | (this batch) | same | same | 53 of 171 entries have code-checked actions; 118 have the plain set, now checked in Phase 05 (ACC025) |
| ACC010 | 02 | Scope metadata | Implemented | Claude | (this batch) | same | same | none |
| ACC011 | 02 | Owner-only flags | Implemented | Claude | (this batch) | same | same | none |
| ACC012 | 02 | Version and compatibility | Implemented | Claude | (this batch) | same | same + full suite 1798 pass / 156 old fails | none |
| ACC013 | 03 | Resolve active plan | Implemented | Claude | (this batch) | functions/plan-gate.js, firestore.rules, storage.rules | `node --test tests/acc03-plan-gate.test.mjs`; emulator `tests/acc03-plans.emulator.test.mjs`: 8 pass | Live check after deploy |
| ACC014 | 03 | Plan feature evaluation | Partial | Claude | (this batch) | firestore.rules, functions/index.js | same + full emulator suite 2435 pass / 60 old fails | Other server calls that hand off to modules: ACC026 |
| ACC015 | 03 | Family portal gate | Implemented | Claude | (this batch) | firestore.rules, storage.rules, school-entitlement.js | same | Live check after deploy |
| ACC016 | 03 | Payment entitlement | Implemented | Claude | (this batch) | functions/fee-gateway.js | same + onlinepay52, months-pay63 | none |
| ACC017 | 03 | Downgrade and upgrade | Implemented | Claude | (this batch) | firestore.rules, plan-gate.js | emulator downgrade/upgrade test | none |
| ACC018 | 03 | Entitlement contract | Partial | Claude | (this batch) | functions/index.js (schoolEntitlements) | acc03-plan-gate | Website keeps its identical gateOf; Android when it exists |
| ACC019 | 04 | Tenant membership model | Implemented | Claude | (this batch) | functions/role-perms.js, functions/control10.js, public/role-perms-ui.mjs | `node --test tests/acc04-perms.test.mjs`: 11 pass; emulator 17 pass | Live check after deploy |
| ACC020 | 04 | Preserve defaults | Implemented | Claude | (this batch) | functions/role-perms.js, functions/control10.js, public/role-perms-ui.mjs | `node --test tests/acc04-perms.test.mjs`: 11 pass; emulator 17 pass | Live check after deploy |
| ACC021 | 04 | Override precedence | Implemented | Claude | (this batch) | functions/role-perms.js, functions/control10.js, public/role-perms-ui.mjs | `node --test tests/acc04-perms.test.mjs`: 11 pass; emulator 17 pass | Live check after deploy |
| ACC022 | 04 | Permission write endpoint | Implemented | Claude | (this batch) | functions/role-perms.js, functions/control10.js, public/role-perms-ui.mjs | `node --test tests/acc04-perms.test.mjs`: 11 pass; emulator 17 pass | Live check after deploy |
| ACC023 | 04 | Audit and recovery | Implemented | Claude | (this batch) | functions/role-perms.js, functions/control10.js, public/role-perms-ui.mjs | `node --test tests/acc04-perms.test.mjs`: 11 pass; emulator 17 pass | Live check after deploy |
| ACC024 | 04 | Effective policy and revocation | Implemented | Claude | (this batch) | functions/role-perms.js, functions/control10.js, public/role-perms-ui.mjs | `node --test tests/acc04-perms.test.mjs`: 11 pass; emulator 17 pass | Live check after deploy |
| ACC025–ACC030 | 05 | Firebase security and institution isolation | Not started | | | | | Waits for the owner to accept Phase 04 |

Phase 01 gate: decisions 1-4 signed off on 28 Dec 2026. Still open: staging project and Android project (ACC001, ACC006).
