# AZIZ One ECO013: baseline login checks (live site)

Purpose: prove the six sign-ins that worked before AZIZ One still work. Do this once on the live site. Write what you see in the last column. Nobody else's password is needed: use your own test accounts. Never send me a password.

Already checked on 8 Dec: school owner signs in and the dashboard loads. 1649 automated tests passed then.

| # | Who | Where to go | Click by click | Pass if | Result |
|---|---|---|---|---|---|
| 1 | School owner | azizschoolmanagementsystem.com/app | Type school ID, email, password, press Sign in | Dashboard opens, no red error | Done 8 Dec: pass |
| 2 | School teacher | /app | Sign in with a teacher login of a test school | Teacher home opens, no fees or owner menus | |
| 3 | Parent or student | /app | Sign in with a family login | Their own child or own page only | |
| 4 | Principal | /app | Sign in with a principal login | Principal home opens | |
| 5 | Tuition owner | /tuition | Sign in with your tuition test account | Dashboard opens, Students menu works | |
| 6 | Coaching owner | /coaching | Sign in with your coaching test account | Dashboard opens, Teachers menu works | |
| 7 | Super Admin | /admin | Sign in, enter the authenticator code | Super Admin home opens | |

After each one: open one list page (Students or Attendance), press Sign out, check you land on the sign-in page.

Tell me "pass" or what went wrong for each number. When all seven pass, ECO013 and Phase 1 are done.
