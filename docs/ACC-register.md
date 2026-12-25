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
| ACC068 | 03 | 07 | Current subscription plan | Built and tested, waiting for your live check | Plan read from billing/main and the published plans, free trial and tuition/coaching free plan included (emulator) |
| ACC069 | 03 | 07 | Subscription status | Built and tested, waiting for your live check | Real states: trial, trial ended, active, payment late, grace, suspended, cancelled; the 7 grace days shown (emulator) |
| ACC070 | 03 | 07 | Renewal date | Built and tested, waiting for your live check | Stored renewal date; says whether AZIZ makes a renewal bill, card AutoPay renews, or it is paid by hand (emulator) |
| ACC071 | 03 | 07 | Remaining subscription period | Built and tested, waiting for your live check | Days left worked out on the server from the stored date (trial end, renewal or stopped-renewal end), never stretched in the browser (unit) |
| ACC072 | 03 | 07 | Feature entitlement list | Built and tested, waiting for your live check | Features of the plan from the plan registry, plus anything AZIZ switched on or off for the school; the server still checks on every action |
| ACC073 | 03 | 07 | Student capacity usage | Built and tested, waiting for your live check | Students counted vs the plan limit; no limit shown as no limit (emulator) |
| ACC074 | 03 | 07 | Staff capacity usage | Built and tested, waiting for your live check | Staff counted vs the plan limit (emulator) |
| ACC075 | 03 | 07 | Storage capacity usage | Built and tested, waiting for your live check | Measured storage (files + backups) with the date it was counted and how (emulator) |
| ACC076 | 03 | 07 | Compare subscription plans | Built and tested, waiting for your live check | The school's own prices per cycle, setup fee and GST note, from the existing plan board |
| ACC077 | 03 | 07 | Upgrade subscription | Partial | Links to the existing plan page, which shows the exact amount, takes the payment and opens the plan once Razorpay confirms. Live check needed with a test payment |
| ACC078 | 03 | 07 | Downgrade subscription | Built and tested, waiting for your live check | Preview of features lost and limits passed before saving; refused when over the limit; applied on the renewal date by the existing scheduler; can be undone (emulator). Plans paid for 3-12 months: by support |
| ACC079 | 03 | 07 | Cancel or manage renewal | Built and tested, waiting for your live check | Stop renewal at the end of the paid period with a tick and fresh sign-in; same records as the Super Admin's cancellation; Keep renewing undoes it; nothing deleted, no refund started (emulator) |
| ACC080 | 03 | 08 | Subscription payment history | Built and tested, waiting for your live check | Bills from AZIZ to the school only (owner only; parents and staff cannot see them); school fees kept apart (emulator) |
| ACC081 | 03 | 08 | Download invoices | Built and tested, waiting for your live check | Invoice PDF through the existing maker; billing details frozen on the invoice the first time it is issued |
| ACC082 | 03 | 08 | Download payment receipts | Built and tested, waiting for your live check | Receipt PDF only for a payment AZIZ verified; a pending payment has no receipt (emulator) |
| ACC083 | 03 | 08 | One-time setup fee history | Built and tested, waiting for your live check | Setup fee lines from the first bill, waived ones marked (unit, emulator) |
| ACC084 | 03 | 08 | Upcoming payment amount | Built and tested, waiting for your live check | Bills owed now from real invoices; next renewal shown as an estimate until its bill exists (emulator) |
| ACC085 | 03 | 08 | Billing cycle information | Built and tested, waiting for your live check | How often, this period, status, grace days, how renewal works |
| ACC086 | 03 | 08 | Billing address management | Built and tested, waiting for your live check | Billing details saved with a fresh sign-in; invoices already issued keep the old details (emulator) |
| ACC087 | 03 | 08 | GST information, where applicable | Built and tested, waiting for your live check | GSTIN shape and check character tested, state must match; printed on invoices issued later; old invoices never changed; tax rate comes from AZIZ's GST settings (unit, emulator) |
| ACC088 | 03 | 08 | Authorized payment mandate management | Blocked | Card/UPI AutoPay waits for Razorpay live approval; the page says so honestly |
| ACC089 | 03 | 08 | Failed payment retry | Built and tested, waiting for your live check | Pay again reuses the open Razorpay order or records a payment Razorpay already took, so one bill can never be charged twice. Live check needed with a test payment |
| ACC090 | 03 | 08 | Refund request | Built and tested, waiting for your live check | Owner asks with a reason and a tick; goes into the Super Admin's existing refund list as Requested; the same press twice is one request; a second open request refused (emulator) |
| ACC091 | 03 | 08 | Refund status tracking | Built and tested, waiting for your live check | Waiting for AZIZ, approved, being paid, refunded, not approved, failed, from the refund records (emulator) |
| ACC092 | 03 | 09 | In-app notifications | Built and tested, waiting for your live check | Messages from AZIZ to owners with read and unread, owner only (emulator) |
| ACC093 | 03 | 09 | Email notifications | Partial | AZIZ sends email only for security alerts today; choices are saved for later. Parents' fee and attendance messages are sent by each school its own way |
| ACC094 | 03 | 09 | Push notifications | Built and tested, waiting for your live check | Phone notifications follow the person's choices; turning them all off removes the phone address; signing out on a phone removes only that phone's address (emulator) |
| ACC095 | 03 | 09 | Fee reminders | Built and tested, waiting for your live check | Fee reminder phone notifications carry the fees category and follow the parent's choice; sent only to that student's family as before |
| ACC096 | 03 | 09 | Attendance notifications | Partial | The choice is saved, but AZIZ has no automatic attendance phone notification yet; schools message parents their own way |
| ACC097 | 03 | 09 | Academic notifications | Built and tested, waiting for your live check | School notices sent to phones carry the academic category and follow the person's choice |
| ACC098 | 03 | 09 | Subscription reminders | Built and tested, waiting for your live check | Plan and payment messages go only to the owner's inbox; kept apart from other messages |
| ACC099 | 03 | 09 | Security notifications | Built and tested, waiting for your live check | Security alerts cannot be switched off and ignore quiet hours; new-device emails always sent (unit) |
| ACC100 | 03 | 09 | Product announcements | Built and tested, waiting for your live check | AZIZ news is off unless the person turns it on; hidden from the inbox when off (unit, emulator) |
| ACC101 | 03 | 09 | Notification frequency preferences | Built and tested, waiting for your live check | Per-category phone/email choices and personal quiet hours, saved with a version so an old copy cannot overwrite; existing message IDs stop repeats (unit, emulator) |
| ACC102 | 04 | 10 | Export personal information | Built and tested, waiting for your live check | One file of everything AZIZ keeps about the person's own account, after a fresh sign-in; made on request and sent straight back, nothing stored, so no link can leak; recorded (emulator) |
| ACC103 | 04 | 10 | Download account activity | Built and tested, waiting for your live check | Own sign-in and security events as a CSV; networks already shortened; spreadsheet-formula safe (emulator) |
| ACC104 | 04 | 10 | Data correction request | Built and tested, waiting for your live check | Own fields edited directly in Personal profile; school-kept details go as a correction request to the existing privacy list for that school (emulator) |
| ACC105 | 04 | 10 | Account deletion request | Built and tested, waiting for your live check | Fresh sign-in, impact preview (what goes, what stays), tick; refused for the only school owner, a centre owner, a Super Admin and a student; goes to the existing privacy list, which closes a deletion only after kept records are checked (emulator) |
| ACC106 | 04 | 10 | Account deactivation request | Built and tested, waiting for your live check | Switches personal sign-in off and signs out every device at once; nothing deleted; same blockers; coming back through support with a check (emulator) |
| ACC107 | 04 | 10 | Deletion request tracking | Built and tested, waiting for your live check | Own requests with status, answer-by date (30 days), late flag, notes; withdraw while not started (emulator) |
| ACC108 | 04 | 10 | Consent management | Built and tested, waiting for your live check | AZIZ news and early access kept apart from contract acceptances, off by default, with wording version and history (unit, emulator) |
| ACC109 | 04 | 10 | Marketing opt-out | Built and tested, waiting for your live check | Saying no to AZIZ news switches it off in the app, on the phone and by email at once; there is no queued marketing to cancel today (emulator) |
| ACC110 | 04 | 10 | Data retention information | Built and tested, waiting for your live check | AZIZ's retention periods (Super Admin setting or standard), what the law keeps, and the contact |
| ACC111 | 04 | 10 | Authorized institutional data export | Built and tested, waiting for your live check | School owner only, reason required, chosen areas only, from last night's copy, legal hold respected, sent straight back and recorded; very large exports go through support (emulator) |
| ACC112 | 04 | 11 | Privacy Policy | Built and tested, waiting for your live check | Link to the published Privacy Policy with its version and date; English only, said plainly |
| ACC113 | 04 | 11 | Terms & Conditions | Built and tested, waiting for your live check | Link to the published Terms with version and date |
| ACC114 | 04 | 11 | Refund & Cancellation Policy | Built and tested, waiting for your live check | Link to the published Refund and Cancellation Policy; says that parents' fees follow the school's own rules |
| ACC115 | 04 | 11 | Digital Service Delivery Policy | Built and tested, waiting for your live check | Link to the published Digital Service Delivery Policy and support |
| ACC116 | 04 | 11 | Accepted policy versions | Built and tested, waiting for your live check | Only acceptances AZIZ recorded (school owner agreement, tuition/coaching registration), with version and date; none made up for anyone else (emulator) |
| ACC117 | 04 | 11 | Policy change notifications | Built and tested, waiting for your live check | An older accepted version is flagged and the owner is sent to the existing accept step in the school app (emulator) |
| ACC118 | 04 | 11 | Privacy grievance request | Built and tested, waiting for your live check | Privacy complaint into the existing restricted privacy list; a student needs a parent or guardian to know (emulator) |
| ACC119 | 04 | 11 | Cookie and tracking preferences | Built and tested, waiting for your live check | AZIZ uses no advertising, analytics or tracking cookies (checked in the pages); only essential storage, listed; any future optional tracking stays off until agreed (unit) |
| ACC120 | 04 | 12 | AZIZ One launch announcement | Partial | Website: name, status and a line for the person's role from the published business settings. The app itself is not in this repository |
| ACC121 | 04 | 12 | Synchronized launch countdown | Built and tested, waiting for your live check | One launch date set by the Super Admin (new setting, India time); the page counts down on its own clock and never asks the server every second (emulator) |
| ACC122 | 04 | 12 | Role-specific app preview | Partial | No approved app preview exists yet; the page says so instead of inventing one |
| ACC123 | 04 | 12 | Early access registration | Built and tested, waiting for your live check | Early access is one choice kept with the account (no separate list, nothing about children) (emulator) |
| ACC124 | 04 | 12 | Connected mobile devices | Partial | Shows AZIZ One phones from the devices list; none can appear until the app signs in |
| ACC125 | 04 | 12 | Mobile MPIN management | Built and tested, waiting for your live check | Guidance only: the app PIN is set and reset on the phone after signing in again; never sent to or stored by the website |
| ACC126 | 04 | 12 | Biometric authentication guidance | Built and tested, waiting for your live check | Guidance only: Android checks fingerprint and face; AZIZ never gets the picture |
| ACC127 | 04 | 12 | Website and app preference synchronization | Partial | Website keeps theme, language, formats and notification choices on the server with a version; the app side is not in this repository |
| ACC128 | 04 | 12 | App version information | Partial | Shows the version a phone reports; nothing to show until the app reports one |
| ACC129 | 04 | 12 | Official app download link after release | Built and tested, waiting for your live check | Google Play link only when the Super Admin marks the app Available with a checked play.google.com link; a finished countdown alone shows nothing (emulator) |
| ACC130 | 05 | 13 | Help centre | Partial | Help by topic for the person's roles, linking the account sections and the published site pages; English only; AZIZ has no written help articles yet |
| ACC131 | 05 | 13 | Create support ticket | Built and tested, waiting for your live check | Signed-in request into the existing ticket list (same reference format, timeline, emails, Super Admin Enquiries); the same press twice is one ticket; 10 a day per person (emulator) |
| ACC132 | 05 | 13 | My support tickets | Partial | Own tickets only (emulator). A school owner seeing tickets raised by his staff needs delegated access, not built |
| ACC133 | 05 | 13 | Ticket status tracking | Built and tested, waiting for your live check | Real timeline: received, status changes, AZIZ replies, own messages; internal notes and the team member's name are never shown; adding a message reopens it (emulator) |
| ACC134 | 05 | 13 | Technical support | Built and tested, waiting for your live check | Technical category with optional, ticked sharing of safe browser facts only (browser, screen, page, language, time zone) (emulator) |
| ACC135 | 05 | 13 | Billing support | Built and tested, waiting for your live check | Only a bill number or Razorpay payment id; card numbers, PINs, OTPs, CVVs and passwords are refused before saving (unit, emulator) |
| ACC136 | 05 | 13 | Request a demonstration | Built and tested, waiting for your live check | Demonstration request through the same ticket flow with acknowledgement email and daily limit |
| ACC137 | 05 | 13 | Feature request and feedback | Built and tested, waiting for your live check | New "Feature request or feedback" topic in the same ticket list (also on the website contact form); no second store |
| ACC138 | 05 | 14 | High-contrast mode | Built and tested, waiting for your live check | All four themes measured on Security, Privacy, Help, Data and AZIZ One: every text 4.5:1 or better (lowest 5.04); Royal Light gold buttons, ticks and red text fixed |
| ACC139 | 05 | 14 | Keyboard navigation | Built and tested, waiting for your live check | Skip link, Tab order, Enter and Space, Escape closes dialogs and menus, focus returns to the button that opened a dialog (account page, confirm box, two-step box) |
| ACC140 | 05 | 14 | Screen reader compatibility | Built and tested, waiting for your live check | Labelled fields and dialogs, errors announced at once (alert), other messages politely (status), countdown not read out every second |
| ACC141 | 05 | 14 | Large text mode | Built and tested, waiting for your live check | At 200% zoom (640 px wide) Help, Data, Billing and Notifications have no sideways scroll or cut-off controls |
| ACC142 | 05 | 14 | Accessible focus indicators | Built and tested, waiting for your live check | Two-tone focus ring (gold outside, dark inside) on every control in every theme; red ring on destructive buttons |
| ACC143 | 05 | 15 | Global account directory | Built and tested, waiting for your live check | Super Admin > Users and growth > People accounts: search by full email, account number or AZIZ ID, or page through everyone; minimal fields and last change (unit, emulator) |
| ACC144 | 05 | 15 | Account status management | Built and tested, waiting for your live check | Switch sign-in off or on with an optional note, recent two-step sign-in, never self or another Super Admin; places and records untouched; audited (emulator) |
| ACC145 | 05 | 15 | Authorized session revocation | Built and tested, waiting for your live check | Sign out of every device through Firebase; the screen says it cannot end just one device (emulator) |
| ACC146 | 05 | 15 | Account security event monitoring | Built and tested, waiting for your live check | Security events of the person (networks shortened) with alerts for many wrong attempts or many new devices (emulator) |
| ACC147 | 05 | 15 | Account recovery assistance | Built and tested, waiting for your live check | Reset link sent only to the person's own email and never shown; remove a lost authenticator app after ticking that it was checked (emulator) |
| ACC148 | 05 | 15 | Data and deletion request management | Built and tested, waiting for your live check | Carries out a deletion request only when it is In progress in the privacy list, blocked for school owners; deletes personal data only, keeps school and money records; closes the request (emulator) |
| ACC149 | 05 | 15 | Global account configuration | Partial | AZIZ-wide starting preferences, versioned, under each person's own choice (emulator). Sign-in methods are switched in the Firebase console, not here |
| ACC150 | 05 | 15 | Administrative audit history | Built and tested, waiting for your live check | Account actions read from the existing append-only audit trail (server-written only); full trail in Security > Audit log (emulator) |

## Totals (after batch 20: all five Marks)

- Built and tested, waiting for your live check: 123
- Partial: 23
- Blocked: 4

Verified so far: 0 of 150, until your live checks.

Batch 16: Mark 01. Batch 17: Mark 02. Batch 18: Mark 03. Batch 19 and 19b: Mark 04. Batch 20: Mark 05 (accountSupport and adminAccounts; support-enquiry.js signed-in tickets; account-admin.js; Super Admin People accounts screen; accessibility fixes in account.html and prefs-apply.mjs). Tests: tests/account-mark5.test.mjs (3 + emulator 1).
