# Phase 04: Super Admin tabs, what exists and what is new

Spec tabs (Rev 2, Phase 04) against the current Super Admin. "Exists" means built in the earlier pricing roadmap (PRC) and tested there; Phase 09 re-verifies everything.

| # | Tab | Where it is | Status |
|---|---|---|---|
| 1 | Overview | Revenue analytics (#/analytics), Plan tools | Partial: no single card row for plans, subscribers, MRR, drafts, failed jobs |
| 2 | Plans | #/plans (Plans and pricing), plan draft/preview/publish in plancfg.js | Exists |
| 3 | Feature Manager | #/planregistry (NEW, this phase) | New: 158 IDs, search, category filter, lowest-plan dropdown, bulk move with confirmation, live counts, CSV export, locked features, dependency checks, server-saved draft. Save needs the two functions deployed |
| 4 | Limits | Plan tools > Plan limits | Exists |
| 5 | Add-ons | #/addons (Add-on services) | Exists |
| 6 | Discounts | adminCouponSave / List / Apply | Exists in functions; screen location not re-checked in this phase |
| 7 | Trials | #/trials, Plan tools > Trials | Exists |
| 8 | School overrides | #/features (Feature access), featureOverrides | Exists, negotiated price and expiry not re-checked |
| 9 | Subscriptions | #/billing, Plan tools > Change a plan | Exists |
| 10 | History | Plan config versions (history) | Exists |
| 11 | Publish | adminPlanConfigPublish | Exists. Publishing feature tiers is NOT built: it changes what customers get, so it needs approval |
| 12 | Analytics | #/analytics, Feature usage | Exists |

Gate 04 check
- Edits persist as drafts: yes, platformConfig/featureDraft (tests with a fake database).
- Reload restores the draft: yes (test).
- Unauthorized users cannot edit: yes, platform administrator only (test).
- Validation errors are actionable: yes, plain sentences naming the feature (test).
- No public change before publish: yes, the draft is a separate document; nothing reads it for pricing or enforcement.

Not done
1. A single tab bar joining all 12 screens (they are separate menu items today).
2. Overview cards (plans, subscribers, MRR, drafts, failed jobs) in one place.
3. Dependency list is empty: no approved list exists. The checks work once one is provided.
4. Publishing feature tiers (Phase 05/07, needs approval).
5. The Feature Manager functions are not deployed, so Save draft shows an error until they are.
