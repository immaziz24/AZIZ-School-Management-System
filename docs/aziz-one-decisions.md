# AZIZ One: decisions (updated 8 Dec 2026, after Blueprint V2)

1. **Rules stay small.** The Firestore ruleset is at about 248,000 of 256,000 compiled bytes (estimate; Firebase does not report the size on
   success). Every new AZIZ One collection (ID registry, invitations, teacher profiles, availability, earnings) is written AND read only
   through Cloud Functions (Admin SDK), with no browser rule. `tests/rulesbudget.test.mjs` fails if the rules grow past the budget or if an
   identity collection gets a browser rule. The existing `institutions`, `memberships` and `teacherInvites` collections already follow this.
2. **Android = the existing native Kotlin / Jetpack Compose project (Blueprint V2, "Governing decisions").** No Flutter, no web wrapper, no new
   repository. The earlier idea of a phone web app first is WITHDRAWN. That project was NOT found on this PC (see the Phase 01 audit); the
   owner must say where it lives before Phase 09.
3. **Order (V2):** audit and finish Marks 01 and 02 first; then the four-plan school roadmap; then the rest of the ecosystem.
4. Blueprint rules kept: no rebuild; no live rules or data change without the owner's yes; one phase at a time with a gate; report by ECO ID.
   ECO completion is counted as verified / 300 and is never added to the 450 Android requirements or the 158 school groups.
