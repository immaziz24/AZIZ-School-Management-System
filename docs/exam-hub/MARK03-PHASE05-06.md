# Website & Database Volume 01 — Mark 03 (Phases 05–06, W017–W024)

Batch 127, 31 Dec 2026. Status: built and tested on the emulator; **live checks pending** (owner runs them).

| Item | What was built | Test |
|---|---|---|
| W017 Session | `/login` waits for Firebase to restore the UID, then asks `accountHome` (server) for this login's places before showing anything private. A half-finished free signup goes back to its form (`/tuition-teacher`, `/coaching-centre`, `/register`). | login-routing03 (static) |
| W018 Return link | `nextCheck` in `functions/account-policy.js`: own place → opened; Exam Hub link for a tuition-first login without Exam Hub → "This link opens Exam Hub" with product details and "Add Exam Hub and continue"; any other product → "This link cannot open on this login" with the reason, Go to my home, Sign out. Outside links are ignored. | unit + emulator |
| W019 One or many | **Owner decision 31 Dec 2026 (Batch 128):** sign-in happens only at `/login` (`/workspaces` redirects there). Sign-in always opens the login's own first product — a tuition-first login opens its tuition dashboard even if it also has Exam Hub or teaches at a coaching centre — and other places are reached with ⇄ Switch workspace. No "Remember choice". A login with no first product (e.g. school staff) and several places still gets the list. | emulator |
| W020 Switching | "⇄ Switch workspace" stays for tuition-origin logins only (Mark 02). Sign-out clears the workspace memory; leaving Exam Hub during a running test asks first. | static |
| W021 Inventory | Super Admin `/admin-origins` → Run inventory: login methods, second factor, institutions, memberships by role, school members, parent links, invitations, teacher profiles, Exam Hub profiles, origins. | emulator |
| W022 Backfill | Dry run decides each login's origin from its registration history (by UID). A login with tuition **and** Exam Hub but no activation record is **quarantined**; its access is unchanged until the owner sets it. | unit + emulator |
| W023 Cutover | Apply is owner-only, needs "I have a backup", supports a pilot of 5, writes only missing origins (idempotent), stores the before counts; Compare shows before/now per role; Undo removes only that run's records. Logins, memberships and roles are never changed. Never matched by email. | emulator |
| W024 Revocation | A suspended tuition/coaching workspace is not offered as a destination; its records are untouched. No places left → support email and phone; nothing is added by itself. | emulator (acceptance) |

Acceptance (adapted to the owner decision of 31 Dec 2026, no coaching from tuition): Munna (tuition) adds Exam Hub, sees both, remembers one; a direct coaching owner and an exam-first candidate go straight home; suspending the tuition workspace removes it from the list and its student record stays. All pass on the emulator.

Not claimed: the live backfill has not been run. The owner runs the dry run first, takes a backup, runs the pilot, compares, then applies to all.
