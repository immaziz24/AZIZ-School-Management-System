# Unified ecosystem roadmap v2.0: Phase 01 audit (requirements 001 to 010)

Date: 11 December 2026. Method: read-only. I read the LIVE site files (`/site.js`, `/sign-in.mjs` for the school app, `/institution.mjs` for tuition and coaching, `/admin.mjs`, `/firebase-client.mjs`) and counted and read the sign-in, redirect, idle and tab code. I did not change anything. Behavior that needs a click test is marked "needs test".

## Result

| Count | |
|---|---|
| Complete and verified | 0 |
| Likely working, needs a test | 1 (006) |
| Partial | 5 (001, 003, 005, 008, 010) |
| Not started | 4 (002, 004, 007, 009) |
| Blocked | 0 |

## Requirement by requirement

| ID | Requirement | Status | Evidence | What is missing |
|---|---|---|---|---|
| 001 | Global session detection | Partial | Three separate sign-in listeners: school app (sign-in.mjs), tuition and coaching (institution.mjs), Super Admin (admin.mjs). No shared module. The public site (site.js, pricing.js) has no sign-in listener at all. | One shared session check used by every page |
| 002 | Homepage to dashboard redirect | Not started | The home page is static HTML with a fixed "Sign in" button. The reported defect: a signed-in user who goes back to the public site sees "Sign in" again. /app itself already redirects signed-in platform admins to /admin and tuition/coaching owners to /tuition or /coaching. | Redirect from "/" and the sign-in entry; keep /pricing, /features and other explicit public pages |
| 003 | Role-based redirect | Partial | /app: platform admin goes to /admin; institution accounts go to /tuition or /coaching; /tuition and /coaching send a wrong-type account to the right one; /admin sends signed-out users to /app. School roles are inside the school app. | A single role resolver; unauthorized-role handling on the public pages |
| 004 | Back-button handling | Not started | No "pageshow" (browser back-cache) handling anywhere. "popstate" appears once (ui.mjs). Super Admin uses hash routes. | Re-check the session when a page is restored from history; avoid redirect loops |
| 005 | Cross-tab login and logout sync | Partial, needs test | Firebase sign-in state is shared between tabs by the browser, and each portal reacts to it. No explicit storage-event or BroadcastChannel code, and none on the public site. | Public pages must follow logout and login in other tabs |
| 006 | Persistent session restoration | Likely working, needs test | No override of Firebase persistence found, so the default (saved in the browser) applies. | Refresh and browser-restart test on all three portals |
| 007 | Dynamic signed-in navigation | Not started | Public navigation (home, pricing, features and others) is static. | Replace "Sign in" with "Open dashboard" and a sign-out link when signed in |
| 008 | Secure expiry and logout | Partial | School app has an idle timer with a 2-minute warning and automatic sign-out. Super Admin and tuition/coaching have no idle timer. Sign-out buttons exist in all. | Idle expiry for the other portals; expired-token handling |
| 009 | Restore last authorized workspace | Not started | No saved "last workspace" value found. | Remember the last workspace and use it for redirects (re-checked against permissions every time) |
| 010 | Multi-account and institution switching | Partial | Super Admin has a school switcher. The institution list is loaded but the portal just opens the first one or the one matching the address. No clear switch or "use another account" action. | An intentional workspace switch and account switch |

## Proposed fix (needs owner go-ahead)

1. A tiny shared script for public pages. It loads Firebase only if a "signed in" hint saved by the portals exists, so anonymous visitors download nothing extra.
2. When signed in: "Sign in" becomes "Open dashboard" (007); "/" and the sign-in entry send the user to their workspace (002, 003); /pricing and other public pages stay open and only change the buttons.
3. Re-check on browser-back (004) and when another tab signs out or in (005).
4. Save the last workspace and re-validate it on every use (009).
5. Add idle expiry to Super Admin and tuition/coaching, same 2-minute warning as the school app (008).
6. Add a "Switch workspace" and "Use another account" menu (010).
7. Click tests: double-back, refresh, two tabs, expired session, wrong role (006 and all).

Risks: this touches sign-in on every portal. Staging or an emulator test first; deploy only after owner approval. No data is changed. The Android app is unaffected.
