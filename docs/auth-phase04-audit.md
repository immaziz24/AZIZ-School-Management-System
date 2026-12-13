# Authentication Phase 04 (WA015 to WA019): security and release

Branch work for the AZIZ School Management website. Nothing here changes existing account IDs. SMS OTP and DLT stay off.

| Req | What exists now | Status |
|---|---|---|
| WA015 Second factor for Super Admin and sensitive roles | The rule already existed: `platformConfig/security.requireMfa` makes every sensitive platform action need a sign-in that carried a second factor (functions `mfaGate`, `requireRecentMfa`, Firestore `mfaOk()`). It is OFF by default so nobody is locked out. New: the "Sign-in activity" screen shows, for every administrator, whether a second factor is enrolled, and whether the rule is on. Passkey and email-code sign-in are refused for Super Admin, so they cannot bypass it. School and institution owners can enroll an authenticator app (TOTP); sensitive owner actions need a fresh sign-in (WA007). | Done. Switching the rule ON is your decision: turn it on in Security and access once the screen shows "Second factor: yes" for every administrator. |
| WA016 Server and rules authorization, negative tests | `tests/auth-phase04.test.mjs`: XSS (no HTML writes in auth code), CSRF (all auth functions are signed callables; the only cookie is a harmless marker), session fixation (random browser-made device id, never from the address, wiped at sign-out), brute force (growing waits, reset after quiet), wrong-account access (owner of one school cannot read another, staff cannot read the audit), no browser rules for auth collections. New: browser security headers in `.htaccess` (nosniff, frame protection, referrer policy, HSTS). Live checks are in `docs/auth-browser-test-report.md`. | Done. Not done: a Content-Security-Policy. The pages use inline scripts, so a CSP needs a separate careful phase. |
| WA017 Login history, device and session management, reset, revocation, audit scoped by permission | Device list and sign out one device or everywhere: Phase 02. Password reset: Firebase email reset link (existing). New: `authEvents` records sign-ins (new session, passkey, email code), wrong passkey or code tries, wrong passwords (no name stored), passkey added or removed, device signed out, sign out everywhere. Each event holds the kind, a masked address (first two parts only), a device label and the time. No password, code, token, email or full address. Kept 90 days (field `expireAt`, see below). Who sees what: you see your own; the Super Admin sees everyone; an institution owner sees only that institution's people (server checks the owner role; the school-app owner view is backend-only for now). | Done, with the school-app screen still to add. |
| WA018 Browser test report | `docs/auth-browser-test-report.md`: actual results for what could be run, and the environments that are blocked, with who must test them. | Partly done by nature: Firefox, Safari, Android, shared PC, private mode and custom domains need a person. |
| WA019 SMS OTP and DLT disabled | No code path sends or accepts an SMS code (test scans all code). Firebase "SMS multi-factor authentication" was ON; switched OFF in the console on 13 Dec 2026 (status now Disabled). | Done. |

## Retention
Events carry `expireAt` (90 days). To delete old events automatically, turn on a Firestore TTL policy: Firebase console, Firestore, TTL, collection `authEvents`, field `expireAt`. Until then they just stay (small).

## Limits that remain
* A person calling Firebase directly (not through the AZIZ pages) bypasses the server lock and the wrong-password history; fixing this needs Identity Platform blocking functions (needs your approval).
* Firebase ID tokens stay valid up to 1 hour after a device is revoked.
* No Content-Security-Policy yet.

## Rollback
Everything is additive. The headers are one block at the top of `.htaccess`: delete it to remove them. To stop recording history, redeploy the previous `authSessionPing`. `git revert` the Phase 04 commit restores all of it.
