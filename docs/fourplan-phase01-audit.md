# Four-plan roadmap Rev 2: Phase 01 audit (baseline)

Date: 10 Dec 2026. Branch feat/aziz-one-mark1. Read-only: no production, rules, data or price change.

## Counts
- Rev 2 plans: Light 45, Starter 70, Elite 136, Growth 158 (new in each tier: 45/25/66/22).
- 158 feature groups, 20 categories (A-T), 10 phases, 3,160 test cases.
- Ledger: docs/fourplan-phase01-ledger.csv (158 rows, one per ID).
- Status in ledger: Partial 144, Unverified 14, Verified 0, Not started 0.
- Nothing is marked Verified: Rev 2 says never mark done from a UI button. Verification is Phase 09.
- "Partial" means code for that area exists (keyword scan of public/, functions/, rules, tests). It is a pointer, not proof.
- "Unverified" (14 IDs) means no code found by the scan. Each needs a manual look in Phase 02/08: 016, 039, 042, 062, 075, 076, 077, 079, 082, 083, 105, 115, 129, 150.

## What already exists (from earlier work)
- Four plans Light, Starter, Elite, Growth in functions/plancfg.js and functions/plan-features.json (marked proposed, not approved).
- Light blocks parent/student sign-in via familyPlan() in firestore.rules (PRC044).
- Draft/preview/publish of plan config in plancfg.js; Super Admin pages: Plans and pricing, Plan tools.
- Evidence docs: docs/pricing-phase01..10 and pricing-release-plan.md (PRC001-PRC100).
- Registry names only: docs/feature-registry-158.csv (no tiers, roles, status).

## Gaps against Rev 2
1. 59 IDs sit in a different tier in code than in Rev 2 (see tier-differences doc). 10 of them are Light IDs.
2. Capacity: code 150/300/750/1500 students, 15/30/75/150 staff, 1/3/10/25 GB. Rev 2 proposes 150/300/1000/3000, 15/30/100/300, 1/5/20/50 GB. Owner decides.
3. Registry has no per-ID role access (Owner/Principal/Teacher/Parent/Student), no school-vs-platform-vs-mandatory kind, no tier source of truth the engine reads.
4. 25 commercial controls (Phase 04): owner has not supplied them (ECO254).
5. GST not registered (PRC028 blocked). Final prices not approved.
6. No Phase 03 test yet for stale tokens, direct URLs, Light parent/student denial per feature.

## Gate 01 checklist
- audit.md: this file. Done.
- Route/data-flow inventory: docs/fourplan-phase01-inventory.md. Done.
- Migration and rollback plan: docs/fourplan-phase01-migration-rollback.md. Done.
- 158-row ledger: done.
- No production edits: true.
