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
| ACC033 | 02 | 04 | Change password | Built and tested, waiting for your live check | Firebase re-sign-in then updatePassword; password never stored or logged; change recorded only when the sign-in system shows it (emulator) |
| ACC034 | 02 | 04 | Password reset | Built and tested, waiting for your live check | Firebase reset email; the same answer whether or not the email exists |
| ACC035 | 02 | 04 | Password strength indicator | Built and tested, waiting for your live check | Live checklist from Firebase validatePassword, so it matches the rules really enforced |
| ACC036 | 02 | 04 | Two-factor authentication | Built and tested, waiting for your live check | Authenticator-app two-step sign-in for every role through Firebase; tuition, coaching and teacher sign-in now ask for the code. Live check needed with a real phone |
| ACC037 | 02 | 04 | Authenticator app support | Built and tested, waiting for your live check | TOTP enrol (QR + key, shown once), confirm, turn off after re-sign-in. Live check needed with a real phone |
| ACC038 | 02 | 04 | Passkey authentication | Built and tested, waiting for your live check | Existing passkeys listed, added and removed (removal needs a fresh sign-in) |
| ACC039 | 02 | 04 | Google account linking | Built and tested, waiting for your live check | linkWithPopup after re-sign-in; a Google account used by another AZIZ account is refused, never merged |
| ACC040 | 02 | 04 | Recovery email | Built and tested, waiting for your live check | 6-digit code to the second address, hashed, 10 minutes, 5 tries; never a sign-in method (emulator) |
| ACC041 | 02 | 04 | Recovery codes | Blocked | Firebase has no recovery codes for authenticator apps; AZIZ will not invent a bypass. Recovery goes through passkey or verified support |
| ACC042 | 02 | 04 | Recent login history | Built and tested, waiting for your live check | From the existing sign-in history (authEvents): device, masked network, time |
| ACC043 | 02 | 04 | Suspicious login alerts | Built and tested, waiting for your live check | Email when a new device signs in to an account that already had one, at most once in 6 hours; wording says it is a notice, not proof (emulator) |
| ACC044 | 02 | 04 | Security activity history | Built and tested, waiting for your live check | Password, two-step, Google link/unlink, recovery email, self-recovery, devices, passkeys - only changes the server can see are recorded (emulator) |
| ACC045 | 02 | 04 | Account security assessment | Built and tested, waiting for your live check | Checklist of 5 real settings, no score (unit) |
| ACC046 | 02 | 04 | Reauthentication for sensitive actions | Built and tested, waiting for your live check | Password, Google and authenticator-code confirmation before password, email, two-step, Google, passkey removal, recovery, leaving and self-recovery; server checks the sign-in is under 10 minutes old (emulator) |
| ACC047 | 02 | 04 | Compromised account recovery | Built and tested, waiting for your live check | Change password, sign out every device (this one too), list the places to review; nobody at AZIZ can see a password (emulator) |
| ACC048 | 02 | 05 | Active device list | Built and tested, waiting for your live check | Existing device list shown inside the Account Centre |
| ACC049 | 02 | 05 | Current device identification | Built and tested, waiting for your live check | Matched by the private device number kept in the browser, not the name |
| ACC050 | 02 | 05 | Last active timestamp | Built and tested, waiting for your live check | Last active shown in your time zone; the heartbeat is limited to once a minute |
| ACC051 | 02 | 05 | Browser and operating system | Built and tested, waiting for your live check | Coarse browser and system name, labelled a best guess |
| ACC052 | 02 | 05 | Individual session revocation | Partial | One device is told to sign itself out the next time it opens AZIZ. The server cannot force it sooner because pages read the database directly; true per-device cut-off needs a redesign |
| ACC053 | 02 | 05 | Sign out all other devices | Built and tested, waiting for your live check | Explicit "Sign out everywhere": every sign-in ends in Firebase, this device too, then sign in again |
| ACC054 | 02 | 05 | Trusted device management | Blocked | Firebase has no safe "trust this device, skip two-step" policy, so it is not offered |
| ACC055 | 02 | 05 | Session expiration controls | Partial | Your rule of 23 Dec: no idle or time-limit sign-out. Revocation works through Sign out everywhere |
| ACC056 | 02 | 06 | Linked school workspaces | Built and tested, waiting for your live check | School memberships from the server with role |
| ACC057 | 02 | 06 | Linked coaching centres | Built and tested, waiting for your live check | Coaching memberships from the server |
| ACC058 | 02 | 06 | Personal tuition workspace | Built and tested, waiting for your live check | Own tuition workspace from the server |
| ACC059 | 02 | 06 | Multiple authorized roles | Built and tested, waiting for your live check | All memberships and roles from server records, not from the browser |
| ACC060 | 02 | 06 | Workspace switching | Built and tested, waiting for your live check | Open loads the place fresh (full page), so nothing from another place is carried over; the server re-checks on load |
| ACC061 | 02 | 06 | Role switching | Partial | All roles a place gave you are shown; each place works with its roles together, there is no separate role switch inside one place |
| ACC062 | 02 | 06 | Pending invitations | Built and tested, waiting for your live check | Teacher invitations (place, role, reply-by, expired) and school staff invitations for your email (emulator) |
| ACC063 | 02 | 06 | Accept invitation | Built and tested, waiting for your live check | Existing atomic accept with terms tick, expiry and limits (teacher); school staff invitations open the school to accept |
| ACC064 | 02 | 06 | Decline invitation | Built and tested, waiting for your live check | Decline once, repeat-safe; a school invitation can only be declined by its own email (emulator) |
| ACC065 | 02 | 06 | Leave workspace with safeguards | Built and tested, waiting for your live check | Confirm + fresh sign-in; the only school owner, students, parents and centre owners cannot leave; records stay (emulator) |
| ACC066 | 02 | 06 | Membership history | Built and tested, waiting for your live check | Joins, decided invitations and leavings from server records |
| ACC067 | 02 | 06 | Workspace-specific permissions | Built and tested, waiting for your live check | Leave and decline accept only places the server finds for your login; a typed workspace id is refused (emulator) |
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

## Totals (after batch 17: Mark 01 and Mark 02)

- Not started: 60
- Built and tested, waiting for your live check: 52
- Existing, to verify in its Mark: 22
- Partial: 12
- Blocked: 4

Verified so far: 0 of 150. After your live checks of Mark 01 and Mark 02: 52 of 150 (34.7%).

Batch 16 (Mark 01): functions/account-centre.js and the account page. Batch 17 (Mark 02): functions/account-security.js, functions/authaudit.js (new event kinds), functions/authsessions.js (new-device flag), functions/index.js (accountSecurity, new-device notice), public/mfa-step.mjs, public/account.mjs (Security, Devices, Workspaces), tuition/coaching and teacher sign-in now ask for the authenticator code. Tests: tests/account-security.test.mjs (3 + emulator 1 pass).
