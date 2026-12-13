# Authentication Mark 01 / Phase 01 audit (WA001-WA004)

| ID | Status | Evidence |
|----|--------|----------|
| WA001 | Completed (audit) | School app signs in with Firebase email or a login ID; a login ID becomes `id@<school>.login.aziz.school`, where the school comes from the page address or the verified domain map. Tuition and coaching sign in at /tuition and /coaching and are matched to the memberships of that account. No user IDs or roles were changed. Test: `tests/auth-phase01.test.mjs`. |
| WA002 | Partial | Generic errors: already in place on both pages (tested). New: login throttle (5 wrong tries, then 30 s, 1, 2, 5, 15 min) on this browser. Server-side limit is Firebase's own block ("too many requests"), which both pages now report in plain words. A fully server-side lockout by account would need a sign-in proxy: not built, needs a design decision. Forms already have labels and autocomplete; the school status line is now announced to screen readers. |
| WA003 | Completed (existing) | Both pages show the same sentence whether or not the address has an account. Expiry and single use of reset links are Firebase behaviour; not tested here. |
| WA004 | Blocked | No Google Sign-In exists. It needs the Google provider switched on in the Firebase console (a configuration change that needs your approval) and a safe linking design. Not built. |

Risks: the throttle is per browser (clearing site data resets it). Rollback: revert the commit.
