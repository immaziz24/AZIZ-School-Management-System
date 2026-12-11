# Release notes: four-plan commercial management

## What is new, ranked by importance to the owner
1. **Server-side plan enforcement** (Phase 08): one guard checks plan, status, feature and limits on the server. Starts in Watch only. Student admission takes its slot atomically.
2. **Plans and prices you control** (Phases 04 to 06, 09): edit, preview, schedule and publish prices; restore an old version into a draft; special price per school; existing agreements protected; public /pricing updates without a deployment.
3. **Billing safety** (Phases 06 to 07, 09): upgrades, downgrades, proration, coupons, GST (off until set up) on every new invoice including add-ons.
4. **Refunds and cancellations** (Phase 09): manual refunds with credit notes, optional two-person approval, optional Razorpay refund, cancellations with reasons and nightly applying of scheduled cancellations.
5. **Trial lengths and custom plans** (Phase 09): published setting, and plans beyond the four.
6. **Feature approvals** (Phase 09): your sign-off screen for dependencies and readiness.
7. **Acceptance report** (Phase 09): `node scripts\acceptance-report.mjs` checks all 25 capabilities.

## Status at release
- Acceptance report: 22 of 25 verified, 3 partial (09 waiting for your approvals, 13 storage reservation accepted limit pending your word, 25 Razorpay test-mode run pending). See docs/fourplan-acceptance-report.md.
- Test report: docs/fourplan-test-report.md.

## Known limits (honest list)
- Uploads go straight from the browser to storage; storage limits are enforced by Storage rules and a nightly check, not an atomic server lock.
- The access guard wrapper covers the functions deployed with it; widen in groups of about 15.
- GST is OFF and Razorpay API refunds are OFF until you set them up.
- Browser end-to-end and responsive checks (360, 390, 768, desktop) were not automated.
- No production migration has been run; `platformConfig/migration.productionApproved` is NOT set.

## Not changed
Existing prices, onboarding charges, school statuses, school data and live payment authorizations.
