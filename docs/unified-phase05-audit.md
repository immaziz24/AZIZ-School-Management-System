# Phase 05 audit: advanced fees and financial management (043-056)

| ID | Requirement | Before | Now |
|---|---|---|---|
| 043 | Manual previous-session opening balance | partial (only when a student is first added) | built: any time, tied to a session, receivable not cash, one per student and session |
| 044 | Previous-session dues collection | partial (payments existed, no old-dues view) | built: Previous dues list and collect, oldest first |
| 045 | Fee suspension during approved pause | partial (paused students got no new fee, nothing dated) | built: paused days not billed (rule: suspend or keep) |
| 046 | Fee restart after resume | partial | built: resume day is billed, earlier paused days are not |
| 047 | Protection of existing dues | complete | complete, test added: a rule change never touches existing charges |
| 048 | Partial-month billing | partial (manual fee start month only) | built: full, prorate by days, half, or start next month |
| 049 | Advance fee payments | complete | complete (advance credit existing, unchanged) |
| 050 | Partial payments and installment tracking | partial (partial payments only) | built: installment plans with live status |
| 051 | Student-specific discounts | partial (a field, no history) | built: set from the statement, capped by fee, recorded |
| 052 | Authorized fee waiver and concessions | partial (coaching only) | built for tuition and coaching, reason required, blocked in closed sessions |
| 053 | Fee correction and adjustment ledger | partial (audit only) | built: every discount, waiver, change, opening balance listed per student |
| 054 | Payment allocation across sessions | partial (oldest-first or one fee) | built: oldest-first, current-first, or one chosen fee |
| 055 | Complete student financial statement | partial (coaching ledger) | built: totals, by session, charges, payments, history, printable |
| 056 | Duplicate fee-generation prevention | complete (fixed charge ids) | complete, kept; new opening balance and installments are retry-safe too |

Counts: 3 complete before (047, 049, 056), 11 built or extended, 0 blocked. Tests: tests/unified-phase05.test.mjs (10).
Rules default to today's behavior (full month, oldest-first), except pauses: with the default "suspend" a month's NEW fee skips days inside a pause.
New data: institutions/{t}/feeAdjustments, installments (server only), institution field feePolicy.
Risks: owner approval for production deploy; money is integer paise; no real payments are moved.
Next: Phase 06 (Student 360).
