# Mark 03, Phases 10–13 — Principal, student, parent and office roles (ACC051–ACC070)

Batches 78 and 79. Website only. All tests use synthetic data: the real Firestore rules and the real function code on the emulator, plus a browser check of the owner screens against the real permission code. Nothing was tried on the live site, and no real payment was made.

Where: **Set up your school → Role permissions → Principal / Student / Parent / Office staff** (the Teacher tab is unchanged).

## How it is enforced

- **Server-only records.** The owner's screen saves through the owner-only `schoolRolePerms` call, which writes `settings/principalPolicy` or `settings/familyPolicy`.
- **Marker records.** For every blocked collection, the server also writes one small marker record per role and kind of request, for example `settings/pol_parentgetcalendar`. The database rules check those markers.
- **One cheap check.** `request.path[5]` is the collection being read or written, so a single existence check, inside `isStaffViewer` / `isSchoolPrincipal` (principal) and `familyActive` / `familyOwns` (students and parents), covers every rule that names these roles. It is a single lookup on purpose, because some family writes are close to Firestore's per-request limits. That is why one rule (notice confirmation) no longer repeats a check that `familyOwns` already makes.
- **Shared records stay readable.** A collection is blocked only when every screen that uses it is off. Core records (members, settings, students, classes …) are never blocked.
- **View is narrow.** "View only" is used only where the screen offers Manage, so View can never take away a save that exists today.
- **Server calls follow the same switches:** online fee payment and a parent's own bills (Fees), and eBooks. A payment already made is always confirmed and recorded, even if Fees was switched off in between.

## Phase 10 — Principal (ACC051–ACC055)

1. **Counts (ACC051).** Principal screens by plan come from the registry: Light 25 · Starter 32 · Elite 78 · Growth 109. That is the owner screens minus the owner-only ones, counted rather than typed in. Owner-only screens are never offered.
2. **Old switches kept (ACC052).** Fees and payments, Staff payroll and Admission enquiries are the first three tiles. They still save to `settings/principalAccess` with the same meaning, and payroll stays off by default. The old form remains in the page, hidden, only as a fallback.
3. **Levels (ACC053).** There are 55 screens with records of their own:
   - each can be Off or View;
   - Notice Board and Leave Requests can also be Manage, because the principal can already post notices and decide leave there.

   51 screens share their records with other screens. They are listed as "Always view", because switching them off couldn't be enforced safely.
4. **Dashboard (ACC054).** The principal's dashboard hides switched-off screens. A direct link shows "switched off", and View marks the screen "View only". The principal cannot write Role permissions, the policy records or markers, principal access, billing or backup (tested).

## Phases 11 and 12 — Student and parent (ACC056–ACC065)

1. **Counts (ACC056, ACC061).** Student 0/9/15/16 and parent 0/10/20/22, from the registry. "Live classes" and "Where is the bus?" are shown separately as "every plan". My Profile and Digital ID Card are always on.
2. **Switches (ACC057, ACC062).** Each screen is on or off. View is also offered where the screen writes something (tests, leave, consents, events, messages, notices).
   - Switching submission off leaves homework readable; switching homework off also stops submitting.
   - A parent is never offered student submission, and students never see fees.
3. **Linked children (ACC058, ACC063).** A parent reads only their linked children (including a second child), and a student reads only themself. Changing the child ID doesn't help, and staff pay and staff records stay closed (tested).
4. **Light (ACC059).** No student or parent reads anything on Light, whatever the switches say. The owner's screen says so, and Starter opens access again (tested).
5. **Payments (ACC064).** With Fees off, the parent cannot open fee payment or their bills. With Fees on, the existing payment flow is reached as before. No parallel gateway, and no keys are exposed.

## Phase 13 — Office staff (ACC066–ACC070)

The **Office staff** tab has switches for the two office roles (Batch 79, owner's decision of 28 Dec 2026). Each switch covers something that exists today, and every one is on until the owner switches it off, which is today's access.

| Role | Switch | What it covers (where the code decides) |
|---|---|---|
| Fee office | See the Financial Centre | The whole Financial Centre (`school-finance.js member()`), plus the fee records the rules give it (payments, fee structures, concessions). Off also stops the two switches below |
| Fee office | Record payments, clear cheques, send reminders, note payment promises | recordPayment, receipt, chequeStatus, gatewaySync, remind, whatsappLinks, promiseSave, promiseUpdate, and writing payments in the rules |
| Fee office | Ask for a refund, write-off, discount or bill adjustment | refundRequest, writeoffRequest, discountSave, adjust (the owner still approves) |
| Admission office | Admission enquiries: Off / View / Manage | The `isOfficeStaff` rule. View reads enquiries but does not update them |
| Admission office | Admit a student | admissionOptions, admitStudent (`requireDesk`) |
| Admission office | Reset a student or parent password | resetFamilyPassword (`requireDesk`) |

Never for an office role, whatever the switches say: approving refunds, write-offs or discounts; reversing payments; fee structures and fee rules; payment gateway keys; payroll; promotion; plan and billing; backup; Role permissions. Other staff have only their own account page, so there is nothing to switch. The owner is never limited (tested).

## Evidence

| Check | Result |
|---|---|
| `node --test tests/acc10-13.test.mjs` | 10 pass |
| Emulator `tests/acc10-13.emulator.test.mjs` (real rules) | 7 pass |
| Emulator `tests/acc10-13-callables.emulator.test.mjs` (real functions, including end-to-end save → rules checks for principal, parent and admission office) | 9 pass |
| Full emulator suite | 2535 pass / 60 fail, the same 60 as before |
| Full suite without emulator | 1864 pass / 156 fail, the same 156 as before |
| Compiled rules size | about 252,800 bytes (limit 256,000) |
| Browser check (real role-policy.js behind the page) | principal and parent: plan line, locks, Off/View/On, preview, receipt, markers written and cleared by Reset, axe: no issues, mobile: no sideways scroll. `evidence/m3-*.png` |

Not browser-tested here: the principal's dashboard and the student/parent portal after sign-in, which need a live Firebase sign-in. They're covered by the rules and server tests above, and need the live check.

## Deploy

Rules, then functions: `schoolRolePerms`, `schoolFeePayInfo`, `schoolFeePayBegin`, `schoolFeePayConfirm`, `schoolFinMine`, `schoolFileOpen`, `schoolFinance`, `admissionOptions`, `admitStudent`, `resetFamilyPassword`. Then push for the website. Needs owner approval.
