# Authentication Phase 03 (WA010-WA014): passkeys and email code

## Architecture review (done before any code)
- Sign-in is Firebase Auth. Firebase has no passkey sign-in of its own, so the server does it: it makes a one-time challenge, checks the browser's answer (origin, RP ID, signature, user verification, counter) with the maintained library @simplewebauthn/server, then hands out a Firebase custom token for the same user id. Existing user ids, roles and memberships do not change.
- RP ID = azizschoolmanagementsystem.com. Allowed origins: https://azizschoolmanagementsystem.com and https://www.azizschoolmanagementsystem.com. A passkey made there cannot be used on any other domain.
- Custom school domains are different registrable domains, so they cannot use this RP ID. Decision (WA012): passkey buttons are hidden there; passwords, Google and the email code still work. Using "related origins" or one central sign-in domain would be a later, separate decision.
- A custom token skips Firebase's own authenticator-app step. So: Super Admin accounts are refused for passkey and email-code sign-in (they keep password + authenticator app). A passkey needs the device's own PIN/fingerprint (user verification required), which is two factors by itself. The email code is one factor, so accounts with an authenticator app enrolled are also refused for it.
- Risk to check after deploy: creating custom tokens needs the Cloud Functions account to hold the "Service Account Token Creator" role. If the first passkey sign-in says "not ready yet", that role is missing (needs owner approval to add).

| ID | Status | Evidence |
|---|---|---|
| WA010 Passkeys | Completed (needs your click-test on a real device) | functions/passkeys.js. tests/auth-phase03.test.mjs uses the real library with a software authenticator: replay of the same answer, wrong origin, missing user verification, answer for another challenge, reused/expired challenge, regressed counter, wrong account, unknown passkey, Super Admin: all refused. |
| WA011 Enrollment, removal, recovery | Completed | Adding or removing a passkey needs a sign-in from the last 10 minutes (Phase 02 rule). Account menu > Passkeys: add on this device, list, remove. Lost device: remove it from any other sign-in (password, Google, other passkey) and use "Sign out everywhere". Passkeys never replace the password, so there is no lock-out. Max 10 per account. |
| WA012 RP ID boundaries | Completed (documented, enforced) | See above; server only accepts the two AZIZ origins; buttons hidden on other hosts. |
| WA013 Email code | Completed, switched OFF | functions/emailcode.js, sent through the existing Resend mail service. Same answer for known and unknown addresses; 6 digits; 10 minutes; works once; 5 wrong tries lock it; resend every 60 s, 5 per hour; plus the shared wrong-try lock per address. Turned on only by setting platformConfig/authOptions.emailCode = true (owner decision). |
| WA014 No MPIN, no biometric images | Completed | Test scans every page script for an MPIN; the browser only passes the authenticator's signed answer, never fingerprint or face data. |

Rollback: revert the commit; delete the 9 functions; remove the library from functions/package.json.
