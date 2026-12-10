# Phase 01: migration and rollback plan (plan registry)

Principle: draft only. Nothing reaches production without owner approval.

## Migration steps (Phase 02 onward)
1. Add a registry file (new file, e.g. functions/plan-registry-v2.json) with 158 unique IDs: tier, category, kind, role access. Existing plan-features.json stays untouched.
2. Load Rev 2 tiers as a DRAFT in Feature Manager. Owner approves the 59 differing IDs one by one (list in tier-differences doc).
3. Only after approval: publish through the existing draft -> publish path.
4. Existing schools keep their current plan and their current feature set until the owner approves a change per plan.

## Safety rules
- Preserve existing feature IDs, plan names and function contracts.
- No destructive data migration. No deletion of plan or school data.
- Tier change for a feature is a config change, not a data change.

## Rollback
- Registry is additive: delete the new file and the engine reads plan-features.json as before.
- Published plan config: use the existing version history in plancfg.js to restore the previous published version.
- Firestore backup 93fc8bc4-39c5-4ad3-a4f6-f96a0bb996a9 (expires 16 Dec 2026) exists; daily backups on. Not needed for config-only changes.
- Functions: redeploy previous commit for the named functions only (never all ~480).

## Approvals needed before Phase 02 can publish anything
Tier differences (59 IDs), capacity numbers, prices, GST, the 25 commercial controls.
