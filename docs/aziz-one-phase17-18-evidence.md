# AZIZ One, Mark 5, Phases 17 and 18 (website side)

## Phase 17: Super Admin integration (ECO241 to ECO255)
New admin screen "Teachers, IDs and release" (`#/identity`). Calls: adminIdentityDirectory, adminIdentityDetail, adminIdentitySetStatus, adminMembershipSetState, adminIdentityAudit, adminPrivacySummary, adminFairUse, adminResourceReport, adminRegistrationGrowth, adminPilot, adminConfigCheck.
- ECO241/242 directories with paging, exact-ID search and filters, no phone or email shown.
- ECO243 one ID: affiliations and invitation states. ECO244/246 limits, exceptions, disputes and duplicates reuse the existing admin calls, shown in this screen.
- ECO245 suspend or restore an ID or one membership, with history and audit.
- ECO247/248 fair use and Free-versus-paid report. ECO249 growth. ECO250 audit history with shortened actor names.
- ECO251 sensitive views need a recent sign-in check (no reason popup, as the owner prefers). ECO252 privacy counts only. ECO253 settings are read at the next decision, no restart. ECO254 evidence in this file. ECO255 non-administrators are refused and nothing is written.

## Phase 18: security and migration verification (ECO256 to ECO270)
`tests/mark5-security.test.mjs` checks on every run: every admin call has an administrator or staff check; the new collections have no browser rule; sensitive actions need the recent sign-in check; the public ID check page stores nothing and returns only name, ID and status; Light plan cannot use attendance; the production migration switch is never turned on by this work and needs the exact approval text; legacy records are not deleted. `scripts/release-gate.mjs` fails while any blocker in `docs/release-blockers.json` is open (currently the owner-only SMS key).

Also fixed: the teacher ID QR link now opens the public check page (`/verify#id.<code>`), which calls passportVerify.

## Not done here
Live emulator rules tests for the new collections run on the owner's PC only. The live migration stays off.
