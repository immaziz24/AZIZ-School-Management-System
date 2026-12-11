# Rollback instructions

Principles: never roll back customer data blindly. Invoices, contracts, credit notes and the audit trail are never deleted or rewritten. A rollback is always a NEW audited step.

## Fastest first: what to do, ranked by speed
1. **Turn the access guard to Watch only** (Super Admin > Access control). Instant, no deployment. Stops wrongful refusals.
2. **Put the old price list back**: Price tools > version list > Put in draft on the last good version > publish. Creates a new version; /pricing updates without a deployment.
3. **Remove a custom plan or trial length from use**: Trial, custom plans, approvals > switch the custom plan off, or publish the old trial lengths.
4. **Switch features off per school** with the existing per-school switches.
5. **Roll the website back** (only if a screen is broken): in GitHub, open the merge on `main`, click **Revert**, merge the revert pull request. Hostinger redeploys the previous `public/` files. This does not touch Firestore.
6. **Roll back a Cloud Function**: check out the last good commit, then deploy only the named function:
   `git checkout <good-commit> -- functions` then `firebase deploy --only functions:<name> --project aziz-school-management-system`, then `git checkout main -- functions`. Deploy named functions only (about 15 at a time), never all of them.

## Money in flight
- Do not cancel live payment authorizations. List open payments in Razorpay, wait for them to settle, then reconcile invoices against payments. Use Refunds and cancellations for any correction. It makes credit notes, never edits an old invoice.

## Data
- Before any production migration: take a Firestore backup (Firebase console > Firestore > Disaster recovery, or the scheduled backups already set), restore it to a TEST database first and compare. Production migration needs your explicit approval and is not approved today.

## After a rollback
Check: /pricing loads, a school dashboard loads, Access control shows no new alerts, a test invoice can be created on a dummy school, Firebase function logs show no new errors.
