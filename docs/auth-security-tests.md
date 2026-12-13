# WA016 negative security tests

Automated (run by `go-live-auth04.cmd`, file `tests/auth-phase04.test.mjs`, plus the older suites):

| Attack | What the test proves |
|---|---|
| XSS | No sign-in, session, passkey or audit code uses innerHTML, document.write, eval or new Function, and none reads a secret from the address bar. Names from the server are shown with textContent. |
| CSRF | Every auth function is an onCall function (needs the Firebase token header; a forged form post from another site carries none). The only cookie is `aziz_live=1` (a marker, SameSite=Lax) and never holds a token. |
| Session fixation | The device id is made by the browser (random), never read from the address, checked against a strict pattern on the server, and wiped at sign-out. Firebase issues a new token at every sign-in. |
| Brute force | Wrong tries lock by account and by address with growing waits; passkey and email-code tries use the same lock; email codes allow 5 wrong tries and are single use. |
| Wrong-account access | A school or institution owner cannot read another school's sign-ins; staff cannot read the audit; only a platform administrator gets the platform view; the audit and session records have no browser rules. |
| SMS | No code path sends or accepts an SMS code. |

Live checks (13 Dec 2026, Chrome-based built-in browser, signed out): see `docs/auth-browser-test-report.md`.
