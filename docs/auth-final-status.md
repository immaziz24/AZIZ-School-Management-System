# Website authentication: final status (WA001 to WA019)

Rule used (from the roadmap's completion gate): **Completed** needs the code AND passing acceptance evidence. Anything that needs a real person, password, fingerprint or another browser stays **Partial** until the matching test in the checklist is marked Pass. Nothing is claimed for physical devices.

Evidence key: AUTO = automated test in `tests/` (run by the go-live cmd files); LIVE = checked by Claude on the live site on 13 Dec 2026; OWNER = test the owner must do (checklist item).

| ID | Status | Evidence | What is still needed |
|---|---|---|---|
| WA001 Audit, preserve IDs and roles | Partial | AUTO auth-phase01; `docs/auth-phase01-audit.md`. No user ID or role was changed by any phase. | OWNER Y1, Y15 (existing accounts log in) |
| WA002 Password login, generic errors, throttle | Partial | AUTO auth-phase01, 01b (server lock: 5 free tries, growing waits); generic errors tested | OWNER Y2 (wrong-password lock) |
| WA003 Verified email reset | Partial | Existing, same message for unknown emails (AUTO). Link expiry and single use are Firebase behaviour. | OWNER Y6 |
| WA004 Google sign-in, verified linking | Partial | AUTO auth-phase01c; Google provider enabled in Firebase; new Google accounts are deleted at once | OWNER Y7 |
| WA005 Remember Me | Partial | AUTO auth-phase02 (30 days standard, 7 privileged, 0 Super Admin; off by default) | OWNER Y3 (browser restart) |
| WA006 Persistence model | Completed | Documented in `docs/auth-phase02-audit.md`: Firebase browser storage, no server cookies; only a harmless `aziz_live` marker. AUTO tests. | none |
| WA007 Idle lock, absolute expiry, re-auth | Partial | AUTO auth-phase02, 02b (server checks, fresh sign-in for sensitive actions) | OWNER Y4, Y11 |
| WA008 Logout, revocation, device list | Partial | AUTO auth-phase02; LIVE functions refuse signed-out calls | OWNER Y5, Y11 |
| WA009 Custom domain isolation | Completed | Audit + AUTO: no shared cookies, no return-URL parameter, so no open redirect | OWNER Y13 on a real custom domain when one exists |
| WA010 Passkeys | Completed (automated) | AUTO auth-phase03 with the real library and a software authenticator: replay, wrong origin, wrong account, no user verification, expired and wrong challenge all rejected | OWNER Y8 on a real device |
| WA011 Passkey enrollment, removal, recovery | Partial | AUTO: enrol after fresh sign-in, remove, lost device removed; password sign-in stays | OWNER Y8 |
| WA012 RP ID boundaries | Completed | Documented `docs/auth-phase03-audit.md`; AUTO host rule (passkeys only on the AZIZ addresses) | none |
| WA013 Email code | Completed (automated) | AUTO: expires in 10 min, single use, 5 wrong tries, 60 s resend, 5 an hour. Switched ON 13 Dec 2026. | OWNER Y9 for the real email |
| WA014 No website MPIN, no biometric images | Completed | AUTO scan: no MPIN or biometric code in the website; passkeys use the device's own authenticator | none |
| WA015 MFA for Super Admin and sensitive roles | Partial | Rule built and tested (AUTO). LIVE: Super Admin has a second factor. The rule is NOT switched on yet. Recovery: authenticator phone loss is fixed by the project owner in the Firebase console; no backup codes exist. | OWNER Y10 (switch on, test) |
| WA016 Server and rules authorization, attack protection | Partial | AUTO auth-phase04 (XSS, CSRF, session fixation, brute force, wrong-account); LIVE security headers on all pages. Content-Security-Policy is in report-only mode (Phase 04b). | CSP review and switch to enforcing; OWNER Y2 |
| WA017 Login history, devices, reset, revocation, scoped audit | Partial | AUTO (scope rules); LIVE Super Admin screen opens. Phase 04b adds the school-app screens and 90-day / 365-day retention. | OWNER Y12, Y16 after deploy |
| WA018 Browser tests, actual results | Partial | `docs/auth-browser-test-report.md` and the checklist page record what ran (Chrome-based) and what is blocked | OWNER Y13, Y14 (Edge, Firefox, Safari, Android, incognito, shared PC, custom domain, account switching) |
| WA019 SMS OTP and DLT off | Completed | LIVE Firebase SMS multi-factor Disabled; AUTO scan: no SMS code path | none |

## Configuration changes made (all reversible)
1. Firebase Authentication: Google provider enabled; `azizschoolmanagementsystem.com` authorised; SMS multi-factor switched OFF.
2. Google Cloud IAM: Service Account Token Creator granted to the functions' own service account (needed for passkey and email-code sign-in).
3. Firestore `platformConfig/authOptions`: `emailCode: true`. Optional `routineDays` (default 90) and `securityDays` (default 365).
4. `.htaccess`: security headers; Content-Security-Policy in report-only mode.
5. Not changed: `platformConfig/security.requireMfa` (off), `platformConfig/migration.productionApproved` (not set), the Android app AZIZ One.

## Retention (Phase 04b)
Routine sign-ins 90 days, security events (wrong tries, passkey changes, devices signed out) 365 days. Both are editable by the Super Admin in Account, Sign-in activity (limits 7 to 365 and 30 to 1825 days; security is never shorter than routine). A daily job (`authEventsCleanup`, 03:40 India time) deletes records past their own date. The Super Admin's own audit trail (`platformAudit`) and each school's `auditLog` are separate and are never touched by this job.

## Unresolved risks
* Direct calls to Firebase bypass the AZIZ wrong-password lock (needs Identity Platform blocking functions: your approval).
* ID tokens stay valid up to 1 hour after a device is revoked.
* Content-Security-Policy keeps `'unsafe-inline'` for scripts and styles because the pages use inline code; the policy still blocks framing, plugins, form hijack and foreign hosts once enforced.
* Passkeys do not work on custom school domains (by design).

## Rollback
Each phase is one commit; `git revert <commit>` undoes it. Headers and CSP: delete the block at the top of `.htaccess`. Email code: set `emailCode` to false. SMS MFA: re-enable in the console (not wanted). Token Creator role: remove it on the service account page.

## Test commands
`scripts\go-live-auth04.cmd` and `scripts\go-live-auth04b.cmd` run all of: `node --test tests\auth-phase01.test.mjs ... tests\auth-phase04.test.mjs tests\served.test.mjs tests\tuition.test.mjs tests\rulesbudget.test.mjs tests\mark5-security.test.mjs tests\institutionadmin.test.mjs`.
