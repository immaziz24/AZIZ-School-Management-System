# WA018 browser and environment test report (website sign-in)

Date: 13 Dec 2026. Site: https://azizschoolmanagementsystem.com. "Result" is what was actually observed. Anything not run is marked BLOCKED with the reason and who must run it.

## A. Run by Claude (Chrome-based built-in browser, Windows, Chrome engine 156, signed-out checks plus read-only checks)

| # | Check | Result |
|---|---|---|
| A1 | /app, /tuition, /coaching, /admin, /pricing load | PASS: all five answered 200 |
| A2 | Browser storage and WebAuthn available | PASS: localStorage works, passkey API present |
| A3 | Session marker and per-browser keys | PASS: `aziz_live` cookie and `aziz.deviceId` / `aziz.sessionStart` / `aziz.lastActive` keys present while a session is open; the cookie holds only `1` |
| A4 | Auth functions called with no sign-in | PASS: authSessionsList, authPasskeyList, authSignOutEverywhere answered 401 "Sign in first" |
| A5 | Auth function called with a fake token | PASS: 401 Unauthenticated |
| A6 | Auth function called with a plain GET | PASS: refused (400) |
| A7 | Browser security headers | FOUND A GAP: before Phase 04 the site sent no HSTS, no X-Frame-Options, no X-Content-Type-Options, no Referrer-Policy (only `upgrade-insecure-requests`). Fixed in this batch (.htaccess). Re-check after go-live: see section C. |
| A8 | Email-code and passkey switches | PASS: `authOptions` answered passkeys true, emailCode true |
| A9 | Service account permission for passkey and email-code sign-in | FIXED today: Service Account Token Creator granted to the functions' service account |

## B. BLOCKED here: needs a person or a device (checklist, each takes about 2 minutes)

For each: open the site, sign in with your own account, then tick the result.

| # | Environment | Why Claude could not run it | Steps | Result |
|---|---|---|---|---|
| B1 | Microsoft Edge (Windows) | No Edge in the test environment | 1. Open https://azizschoolmanagementsystem.com/tuition in Edge. 2. Sign in. 3. Close Edge fully, reopen the site. 4. With Remember Me ticked you stay signed in; unticked you are asked to sign in. | not run |
| B2 | Firefox (Windows or Android) | No Firefox in the test environment | Same steps as B1 in Firefox. Also click "Sign in with Google" (popup must open). | not run |
| B3 | Safari (Mac or iPhone) | No Apple device | Same steps as B1. Also try "Sign in with a passkey" (Safari asks Face ID or Touch ID). | not run |
| B4 | Chrome on Android | No phone in the test environment | Open the site, sign in, Account, Passkeys, Add a passkey (fingerprint). Sign out, sign in with the passkey. | not run |
| B5 | Shared or public computer | Needs a second computer | Sign in WITHOUT ticking Remember Me, close the browser, reopen: you must be signed out. Then Account, Devices and sessions, check the device shows. | not run |
| B6 | Private or incognito window | Cannot open one from here | Sign in inside an incognito window, close it, open a new incognito window: you must be signed out. Sign-in itself must work. | not run |
| B7 | Custom school domain | No custom domain has a school on it yet | When a school uses its own address: the sign-in page must load there. Passkeys will NOT work there (a passkey belongs to the AZIZ address); the page must still let the user sign in with a password. | not run |
| B8 | Switching between two accounts | Needs two real accounts and passwords (Claude never types passwords) | Sign in as account 1, Sign out, sign in as account 2. The second account must not see the first one's data and the account menu must show the second email. | not run |
| B9 | Wrong-password lock | Needs a real account name and wrong tries | Type a wrong password 5 times on /tuition: the page must say to wait 30 seconds, and a second browser must also be told to wait. | not run |

## C. Re-check after go-live (Claude will run these and update this file)
* Security headers present on /app, /tuition, /admin (A7).
* `authHistoryMine` and `authAuditReport` refuse a signed-out call with 401.
* Sign-in activity screen opens for the Super Admin.
