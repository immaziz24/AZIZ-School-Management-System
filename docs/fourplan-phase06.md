# Phase 06 - Subscriptions and customer protection (report)

Status: engine built and tested (11/11). NOT yet wired into live billing; wiring is Phase 08 (enforce access). Nothing deployed.

| PDF item | Status | Where |
|---|---|---|
| Lifecycle states (trial, active, past_due, grace, read_only, cancelled, expired) with allowed transitions, timestamp, reason, audit, no data erased | Built + tested | functions/subscription.js `transition`, `nextStep`, `accessOf` |
| Live billing today | Partial: only trial/active/suspended/cancelled exist; no past_due/grace states, "suspended" = read_only | functions/index.js billSchool |
| Publishing policy: new only (default), renewal with notice, immediate only if agreement allows | Built + tested | `appliesTo` |
| Agreed snapshot (features, limits, price) | Built; storing it per tenant not wired | `makeSnapshot` |
| Emergency security fix separate from commercial removal | Built + tested | `appliesTo` kind=security |
| Bulk migration: preview, then approval | Built + tested | `migrationPreview`, `migrationApply` |
| Upgrade: quote difference, activate only after settled payment | Built + tested (live: invoice exists, activation not tied to settlement) | `quoteUpgrade`, `activateUpgrade` |
| Downgrade at renewal, usage check, export offered, never delete, grandfathering | Built + tested | `planDowngrade` |
| Overrides: tenant+version scoped, grant/deny, dates, audit, baseline protected, precedence | Built + tested | `checkOverride`, `resolveAccess` |
| Gate 06 tests (old vs new, renewal, trial expiry, failed payment, cancel, downgrade over quota, expired overrides, cross-tenant) | Passed 11/11 | tests/fourplan-phase06.test.mjs |

Owner rule applied: no reason box for Super Admin actions, so `reason` is optional; actor is always audited.
Blocked on owner: grace length (code uses 7 days, as nightly billing does), notice period (default 30 days), approval to wire into billing in Phase 08.
