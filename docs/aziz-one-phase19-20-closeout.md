# AZIZ One, Mark 5: Phase 19 and Phase 20 close-out (website side)

This note replaces the "not measured" and "draft" wording in `aziz-one-phase19-evidence.md` and `aziz-one-phase20-release-papers.md` for ECO271, 273, 274, 289 and 291. Checked by `tests/mark5-indexes.test.mjs`.

## ECO271: indexes
Every query in the Mark 1 to Mark 5 server files was scanned. None mixes a filter on one field with a range or sort on another, so no composite index is needed. `firestore.indexes.json` now exists, is wired in `firebase.json`, and is empty on purpose. A test fails if a new query ever needs a composite index, so the cost of adding one (an index file and a deploy) is noticed before release. Deploying the file changes nothing in production: `firebase deploy --only firestore:indexes` with an empty list adds and removes nothing.

## ECO273: live listeners
The website opens no live listeners at all. A test fails if any page under `public/` calls `onSnapshot` or `.on('value')`. Every screen reads once through a server call, so there is no per-screen listener count that can grow with workspaces. The Android app's listeners are counted in the Android project.

## ECO274: download size (egress)
Firebase does not report download traffic per workspace, so it cannot be measured here and is not guessed. What is controlled: every list a Super Admin or teacher call can return is capped (administrator lists at 50 per page, earnings reads at 2,000 rows), checked by a test. Project-wide egress is read from the Google Cloud billing report, once a week during the closed beta, by the owner.

## ECO289: privacy policy and Google Play data-safety answers
The points in `aziz-one-phase20-release-papers.md` match what the system stores. Retention is now filled from the live setting (read 2026-12-10): selfie check-ins 365 days, visitor logs 365 days, messages 730 days, archived schools 365 days. Automatic deletion of older records is a later build; the policy must say records are "kept for up to" these periods, not "deleted after". Two things only the owner can supply before it is final: the support email address and phone number, and a lawyer's read of the text. Until then it stays a draft by design, not by omission.

## ECO291: account recovery and support information
- Forgot password: checked on the live site on 2026-12-10. An email with no account gets the same wording as one with an account. Firebase "Email enumeration protection" is ON (seen in the console).
- Support access: `adminSupportView` works only through a grant for one named staff member, one school, chosen areas and an end time; it refuses a revoked or expired grant, counts every view, and writes the audit log. Support never asks for a password.
- Still the owner's to supply: the support email and phone for the policy page and the Play listing.
