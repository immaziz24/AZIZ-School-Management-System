# Pricing release plan and rollback

## What is on the branch
Branch feat/aziz-one-mark1. Main is at 4522fd7. Pricing commits: Phase 02 db1c398, 03 22b6a15, 04 d049507, 05 e78e395, 06 54dbd0a, 07 4884eca, 08 c39978e, 09 94c193a. Merging to main also publishes every other front-end change on the branch.

## Before the release
1. The owner runs tests\run-tests.cmd on the final commit: 0 fail.
2. Look at what the merge brings in: `git log --oneline main..feat/aziz-one-mark1` and `git diff --stat main`.
3. Firestore backup taken (Super Admin, Backups) and its date written down.
4. Live has no plans yet. After the deploy, open Super Admin, Plan configuration, check prices, publish.

## Order
1. Deploy Functions (new: plan catalogue, setup, add-ons, renewal reminders, revenue; changed: nightly billing grace default 7 days, card payment check).
2. Deploy Firestore rules (Light portal block, longer invoice ids).
3. Cache tags raised on changed screens, then merge to main (this publishes the website).
4. Publish the plans in Super Admin. Nothing shows on /pricing before this.

## After the release (PRC100)
1. /pricing shows the four plans with the published prices, no sample address or phone.
2. Register a test school and pick a plan; check the price on its billing record.
3. Super Admin, Pricing revenue opens. Add-on services opens.
4. Watch Functions logs for errors for 24 hours, and check renewalMilestones and nightlyBilling ran.

## Rollback
1. Website: revert the merge commit on main and push. Hostinger republishes.
2. Functions: check out the commit before the release, deploy functions again.
3. Rules: deploy the saved rules file from the commit before the release.
4. Data written by the new functions stays; it is read only by the new code. Plans published in Super Admin can be unpublished there. No school's contract price is changed by publishing.

## Known open items
Contact details on site pages; GST later; plan feature split not approved; fair-use policy for free tuition and coaching; payment gateway and message provider not connected; Android does not read entitlements yet; student and staff adding is not server-only.
