# Phase 03: entitlement engine (draft)

Engine: functions/entitlements.js (pure, not wired in). Decision order:
1. Plan comes from the server billing record only. Login tokens and browser values are ignored (stale-token safe).
2. Suspended, cancelled, archived accounts are denied.
3. Feature must be in the plan (Rev 2 draft tiers).
4. Light: parent and student only reach public (P) or background (B) features.
5. Staff roles: a "-" in the role matrix denies.

## What already enforces Light today
- firestore.rules familyPlan() reads billing/main live (PRC044). Stale tokens cannot help: rules read the database, not the token. Every family read goes through familyActive/familyOwns/familyInClass. Test scans for any other familyAccess read.

## Known gaps (not fixed, need decision or emulator)
1. storage.rules canReadLibrary lets any active family account read e-library PDFs by direct path, with no plan check. A Light school can only hold these if it was on a higher plan first. Fixing it needs one more Firestore read in storage rules, which may exceed the 2-read limit. Needs an emulator test before any change. Safer alternative: when a school moves to Light, set familyAccess.active=false (needs a Functions change).
2. firestore.rules line about busLocations reads familyAccess directly but is guarded by familyActive() first, so it is safe.
3. Rules have almost no spare bytes, so non-Light plan checks must live in Cloud Functions.
4. Role detail for parent/student on Starter and above is not in the registry yet (Phase 08).
5. Engine is not called by any function yet. Wiring needs edits to functions/index.js, which cannot be written from here, so it will be a small script like the earlier fix.
