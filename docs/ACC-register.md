# AZIZ Account Centre - ACC001-ACC150 progress register

Separate register for the Account Centre roadmap V1.0 (25 Dec 2026). Original IDs kept. A capability counts as **Verified** only after a passing test and your live check.

Statuses: Verified · Built and tested, waiting for your live check · Partial · Blocked · Existing, to verify in its Mark · Not started

| ID | Mark | Phase | Capability | Status | Evidence / reason |
|---|---|---|---|---|---|
| ACC001 | 01 | 01 | Profile photograph upload | Built and tested, waiting for your live check | Crop, preview, PNG/JPG/WEBP under 2 MB, EXIF removed, private Storage accountPhotos/{uid}, remove (unit + browser) |
| ACC002 | 01 | 01 | Full name management | Built and tested, waiting for your live check | Saved and checked; a student's name is locked to the school record (emulator) |
| ACC003 | 01 | 01 | Display name | Built and tested, waiting for your live check | Separate display name; menu falls back to full name, then initials (emulator) |
| ACC004 | 01 | 01 | Email address management | Built and tested, waiting for your live check | Firebase verifyBeforeUpdateEmail after re-sign-in; UID and memberships unchanged. Needs a real mailbox to check |
| ACC005 | 01 | 01 | Email verification | Built and tested, waiting for your live check | Firebase sendEmailVerification + refresh button. Needs a real mailbox to check |
| ACC006 | 01 | 01 | Mobile number management | Built and tested, waiting for your live check | Stored as +country number; contact only, not a sign-in method (unit + emulator) |
| ACC007 | 01 | 01 | Mobile verification, where supported | Blocked | SMS code checking needs a paid SMS provider (Firebase Identity Platform phone auth). Needs your approval of the cost |
| ACC008 | 01 | 01 | Unique AZIZ ID | Built and tested, waiting for your live check | Personal AZIZ ID (USR...) made once per account by the existing ID registry (emulator) |
| ACC009 | 01 | 01 | Copy and share AZIZ ID | Built and tested, waiting for your live check | Copy and Share of the ID only (browser) |
| ACC010 | 01 | 01 | Professional designation | Built and tested, waiting for your live check | Roles come from the server (set by each workspace); editable professional line is separate |
| ACC011 | 01 | 01 | Account creation date | Built and tested, waiting for your live check | From the sign-in system, read only, shown in your date and time format |
| ACC012 | 01 | 01 | Profile completion indicator | Built and tested, waiting for your live check | Counts only fields that apply; students exclude mobile and professional line (unit + emulator) |
| ACC013 | 01 | 02 | English language | Built and tested, waiting for your live check | Existing English; saved per account and reloaded |
| ACC014 | 01 | 02 | Bengali language | Partial | Uses the existing reviewed Bengali list; new Account Centre labels are not translated yet |
| ACC015 | 01 | 02 | Hindi language | Partial | Uses the existing reviewed Hindi list; new Account Centre labels are not translated yet |
| ACC016 | 01 | 02 | Time zone selection | Partial | Applied to the header clock and the Account Centre; dates inside older modules keep their own format |
| ACC017 | 01 | 02 | Date format | Partial | Applied in the Account Centre; older module screens keep their own format |
| ACC018 | 01 | 02 | 12/24-hour clock | Partial | Applied to the header clock and the Account Centre |
| ACC019 | 01 | 02 | Default landing page | Partial | Works on the school app module screen; tuition, coaching and teacher pages have no module list to land on |
| ACC020 | 01 | 02 | Default workspace | Built and tested, waiting for your live check | resolveMySchools opens the chosen school first, only while you still belong (server check) |
| ACC021 | 01 | 02 | Regional preferences | Partial | Applied in the Account Centre and header clock; money stays in rupees |
| ACC022 | 01 | 02 | Automatic preference synchronization | Partial | Versioned with conflict check, picked up on open and on focus in other browsers; the AZIZ One app side is not in this code |
| ACC023 | 01 | 03 | Royal Dark theme | Built and tested, waiting for your live check | Default theme, unchanged |
| ACC024 | 01 | 03 | Royal Light theme | Partial | Applied with contrast fixes; a few older screens still have dark-only colours written into them |
| ACC025 | 01 | 03 | Midnight Blue theme | Built and tested, waiting for your live check | Theme colours on all shells (browser) |
| ACC026 | 01 | 03 | Pure Black theme | Built and tested, waiting for your live check | Theme colours on all shells (browser) |
| ACC027 | 01 | 03 | System theme detection | Built and tested, waiting for your live check | System follows the device light/dark setting and its changes (unit) |
| ACC028 | 01 | 03 | Font size adjustment | Built and tested, waiting for your live check | 4 sizes, whole page scales, no overflow at 320-1440 px on the Account page (browser) |
| ACC029 | 01 | 03 | Compact dashboard mode | Built and tested, waiting for your live check | Compact spacing; buttons stay at least 44 px |
| ACC030 | 01 | 03 | Comfortable dashboard mode | Built and tested, waiting for your live check | Comfortable is the default |
| ACC031 | 01 | 03 | Favourite module pinning | Built and tested, waiting for your live check | Pin from inside any school module; Favourites tab first; locked modules removed by themselves |
| ACC032 | 01 | 03 | Reduced animation mode | Built and tested, waiting for your live check | Follows the device or your choice; animations switched off |
| ACC033 | 02 | 04 | Change password | Not started |  |
| ACC034 | 02 | 04 | Password reset | Not started |  |
| ACC035 | 02 | 04 | Password strength indicator | Not started |  |
| ACC036 | 02 | 04 | Two-factor authentication | Existing, to verify in its Mark | Super Admin already uses TOTP two-factor; for everyone needs Identity Platform (Mark 02) |
| ACC037 | 02 | 04 | Authenticator app support | Existing, to verify in its Mark | Super Admin TOTP exists (Mark 02) |
| ACC038 | 02 | 04 | Passkey authentication | Existing, to verify in its Mark | Passkey sign-in already exists (Mark 02 to verify) |
| ACC039 | 02 | 04 | Google account linking | Not started |  |
| ACC040 | 02 | 04 | Recovery email | Not started |  |
| ACC041 | 02 | 04 | Recovery codes | Not started |  |
| ACC042 | 02 | 04 | Recent login history | Existing, to verify in its Mark | Login history already recorded (authaudit) (Mark 02) |
| ACC043 | 02 | 04 | Suspicious login alerts | Not started |  |
| ACC044 | 02 | 04 | Security activity history | Not started |  |
| ACC045 | 02 | 04 | Account security assessment | Not started |  |
| ACC046 | 02 | 04 | Reauthentication for sensitive actions | Not started |  |
| ACC047 | 02 | 04 | Compromised account recovery | Not started |  |
| ACC048 | 02 | 05 | Active device list | Existing, to verify in its Mark | Devices and sessions list exists (Mark 02) |
| ACC049 | 02 | 05 | Current device identification | Not started |  |
| ACC050 | 02 | 05 | Last active timestamp | Not started |  |
| ACC051 | 02 | 05 | Browser and operating system | Not started |  |
| ACC052 | 02 | 05 | Individual session revocation | Existing, to verify in its Mark | Per-device sign-out exists in the UI; backend enforcement to be proven (Mark 02) |
| ACC053 | 02 | 05 | Sign out all other devices | Existing, to verify in its Mark | "Sign out everywhere" exists (Mark 02) |
| ACC054 | 02 | 05 | Trusted device management | Not started |  |
| ACC055 | 02 | 05 | Session expiration controls | Existing, to verify in its Mark | No automatic sign-out by your rule of 23 Dec (Mark 02) |
| ACC056 | 02 | 06 | Linked school workspaces | Existing, to verify in its Mark | Workspace list exists (myWorkspaces) (Mark 02) |
| ACC057 | 02 | 06 | Linked coaching centres | Existing, to verify in its Mark | Workspace list exists (Mark 02) |
| ACC058 | 02 | 06 | Personal tuition workspace | Existing, to verify in its Mark | Tuition workspace exists (Mark 02) |
| ACC059 | 02 | 06 | Multiple authorized roles | Not started |  |
| ACC060 | 02 | 06 | Workspace switching | Existing, to verify in its Mark | Workspace switch exists (Mark 02) |
| ACC061 | 02 | 06 | Role switching | Not started |  |
| ACC062 | 02 | 06 | Pending invitations | Existing, to verify in its Mark | Teacher invitations exist (Mark 02) |
| ACC063 | 02 | 06 | Accept invitation | Existing, to verify in its Mark | Accept invitation exists (Mark 02) |
| ACC064 | 02 | 06 | Decline invitation | Existing, to verify in its Mark | Decline invitation exists (Mark 02) |
| ACC065 | 02 | 06 | Leave workspace with safeguards | Not started |  |
| ACC066 | 02 | 06 | Membership history | Not started |  |
| ACC067 | 02 | 06 | Workspace-specific permissions | Not started |  |
| ACC068 | 03 | 07 | Current subscription plan | Existing, to verify in its Mark | Plan board and plan facts exist (Mark 03) |
| ACC069 | 03 | 07 | Subscription status | Existing, to verify in its Mark | Trial, active, read-only states exist (Mark 03) |
| ACC070 | 03 | 07 | Renewal date | Existing, to verify in its Mark | Renewal date exists (Mark 03) |
| ACC071 | 03 | 07 | Remaining subscription period | Not started |  |
| ACC072 | 03 | 07 | Feature entitlement list | Existing, to verify in its Mark | Plan locks exist (Mark 03) |
| ACC073 | 03 | 07 | Student capacity usage | Not started |  |
| ACC074 | 03 | 07 | Staff capacity usage | Not started |  |
| ACC075 | 03 | 07 | Storage capacity usage | Not started |  |
| ACC076 | 03 | 07 | Compare subscription plans | Existing, to verify in its Mark | Plan comparison board exists (Mark 03) |
| ACC077 | 03 | 07 | Upgrade subscription | Existing, to verify in its Mark | Upgrade exists (Mark 03) |
| ACC078 | 03 | 07 | Downgrade subscription | Not started |  |
| ACC079 | 03 | 07 | Cancel or manage renewal | Not started |  |
| ACC080 | 03 | 08 | Subscription payment history | Existing, to verify in its Mark | Invoices and payments exist (Mark 03) |
| ACC081 | 03 | 08 | Download invoices | Existing, to verify in its Mark | Invoice PDF exists (Mark 03) |
| ACC082 | 03 | 08 | Download payment receipts | Not started |  |
| ACC083 | 03 | 08 | One-time setup fee history | Existing, to verify in its Mark | Setup fee invoices exist (Mark 03) |
| ACC084 | 03 | 08 | Upcoming payment amount | Not started |  |
| ACC085 | 03 | 08 | Billing cycle information | Not started |  |
| ACC086 | 03 | 08 | Billing address management | Not started |  |
| ACC087 | 03 | 08 | GST information, where applicable | Not started |  |
| ACC088 | 03 | 08 | Authorized payment mandate management | Blocked | Waiting for Razorpay website approval and Live keys |
| ACC089 | 03 | 08 | Failed payment retry | Not started |  |
| ACC090 | 03 | 08 | Refund request | Existing, to verify in its Mark | Refund workflow exists (Mark 03) |
| ACC091 | 03 | 08 | Refund status tracking | Not started |  |
| ACC092 | 03 | 09 | In-app notifications | Existing, to verify in its Mark | Notification inbox exists (Mark 03) |
| ACC093 | 03 | 09 | Email notifications | Not started |  |
| ACC094 | 03 | 09 | Push notifications | Existing, to verify in its Mark | Push tokens exist (Mark 03) |
| ACC095 | 03 | 09 | Fee reminders | Not started |  |
| ACC096 | 03 | 09 | Attendance notifications | Not started |  |
| ACC097 | 03 | 09 | Academic notifications | Not started |  |
| ACC098 | 03 | 09 | Subscription reminders | Not started |  |
| ACC099 | 03 | 09 | Security notifications | Not started |  |
| ACC100 | 03 | 09 | Product announcements | Not started |  |
| ACC101 | 03 | 09 | Notification frequency preferences | Not started |  |
| ACC102 | 04 | 10 | Export personal information | Not started |  |
| ACC103 | 04 | 10 | Download account activity | Not started |  |
| ACC104 | 04 | 10 | Data correction request | Not started |  |
| ACC105 | 04 | 10 | Account deletion request | Not started |  |
| ACC106 | 04 | 10 | Account deactivation request | Not started |  |
| ACC107 | 04 | 10 | Deletion request tracking | Not started |  |
| ACC108 | 04 | 10 | Consent management | Not started |  |
| ACC109 | 04 | 10 | Marketing opt-out | Not started |  |
| ACC110 | 04 | 10 | Data retention information | Not started |  |
| ACC111 | 04 | 10 | Authorized institutional data export | Not started |  |
| ACC112 | 04 | 11 | Privacy Policy | Existing, to verify in its Mark | Published policy pages exist (Mark 04) |
| ACC113 | 04 | 11 | Terms & Conditions | Existing, to verify in its Mark | Published (Mark 04) |
| ACC114 | 04 | 11 | Refund & Cancellation Policy | Existing, to verify in its Mark | Published (Mark 04) |
| ACC115 | 04 | 11 | Digital Service Delivery Policy | Existing, to verify in its Mark | Published (Mark 04) |
| ACC116 | 04 | 11 | Accepted policy versions | Existing, to verify in its Mark | Policy acceptance exists (Mark 04) |
| ACC117 | 04 | 11 | Policy change notifications | Not started |  |
| ACC118 | 04 | 11 | Privacy grievance request | Not started |  |
| ACC119 | 04 | 11 | Cookie and tracking preferences | Not started |  |
| ACC120 | 04 | 12 | AZIZ One launch announcement | Not started | Mark 04; the AZIZ One Android app code is not in this repository, so only the website side can be built here |
| ACC121 | 04 | 12 | Synchronized launch countdown | Not started | Mark 04; the AZIZ One Android app code is not in this repository, so only the website side can be built here |
| ACC122 | 04 | 12 | Role-specific app preview | Not started | Mark 04; the AZIZ One Android app code is not in this repository, so only the website side can be built here |
| ACC123 | 04 | 12 | Early access registration | Not started | Mark 04; the AZIZ One Android app code is not in this repository, so only the website side can be built here |
| ACC124 | 04 | 12 | Connected mobile devices | Not started | Mark 04; the AZIZ One Android app code is not in this repository, so only the website side can be built here |
| ACC125 | 04 | 12 | Mobile MPIN management | Not started | Mark 04; the AZIZ One Android app code is not in this repository, so only the website side can be built here |
| ACC126 | 04 | 12 | Biometric authentication guidance | Not started | Mark 04; the AZIZ One Android app code is not in this repository, so only the website side can be built here |
| ACC127 | 04 | 12 | Website and app preference synchronization | Not started | Mark 04; the AZIZ One Android app code is not in this repository, so only the website side can be built here |
| ACC128 | 04 | 12 | App version information | Not started | Mark 04; the AZIZ One Android app code is not in this repository, so only the website side can be built here |
| ACC129 | 04 | 12 | Official app download link after release | Not started | Mark 04; the AZIZ One Android app code is not in this repository, so only the website side can be built here |
| ACC130 | 05 | 13 | Help centre | Not started |  |
| ACC131 | 05 | 13 | Create support ticket | Existing, to verify in its Mark | Support tickets exist (Mark 05) |
| ACC132 | 05 | 13 | My support tickets | Existing, to verify in its Mark | Support tickets exist (Mark 05) |
| ACC133 | 05 | 13 | Ticket status tracking | Not started |  |
| ACC134 | 05 | 13 | Technical support | Not started |  |
| ACC135 | 05 | 13 | Billing support | Not started |  |
| ACC136 | 05 | 13 | Request a demonstration | Not started |  |
| ACC137 | 05 | 13 | Feature request and feedback | Not started |  |
| ACC138 | 05 | 14 | High-contrast mode | Not started |  |
| ACC139 | 05 | 14 | Keyboard navigation | Not started |  |
| ACC140 | 05 | 14 | Screen reader compatibility | Not started |  |
| ACC141 | 05 | 14 | Large text mode | Not started |  |
| ACC142 | 05 | 14 | Accessible focus indicators | Not started |  |
| ACC143 | 05 | 15 | Global account directory | Existing, to verify in its Mark | Super Admin directory exists (Mark 05) |
| ACC144 | 05 | 15 | Account status management | Existing, to verify in its Mark | Suspend / activate exists (Mark 05) |
| ACC145 | 05 | 15 | Authorized session revocation | Not started |  |
| ACC146 | 05 | 15 | Account security event monitoring | Not started |  |
| ACC147 | 05 | 15 | Account recovery assistance | Not started |  |
| ACC148 | 05 | 15 | Data and deletion request management | Not started |  |
| ACC149 | 05 | 15 | Global account configuration | Not started |  |
| ACC150 | 05 | 15 | Administrative audit history | Existing, to verify in its Mark | Super Admin audit log exists (Mark 05) |

## Totals (Mark 01 delivered in batch 16)

- Not started: 80
- Existing, to verify in its Mark: 37
- Built and tested, waiting for your live check: 22
- Partial: 9
- Blocked: 2

Verified so far: 0 of 150 (0%). After your live check of Mark 01: 22 of 150 (14.7%).

Files (batch 16): functions/account-centre.js, functions/auid.js (USR type), functions/gate.js (account-centre bucket), functions/index.js (accountCentre, default workspace in resolveMySchools), public/account.html, public/account.mjs, public/prefs-apply.mjs, public/account-menu.mjs, public/ui.mjs (favourites, landing, clock), public/sign-in.mjs, public/institution.mjs, public/teacher-ui.mjs, public/admin.mjs and their HTML pages, .htaccess, tests/account-centre.test.mjs.
Tests: node --test tests/account-centre.test.mjs (7 pass) and the same on the Firestore emulator (8 pass); full suite 1654 pass, 158 old failures, 0 new.
