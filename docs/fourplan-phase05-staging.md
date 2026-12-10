# Phase 05: staging project and the Gate 05 test

Why: the roadmap's Gate 05 says change a test price and an Elite description in staging, publish it, and prove the real prices never change. This must not be done on the live project. A staging project is a second, empty Firebase project.

## Create it (owner does this; it can need a billing account for Functions)
1. Open https://console.firebase.google.com and click Add project.
2. Name it `aziz-school-staging`. Turn Google Analytics off. Click Create project.
3. In the new project, open Build > Firestore Database > Create database. Pick Mumbai (asia-south1) and Production mode.
4. Open Build > Authentication > Get started. Turn on Email/Password.
5. Open the gear icon > Usage and billing > Details and settings and choose the same billing plan as the live project (Blaze). Functions need it.
6. In cmd, in the project folder run:
```
firebase use --add
```
Choose `aziz-school-staging` and give it the alias `staging`.

## Deploy to staging only
```
firebase deploy --only firestore:rules,storage,functions --project aziz-school-staging
```
Never add `--project aziz-school-management-system` to this. Staging uses its own data. Do not copy any real student or school data into it.

## Gate 05 test, step by step (after staging is deployed and a staging Super Admin exists)
1. In staging Super Admin open Plans and pricing, change the Elite description to `TEST DESCRIPTION` and the Elite monthly price to a clearly fake number such as 1.
2. Save the draft. Open the public pricing page of staging in a private window: it must NOT show the test text (drafts stay private).
3. Publish. Within one minute the staging pricing page must show the test text and price without any rebuild.
4. Open the pricing page in two browsers. Both must show the new price after one minute.
5. Open the page on a phone. Cards must stack and the comparison table must scroll sideways.
6. In staging, turn the internet off in the browser after loading: the page must show the saved prices with the "could not reach the latest prices" note and the Start buttons must be disabled.
7. Publish twice at the same moment from two tabs: the second must be refused with "The draft changed".
8. Roll back: publish the earlier version again. The price returns.
9. Check the live site: its prices must be unchanged. No test price may ever appear there.

Status: not run. Needs the staging project above.
