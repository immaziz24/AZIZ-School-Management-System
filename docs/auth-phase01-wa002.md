# WA002 server-side login lock
- New callable `authLoginAttempt` (functions/loginlock.js). The sign-in pages ask it before signing in, report wrong tries and clear it after a good sign-in.
- Two counters, stored as hashes in `loginAttempts` (no names or addresses kept in plain text, no browser access by rules): account + address (5 free tries, then 30 s, 1, 2, 5, 15 min) and account across all addresses (15 free tries, then 5, 15, 30 min).
- Made-up names are counted like real ones, so it does not show which accounts exist. Only the signed-in owner of a name can clear its counter.
- Fail open: if the service is down or slower than 4 seconds, sign-in is not blocked.
- Limit: someone who calls Firebase directly, not through the AZIZ pages, is not counted. Stopping that needs Identity Platform blocking functions (console and billing change, needs approval). Status: WA002 Completed for the AZIZ pages, with this limit.
- Rollback: revert the commit and delete the function `authLoginAttempt`.
