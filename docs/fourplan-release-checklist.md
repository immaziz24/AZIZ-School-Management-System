# Release checklist (Phase 10)

Status words: Not started / In progress / Verified / Blocked.

| # | Step | Status | Who |
|---|---|---|---|
| 1 | `node scripts\phase10-handover.mjs` passes all checks and tests | Verified when it prints 0 failed | Owner runs |
| 2 | Emulator tests: `firebase emulators:exec` for the rules, storage and phase 08 tests | Verified (13 pass earlier) | Owner runs |
| 3 | Acceptance report `node scripts\acceptance-report.mjs` | 22 of 25 verified | Owner runs |
| 4 | Backward-compatible functions deployed first, then website merged to `main` | In progress | Owner runs |
| 5 | Live check of each new screen after merge | Not started | Claude checks |
| 6 | Responsive check at 360, 390, 768 and desktop widths on the Super Admin screens (hand check, notes below) | Not started | Owner |
| 7 | Keyboard check: Tab through each new screen, every button reachable and visible focus | Not started | Owner |
| 8 | Empty, loading and error states: open each screen with the internet off once, a clear message appears | Not started | Owner |
| 9 | Staging with synthetic schools: run a dummy school through register, upgrade, refund, cancel | Not started | Owner with Claude guide |
| 10 | Razorpay test mode: one payment and one refund on the dummy school | Blocked until step 9 | Owner |
| 11 | Access control: 2 to 3 days of Watch only, then Enforce | In progress | Owner decides |
| 12 | Owner decisions: final prices, GST rate and GSTIN, dependency list, feature readiness | Blocked on owner | Owner |
| 13 | Production migration | Not approved. Do not run. | Owner only |

Hand-check notes: in the browser press F12, click the phone icon, pick 360 and 390 wide, then 768, then full screen. Look for text cut off or buttons off screen.
