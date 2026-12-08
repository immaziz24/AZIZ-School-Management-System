# Pricing roadmap, Phase 02: four-plan configuration

Date: 8 Dec 2026. On branch `feat/aziz-one-mark1`. Not published; no live data changed.
Code: `functions/plancfg.js`, `functions/plan-features.json`, `public/plan-config-admin.mjs`. Tests: `tests/plancfg.test.mjs`.

| ID | Status | Evidence |
|---|---|---|
| PRC011 | Verified | IDs light, starter, elite, growth (shared with `terms.js`) |
| PRC012 | Verified | Rs 999, 1999, 2499, 3999 in the first draft (test) |
| PRC013 | Verified | Setup Rs 3999, 8999, 19999, 49999 (test) |
| PRC014 | Verified | Name, description and display order are editable |
| PRC015 | Verified | Elite recommended; plan and badge text can be changed |
| PRC016 | Verified | 45, 70, 136, 158 counted from feature numbers checked against `docs/feature-registry-158.csv`. The split is proposed, not approved |
| PRC017 | Verified | Draft saved apart from live plans, with validation (test) |
| PRC018 | Verified | Numbered versions with a start date; `planConfigApply` runs daily at 00:10 IST |
| PRC019 | Verified | Publishing writes plans and price history only, never school billing (test) |
| PRC020 | Verified | Platform administrator only; preview, publish and history; audit entries |

Verified means passed in automated tests, not yet used on the live site.

Gate: draft edits cannot alter live contracts. Passes in tests.

Limits: the public pricing page does not read these plans yet (Phase 04). Quarterly and half-yearly prices are still notes only (Phase 03).
