# Release, smoke test and rollback (Legal & Compliance)

There is no staging project: each deploy goes to production, only after the owner's OK.

## 1. Deploy order
1. Website files: `git push` (Hostinger publishes from GitHub main).
2. Firestore rules: `firebase deploy --only firestore:rules`.
3. Functions: always a named list, never all functions.

## 2. Smoke test (after every deploy)
In cmd from the project folder: `node scripts/lc15-smoke.mjs`. It only reads public pages: 11 pages answer, carry the new version, are indexable; robots and sitemap; private areas not indexed; server files not served; the public policy service answers. "All checks passed" = good.

## 3. Test Mode payment matrix (owner does this himself, Test Mode only)
Use Razorpay's published test cards and test UPI ids in the Razorpay window only; never type them anywhere else.
1. Pay a plan bill → success → the bill shows Paid, one receipt.
2. Pay and close the window before finishing → bill stays Due.
3. Use a failing test card → bill stays Due, no receipt.
4. Super Admin → Money → Refunds → partial refund → approve → process → after Razorpay sends it, status Completed.
5. Full refund of the rest → Completed; a third refund is refused.
6. Razorpay dashboard → Webhooks → resend an old event → nothing changes twice.

## 4. Rollback
- Website: in GitHub, revert the commit and push; Hostinger republishes.
- Rules: `git checkout <previous commit> -- firestore.rules` then deploy rules.
- Functions: check out the previous `functions/` and deploy the same named list.
- Policies: Super Admin → Policies & versions → Roll back (versions are never deleted).
- Data is never deleted by a rollback.

## 5. Going live with real Razorpay payments (AZIZ plan payments only)
Institution fee payments are not affected: each institution uses its own Razorpay account and key.

Safety in place (Batch 118): with a live key, AZIZ makes no new payment order, plan or autopay mandate until the owner switches
**Money › Payments and delivery checks › Live payments** on. Refunds and payments already made are never blocked. Only the owner
can switch it, every change is in the audit log, and it can be switched off again at any time.

The Razorpay account is shared with plextome.com. AZIZ ignores payments for orders it did not make, does not record disputes on
payments it does not know, and its reconciliation marks plextome's settled payments as "probably another business".
Never regenerate the live key `rzp_live_U9QhNKyXgrDJZG`: plextome.com uses it.

Order:
1. Test Mode first: one success@razorpay payment, one failure@razorpay payment, one partial refund (RELEASE.md §3).
2. Razorpay Live Mode › Account & Settings › Webhooks: add the AZIZ webhook with the SAME secret as Test Mode and the same 17 events.
3. Put the live Key ID and Key Secret into Firebase from files (never paste them in chat), then delete the files:
   `firebase functions:secrets:set RAZORPAY_KEY_ID --data-file live-key-id.txt`
   `firebase functions:secrets:set RAZORPAY_KEY_SECRET --data-file live-key-secret.txt`
4. Deploy the 11 functions that read the key (named list, never all functions).
5. Super Admin › Money › Payments and delivery checks › Live payments: check the list, tick the approval, Switch live payments on.
6. One real payment by the owner (the smallest real bill), check: bill Paid, receipt, Webhook events "done", Reconciliation next day.
7. Back to test mode at any time: switch Live payments off (stops new orders at once), then put the test key back the same way.
