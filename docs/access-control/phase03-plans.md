# Access Control Centre — Mark 01, Phase 03: plan locks on the server (ACC013–ACC018)

Depends on the Phase 02 registry (accepted 28 Dec 2026). Owner decisions applied:
- the server reads the plan exactly as the screen does;
- plan locks apply on the server and in the rules too;
- the plan cards keep showing 82 and 113.

## What changed

| Where | Change |
|---|---|
| `functions/plan-gate.js` (new) | The one server reader of a school's plan, the same decision as `plan-modules.mjs` `gateOf`. Also checks one feature by its registry id, the family-login check, and the contract |
| `functions/school-entitlement.js` | `requireFamilyPortal` uses plan-gate. **This fixes "Reset parent/student password" for ABCD (standard), free-trial schools and custom plans** |
| `functions/fee-gateway.js` | Online fee payment uses the same reader: Elite, Growth and open plans only |
| `functions/index.js` | Plan checks added to: promoteStudents (Starter), runFeeRemindersNow (Elite), busKeyCreate, busPing, busStop (Growth), schoolSchedule, schoolTeacherAvailability (Elite), schoolTeacherWorkload (Elite). New read-only callable `schoolEntitlements` |
| `firestore.rules` | `schoolPlanRank`, the same reading as the screen. Owner writes to 59 plan-gated collections (plus diary) are checked by plan. Settings for Elite and Growth screens are checked. Teacher and family write rules check the plan (37 places). The family check also catches custom plans based on Light |
| `storage.rules` | Staff documents (Elite) and e-books (Growth) uploads are checked by plan; the family check uses the shared reader |

## How the plan is read (ACC013)

| School's billing record | Plan used |
|---|---|
| light / starter / elite / growth | that plan |
| custom plan (`c-…`) | its base plan: `plans/{id}.basedOn`, else `billing/price.basedOn` |
| free trial, registered and not paid, no plan, no billing record, older plan with no base (e.g. ABCD's `standard`) | no lock: everything open |
| a school id that cannot be read | refused, never open |

The plan is read from the school's records on every request; nothing in the request or the login token counts.

## Requirement results

| ID | Result |
|---|---|
| ACC013 | Done. The screen and server readers match on 44 billing cases. A plan value sent by the browser is never read |
| ACC014 | Done for database writes (rules) and the 8 server calls above. Every plan's diary (Starter), minutes (Elite) and lost-and-found (Growth) records lock and open as their plan says. Staff directory stays open on every plan. **Not covered here:** reads of locked records (kept so a downgraded school keeps its history), and plan checks inside the other server calls that hand off to modules (ACC026, Phase 05) |
| ACC015 | Done. No parent or student access on Light or on a custom plan based on Light, in the rules, file rules and server. Trial and older plans keep family access |
| ACC016 | Done. Online payment: Elite, Growth and open plans only, via the shared reader. Order creation stays on the server and the existing Razorpay setup is unchanged |
| ACC017 | Done. Each request reads the plan fresh, so a downgrade locks new writes at once with the same sign-in. Old records stay readable. An upgrade opens the plan's screens again; owner switches keep their saved values |
| ACC018 | Partial. `schoolEntitlements` returns open or locked per feature, the minimum plan, the registry version and a policy revision, to active members and families of that school only. It is read-only. The website still uses its own `gateOf`, which a test proves gives the same answer. The Android app can read the callable once it exists |

## Live dry run (read only, 28 Dec 2026)

| School | Billing | Effect |
|---|---|---|
| ABCD School | standard, active | no lock (unchanged); family password reset now works |
| AZIZ Demo School | growth, active | everything open (unchanged) |
| Kalam Scholars Academy | trial | no lock (unchanged); family password reset now works |
| Second Demo School | no billing record | no lock (unchanged) |

No live school loses access.

## Test evidence

- `node --test tests/acc03-plan-gate.test.mjs tests/acc02-registry.test.mjs tests/acc01-baseline.test.mjs tests/fourplan-phase03.test.mjs tests/months-pay63.test.mjs tests/onlinepay52.test.mjs`: pass 48, fail 0.
- New emulator test `tests/acc03-plans.emulator.test.mjs`: pass 8, fail 0. It covers every plan, trial, unpaid, no billing, standard, custom plans, teacher writes, family on Light, downgrade and upgrade, and billing records being refused.
- Full suite without the emulator: pass 1809, fail 156. These are the same 156 old failures.
- Full suite on the emulator: pass 2435, fail 60. These are the same 60 old failures.
- Storage rules: compiled by Firebase (`validate_security_rules`, no errors).
- Two older tests were widened for the shared reader (`fourplan-phase03`, `activation`). Their intent is unchanged: Light families are refused, and read-only schools stop every write.

**Firebase's 256 KB compiled-rules limit (found at deploy, 28 Dec 2026):** the first two deploys were refused. Firebase reported 259,368 and then 258,583 bytes against a 256,000 limit. The live Batch 68 rules were already about 255,000 bytes, so the file had almost no room left.

I measured the compiled size with the rules compiler inside the Firestore emulator, checked against both of Firebase's numbers (Firebase size ≈ 0.3353 × compiler size + 677). Two changes that don't alter what the rules allow:
1. Every field check written as `x.keys().hasOnly([...]) && x.keys().hasAll([...])` now uses one shared helper, `keysIn(x, only, all)`. This was 87 places; `validBilling` and `validDrill` stay long-hand, because older tests read their text.
2. 33 long database paths inside the school rules now use the existing `sg`/`sx` helpers.

**Result:** about 250,850 bytes, roughly 5 KB under the limit, with every Phase 03 check in place. The 2,435 emulator tests show no new failures.

**Also found and fixed while testing:** Firestore stops a rule check after 1,000 steps, and the first version of the plan table pushed several existing writes over that limit. The plan check now runs only after a collection rule has matched, and it costs almost nothing for schools with no lock.

## Rollback

Redeploy the previous rules and functions from git:
- `git show e9eb0f4:firestore.rules > firestore.rules`
- `git show e9eb0f4:storage.rules > storage.rules`
- then deploy them.

Rolling back only removes locks; it never opens anything that was closed before this phase.
