# Website & Database Volume 01 · Mark 02 · Phases 03–04 (W009–W016) — Batch 123

| Task | What was built | Checked by |
|---|---|---|
| W009 | `/login`: one sign-in for every product — email and password, Google (existing logins only), Forgot password, 6-digit email confirmation, authenticator second step, and a safe return address (`?next=`, internal and one of this login's own places only). The header **Sign in** now goes here; `/app` still works for schools. | account-policy02 tests |
| W010 | No account details before sign-in: the same message whether an email has a login or not. A Google sign-in is linked only while the owner is signed in ("Link Google sign-in to this login"). | account-policy02 test |
| W011 | `accountOrigins/{uid}` (server only) is claimed once, in the same transaction as the first product. A repeat request returns the existing record. Accounts made before Mark 02 get their origin from what they registered. Interrupted setups still resume (tuition/coaching from the saved form, Exam Hub from the email-code step). | emulator tests |
| W012 | Done in Mark 01 (owner set English only on 31 Dec 2026). | Mark 01 tests |
| W013 | Tuition first: **Add workspace** → one Exam Hub profile (`activateExam`, with confirmation). **Owner's decision, 31 Dec 2026:** a tuition login can NOT add a Coaching Centre — a coaching centre is always a new registration with its own owner email (server refuses it, even by direct request). **⇄ Switch workspace**: Switch account in the tuition app, a one-click button in the Exam Hub top bar (Batch 125), and `/login?choose=1`. Places where the login teaches by invitation are listed too. | emulator test, live test 31 Dec |
| W014 | Coaching first: tuition and Exam Hub refused by the server even by direct request; no Add workspace, no Switch workspace. | emulator test |
| W015 | Exam first: Exam Hub only; business creation refused; the warning is on the signup form. | emulator test |
| W016 | One policy (`functions/account-policy.js`) is asked by every create/activate path (registerInstitution, examHub register/activateExam) and the Exam Hub calls; roles never come from the browser. | tests |
| Acceptance | Two first registrations (Tuition + Exam Hub) at the same moment for one UID, 4 rounds: exactly one origin each time; the other is refused by the policy; no second account; origin never overwritten. | emulator test |

Functions to deploy: `examHub`, `registerInstitution`, `institutionApi` (the gateway runs registerInstitution), `myWorkspaces`, `accountHome` (new).
Schools are not an origin: school access is unchanged. A login that only has school, staff, family or admin places still cannot make an Exam Hub profile.
