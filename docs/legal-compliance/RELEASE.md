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
