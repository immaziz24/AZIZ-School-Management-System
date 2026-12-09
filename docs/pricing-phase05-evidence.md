# Pricing roadmap, Phase 05: feature allocation and capacity limits

Branch feat/aziz-one-mark1. Not published: needs Firestore rules, Functions deploy and a merge to main.

| ID | Requirement | Status | How |
|---|---|---|---|
| PRC041 | Map grants to canonical feature IDs | Partial | `functions/plan-features.json`; features are not locked one by one yet |
| PRC042 | Verify 45, 70, 136, 158 | Partial | Counts tested; the split awaits owner approval |
| PRC043 | Website and owner, principal, teacher in all plans | Done | The plan check is in the family rules only |
| PRC044 | No Light student or parent portal | Done | `familyPlan()` in rules; admission creates no family logins; staff records stay |
| PRC045 | Student limits 150, 300, 750, 1500 | Done | Plan defaults, copied to the school on plan change |
| PRC046 | Staff limits 15, 30, 75, 150 | Done | Same |
| PRC047 | Storage 1, 3, 10, 25 GB | Done | Same; Storage rules already enforce it |
| PRC048 | Server-side enforcement | Partial | Portals and limits are enforced; see gaps |
| PRC049 | Tuition and coaching stay free | Partial | Not touched by this phase; fair-use policy awaits owner |
| PRC050 | Test changes, boundaries, concurrency | Partial | Server recounts after every add or removal; see gaps |

Gaps:
1. Student import now checks the server count before every group of rows. Two imports in the very same second, or writes made outside the app screens, can still pass a limit once; the next add is refused. Closing this fully means moving all adding to the server.
2. A family that already holds the direct path of a library PDF can still open it (Storage rules allow only two lookups).
3. Per-feature locking waits for the approved split.

Owner decisions (9 Dec): first reply within 1 business day on all plans; Light has no student or parent logins; not GST registered yet (PRC028: no GST charged); contact details later.
