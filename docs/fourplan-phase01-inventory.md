# Phase 01: route and data-flow inventory

## Entry points
| Area | Route / function | Data |
|---|---|---|
| Public site | /, /features, /pricing, /about, /contact, /security, /privacy, /terms, /register (.htaccess -> public/site/*.html) | publicPlans callable reads plan config |
| Registration | /register -> registerSchool / onboarding.mjs | schools/{id}, users, platformConfig |
| School app | /app (public/index.html, sign-in.mjs, institution.mjs, academic-ui, fees-ui, teacher-ui ...) | schools/{id}/... via Firestore rules |
| Family portal | /app for parent/student | familyAccess; rules gate with familyPlan() |
| Super Admin | /admin#/plans, #/plantools, #/identity ... (admin.mjs, plans2-admin.mjs, plan-config-admin.mjs) | platformConfig, platformAdmins |
| Verify page | /verify | public check callable |
| Cloud Functions | about 480 in functions/index.js, plancfg.js | Admin SDK, bypass rules |

## Plan data flow today
1. Super Admin edits plan config -> draft in platformConfig (plancfg.js).
2. Publish -> planConfigApply (scheduled 00:10 IST) / schoolPlanChoose sets school plan.
3. School plan read by rules (familyPlan) and by function checks (plan-features.json).
4. Billing: invoices from plan price x months (PRC fixes), manual payment record.

## Where plan enforcement lives (to be unified in Phase 03)
- firestore.rules: familyPlan() only (Light parent/student block). Rules budget about 248,400 of 256,000 bytes, so little room for more.
- Cloud Functions: per-callable checks from plan-features.json.
- UI: menu hiding only (not security).
- Known gaps: concurrent imports, library PDF direct path (PRC048); stale-token behaviour for Light family not yet tested per feature.

## Phase 03 implication
Rules have no spare bytes, so most entitlement checks must be in Cloud Functions plus storage rules, with rules limited to the Light family block.
