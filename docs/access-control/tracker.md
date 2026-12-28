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
| ACC007–ACC012 | 02 | Centralized feature registry | Not started | | | | | Waits for the Phase 01 sign-off |
| ACC013–ACC018 | 03 | Subscription entitlement engine | Not started | | | | | |
| ACC019–ACC024 | 04 | Role and individual permission engine | Not started | | | | | Partly exists from B67 (role-perms.js): verify, don't rewrite |
| ACC025–ACC030 | 05 | Firebase security and institution isolation | Not started | | | | | |

Phase 01 gate: decisions 1-4 signed off on 28 Dec 2026. Still open: staging project and Android project (ACC001, ACC006).
