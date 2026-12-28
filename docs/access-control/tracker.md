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
| ACC009 | 02 | Action catalogue | Partial | Claude | (this batch) | scripts/acc-registry-build.mjs | acc02-registry | 108 of 171 checked (53 by hand, 55 from firestore.rules); 63 report and view screens still have the plain set |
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
| ACC025 | 05 | Firestore access enforcement | Implemented | Claude | (this batch) | tests/acc05-security.emulator.test.mjs | emulator: 8 pass; full emulator suite 2463 pass / 60 old fails | No hole found |
| ACC026 | 05 | Functions and privileged operations | Implemented | Claude | (this batch) | functions/index.js, tests/acc05-callables.test.mjs | `node --test tests/acc05-callables.test.mjs`: 3 pass | No unguarded endpoint found |
| ACC027 | 05 | Storage and downloads | Implemented | Claude | (this batch) | functions/school-files.js, storage.rules, public/sign-in.mjs | `node --test tests/acc05-files.test.mjs`: 5 pass | Live check: open ABCD's one staff document once (removes its old link) |
| ACC028 | 05 | Sensitive actions and validation | Implemented | Claude | (this batch) | tests/acc05-security.emulator.test.mjs | emulator: 8 pass | none |
| ACC029 | 05 | Security test suite | Implemented | Claude | (this batch) | tests/acc0* | see phase05-security.md | none |
| ACC030 | 05 | Safe rollout gate | Ready for sign-off | Claude | (this batch) | docs/access-control/phase05-security.md | n/a | Owner sign-off after the live check |

Phase 01 gate: decisions 1-4 signed off on 28 Dec 2026. Still open: staging project and Android project (ACC001, ACC006).

# PDF 02 tracker (Marks 02–04, ACC031–ACC090)

Requirements baseline: *AZIZ ACC Website Implementation, PDF 02, V1.0*. Dependency: ACC001–030 verified and registry sign-off. ACC030 sign-off is still waiting for Batch 73's live check, so every PDF 02 row stays below Verified until that is done.

| ID | Phase | Requirement | Status | Owner/AI | Commit | Changed files | Test command / result | Blocker / next action |
|---|---|---|---|---|---|---|---|---|
| ACC031 | 06 | Teacher feature section | Implemented | Claude | (Batch 74) | functions/role-perms.js, public/role-perms-ui.mjs | `node --test tests/acc06-teacher.test.mjs`: 8 pass | Live check after deploy |
| ACC032 | 06 | Default policy editor | Implemented | Claude | (Batch 74) | functions/role-perms.js, public/role-perms-ui.mjs, firestore.rules | same + emulator `tests/acc06-teacher.emulator.test.mjs`: 5 pass | Live check after deploy |
| ACC033 | 06 | Teacher navigation and guards | Implemented | Claude | (Batch 74) | public/sign-in.mjs, public/ui.mjs, firestore.rules | same + browser check (evidence/acc06-direct-link.png) | Live check after deploy |
| ACC034 | 06 | Existing teacher workflows | Implemented | Claude | (Batch 74) | firestore.rules | emulator 5 pass; full emulator suite 2476 pass / 60 old fails | Live check after deploy |
| ACC035 | 06 | Teacher permission evidence | Implemented | Claude | (Batch 74) | docs/access-control/phase06-teacher.md, evidence/ | Light/Starter/Elite/Growth emulator test; full suite 1837 pass / 156 old fails | Owner review of the evidence |
| ACC036 | 07 | Coaching owner entry | Implemented | Claude | (Batch 75) | functions/role-perms.js, functions/control10.js, functions/index.js, public/institution.mjs | acc07-09.test.mjs + emulator acc07-09-callables (14 pass) | Live check after deploy |
| ACC037 | 07 | Migrate existing switches | Implemented | Claude | (Batch 75) | functions/role-perms.js, functions/control10.js, functions/index.js, public/institution.mjs | acc07-09.test.mjs + emulator acc07-09-callables (14 pass) | Live check after deploy |
| ACC038 | 07 | Coaching navigation | Implemented | Claude | (Batch 75) | functions/role-perms.js, functions/control10.js, functions/index.js, public/institution.mjs | acc07-09.test.mjs + emulator acc07-09-callables (14 pass) | Live check: coaching teacher pages not browser-tested here (need live sign-in) |
| ACC039 | 07 | Batch scope integration | Implemented | Claude | (Batch 75) | functions/role-perms.js, functions/control10.js, functions/index.js, public/institution.mjs | acc07-09.test.mjs + emulator acc07-09-callables (14 pass) | Live check after deploy |
| ACC040 | 07 | Coaching baseline tests | Implemented | Claude | (Batch 75) | functions/role-perms.js, functions/control10.js, functions/index.js, public/institution.mjs | acc07-09.test.mjs + emulator acc07-09-callables (14 pass) | Live check after deploy |
| ACC041 | 08 | Teacher selector | Implemented | Claude | (Batch 75) | functions/role-perms.js, functions/control10.js, public/role-perms-ui.mjs | same + browser check (evidence/acc08-*.png) | Live check after deploy |
| ACC042 | 08 | Override editor | Implemented | Claude | (Batch 75) | functions/role-perms.js, functions/control10.js, public/role-perms-ui.mjs | same + browser check (evidence/acc08-*.png) | Live check after deploy |
| ACC043 | 08 | Compare and preview | Implemented | Claude | (Batch 75) | functions/role-perms.js, functions/control10.js, public/role-perms-ui.mjs | same + browser check (evidence/acc08-*.png) | Live check after deploy |
| ACC044 | 08 | Save and conflicts | Implemented | Claude | (Batch 75) | functions/role-perms.js, functions/control10.js, public/role-perms-ui.mjs | same + browser check (evidence/acc08-*.png) | Live check after deploy |
| ACC045 | 08 | Reset individual policy | Implemented | Claude | (Batch 75) | functions/role-perms.js, functions/control10.js, public/role-perms-ui.mjs | same + browser check (evidence/acc08-*.png) | Live check after deploy |
| ACC046 | 09 | School assignment binding | Implemented | Claude | (Batch 75) | functions/index.js, functions/role-perms.js, public/role-perms-ui.mjs, public/institution.mjs | same + emulator acc09-scope (2 pass) | Live check after deploy |
| ACC047 | 09 | School scope UI | Implemented | Claude | (Batch 75) | functions/index.js, functions/role-perms.js, public/role-perms-ui.mjs, public/institution.mjs | same + emulator acc09-scope (2 pass) | Live check after deploy |
| ACC048 | 09 | Coaching assignment binding | Implemented | Claude | (Batch 75) | functions/index.js, functions/role-perms.js, public/role-perms-ui.mjs, public/institution.mjs | same + emulator acc09-scope (2 pass) | Live check after deploy |
| ACC049 | 09 | Assignment revocation | Implemented | Claude | (Batch 75) | functions/index.js, functions/role-perms.js, public/role-perms-ui.mjs, public/institution.mjs | same + emulator acc09-scope (2 pass) | Live check after deploy |
| ACC050 | 09 | Multi-workspace verification | Implemented | Claude | (Batch 75) | functions/index.js, functions/role-perms.js, public/role-perms-ui.mjs, public/institution.mjs | same + emulator acc09-scope (2 pass) | Live check after deploy |
| ACC051 | 10 | Principal role defaults | Implemented | Claude | (Batch 78) | functions/role-policy.js, firestore.rules, public/sign-in.mjs, public/role-perms-ui.mjs | acc10-13.test (9), emulator acc10-13 (7) + acc10-13-callables (7) | Live check after deploy |
| ACC052 | 10 | Migrate principal toggles | Implemented | Claude | (Batch 78) | functions/role-policy.js, firestore.rules, public/sign-in.mjs, public/role-perms-ui.mjs | acc10-13.test (9), emulator acc10-13 (7) + acc10-13-callables (7) | Live check after deploy |
| ACC053 | 10 | Principal action controls | Implemented | Claude | (Batch 78) | functions/role-policy.js, firestore.rules, public/sign-in.mjs, public/role-perms-ui.mjs | acc10-13.test (9), emulator acc10-13 (7) + acc10-13-callables (7) | Live check after deploy |
| ACC054 | 10 | Principal route adaptation | Implemented | Claude | (Batch 78) | functions/role-policy.js, firestore.rules, public/sign-in.mjs, public/role-perms-ui.mjs | acc10-13.test (9), emulator acc10-13 (7) + acc10-13-callables (7) | Live check after deploy |
| ACC055 | 10 | Principal verification | Implemented | Claude | (Batch 78) | functions/role-policy.js, firestore.rules, public/sign-in.mjs, public/role-perms-ui.mjs | acc10-13.test (9), emulator acc10-13 (7) + acc10-13-callables (7) | Owner sign-off of the principal count (25/32/78/109) after the live check |
| ACC056 | 11 | Student catalogue | Implemented | Claude | (Batch 78) | functions/role-policy.js, firestore.rules, functions/school-files.js, public/sign-in.mjs | acc10-13.test (9), emulator acc10-13 (7) + acc10-13-callables (7) | Live check after deploy |
| ACC057 | 11 | Student policy editor | Implemented | Claude | (Batch 78) | functions/role-policy.js, firestore.rules, functions/school-files.js, public/sign-in.mjs | acc10-13.test (9), emulator acc10-13 (7) + acc10-13-callables (7) | Live check after deploy |
| ACC058 | 11 | Student portal guards | Implemented | Claude | (Batch 78) | functions/role-policy.js, firestore.rules, functions/school-files.js, public/sign-in.mjs | acc10-13.test (9), emulator acc10-13 (7) + acc10-13-callables (7) | Live check after deploy |
| ACC059 | 11 | Light lifecycle | Implemented | Claude | (Batch 78) | functions/role-policy.js, firestore.rules, functions/school-files.js, public/sign-in.mjs | acc10-13.test (9), emulator acc10-13 (7) + acc10-13-callables (7) | Live check after deploy |
| ACC060 | 11 | Student verification | Implemented | Claude | (Batch 78) | functions/role-policy.js, firestore.rules, functions/school-files.js, public/sign-in.mjs | acc10-13.test (9), emulator acc10-13 (7) + acc10-13-callables (7) | Live check after deploy |
| ACC061 | 12 | Parent catalogue | Implemented | Claude | (Batch 78) | functions/role-policy.js, firestore.rules, functions/fee-gateway.js, public/sign-in.mjs | acc10-13.test (9), emulator acc10-13 (7) + acc10-13-callables (7) | Live check after deploy |
| ACC062 | 12 | Parent policy editor | Implemented | Claude | (Batch 78) | functions/role-policy.js, firestore.rules, functions/fee-gateway.js, public/sign-in.mjs | acc10-13.test (9), emulator acc10-13 (7) + acc10-13-callables (7) | Live check after deploy |
| ACC063 | 12 | Linked-child selector | Implemented | Claude | (Batch 78) | functions/role-policy.js, firestore.rules, functions/fee-gateway.js, public/sign-in.mjs | acc10-13.test (9), emulator acc10-13 (7) + acc10-13-callables (7) | Live check after deploy |
| ACC064 | 12 | Payment lifecycle | Implemented | Claude | (Batch 78) | functions/role-policy.js, firestore.rules, functions/fee-gateway.js, public/sign-in.mjs | acc10-13.test (9), emulator acc10-13 (7) + acc10-13-callables (7) | Live check after deploy |
| ACC065 | 12 | Parent regression | Implemented | Claude | (Batch 78) | functions/role-policy.js, firestore.rules, functions/fee-gateway.js, public/sign-in.mjs | acc10-13.test (9), emulator acc10-13 (7) + acc10-13-callables (7) | Live check after deploy |
| ACC066 | 13 | Fee office catalogue | Implemented | Claude | (Batch 78) | functions/role-policy.js, public/sign-in.mjs | acc10-13.test (9), emulator acc10-13 (7) + acc10-13-callables (7) | Live check after deploy |
| ACC067 | 13 | Financial action boundary | Implemented | Claude | (Batch 79) | functions/school-finance.js, functions/role-policy.js, firestore.rules | acc10-13.test (10), emulator acc10-13-callables (9) | Live check after deploy |
| ACC068 | 13 | Admission office catalogue | Implemented | Claude | (Batch 78) | functions/role-policy.js, public/sign-in.mjs | acc10-13.test (9), emulator acc10-13 (7) + acc10-13-callables (7) | Live check after deploy |
| ACC069 | 13 | Non-teaching staff defaults | Implemented | Claude | (Batch 78) | functions/role-policy.js, public/sign-in.mjs | acc10-13.test (9), emulator acc10-13 (7) + acc10-13-callables (7) | Live check after deploy |
| ACC070 | 13 | Office role verification | Implemented | Claude | (Batch 79) | functions/role-policy.js, functions/school-finance.js, functions/index.js, firestore.rules, public/sign-in.mjs | acc10-13.test (10), emulator acc10-13-callables (9) | Owner decided 28 Dec 2026: office roles get switches. Live check after deploy |
| ACC071–ACC075 | 14 | Premium ACC screen | Not started | | | | | |
| ACC076–ACC080 | 15 | Role defaults and exceptions | Not started | | | | | |
| ACC081–ACC085 | 16 | History and management tools | Not started | | | | | |
| ACC086–ACC090 | 17 | Website integration and release gate | Not started | | | | | |

Batch 76 (owner request, 28 Dec 2026): Set up your school → Role permissions now opens with four tabs, Teacher / Principal / Student / Parent. Principal access is no longer its own menu item; it is the Principal tab, and old links to it open there. The Student and Parent tabs say their switches come in the next update (ACC056–ACC065). Tests: `tests/role-tabs76.test.mjs`; the registry marks Principal access as part of Role permissions.
