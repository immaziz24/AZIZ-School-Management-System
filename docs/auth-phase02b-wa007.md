# WA007 re-authentication for sensitive actions
- Server rule (functions/recentsignin.js): a sensitive action needs a real sign-in in the last 10 minutes (the token's auth_time). A refreshed token keeps the old time, so waiting does not help. Otherwise the server answers "RECENT_LOGIN_REQUIRED".
- Guarded: payment verify/bounce/cancel, payment reversal, teacher add/edit (coaching), student import commit, teacher permission changes, teacher invitations and cancellation, removing a member (institution and school), school family password reset, student promotion.
- Pages (public/reauth.mjs): when the server asks, a small box asks for the password (Google accounts get the Google window; authenticator code is asked if the account has one), then the same action is repeated once. Nothing is stored. Cancel leaves the data unchanged.
- Still outside this rule: other school actions that are not listed above, and the Super Admin panel (it keeps its own second-factor rule).
- Rollback: revert the commit and redeploy the 13 functions plus institutionApi.
