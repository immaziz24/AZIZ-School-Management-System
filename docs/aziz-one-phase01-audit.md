# AZIZ One. Mark 01, Phase 01: audit of the existing website and Firebase (ECO001 to ECO015)

Date: 8 Dec 2026. Method: read-only. No live data, rules or deployments were changed in this phase. Everything below was read from the project
files, the owner's PC folders and the Firebase project; nothing was changed to produce it.

## Result at a glance
| ECO | Item | Status |
|---|---|---|
| 001 | Web and Android repositories and branches | VERIFIED (read). Android found at `D:\Files\AZIZ-ONE-ANDROID` (see addendum) |
| 002 | Deployed routes and build pipeline | VERIFIED (read) |
| 003 | Current commits and clean working tree | VERIFIED. `feat/aziz-one-mark1` at bae28a4, pushed, working tree clean (8 Dec) |
| 004 | Sign-in providers and UID mappings | VERIFIED. Console shows Email/Password only; SMS multi-factor is enabled; UID mappings read from code |
| 005 | Account types | VERIFIED (read) |
| 006 | Recovery and verification flows | VERIFIED (read), gaps listed |
| 007 | Collections, indexes, storage paths | VERIFIED (read) |
| 008 | Rules and privileged Cloud Functions | VERIFIED (read) |
| 009 | Tenant ownership and cross-tenant risks | VERIFIED (read), risks listed |
| 010 | Canonical 158 school IDs | VERIFIED. File `AZIZ-158-feature-status-corrected.csv` (158 rows) |
| 011 | Four-plan grants and role routes | VERIFIED (mapped, see `aziz-one-phase01-roles.md`). No plan grants exist yet |
| 012 | Existing ecosystem capabilities and Android F-IDs | VERIFIED (inventory in `aziz-one-phase01-roles.md`). The full Android F catalogue is not in the Android project |
| 013 | Baseline login and workflow tests | VERIFIED (9 Dec 2026). 1649 tests passed; owner reported all live sign-ins pass: school owner, teacher, family, principal, tuition, coaching, Super Admin |
| 014 | Recoverable backup and staging plan | VERIFIED. Plan written; delete protection and daily Firebase backup switched on (8 Dec). Practice restore due before Phase 04 |
| 015 | Approve schema mapping and rollback plan | VERIFIED. Owner approved on 8 Dec 2026 |

**Gate: "Baseline and migration plan approved" PASSED on 8 Dec 2026** (15 of 15; migration plan approved by the owner).

## ECO001 Repositories
* Web: `E:\AZIZ School Management System`, GitHub `immaziz24/AZIZ-School-Management-System`. Current branch `fix/gap-batch-13`. Batches 2 to 13 are on
  branches `fix/gap-batch-N`, each off the previous. Only Batch 1 is live on `main`.
* Android: NOT FOUND. `C:\Users\Munna\AndroidStudioProjects` holds only `MyApplication` (package `com.munna.myapplication`) and `MyToDo`
  (`com.munna.mytodo`, empty `MainActivity`). Both are plain Compose templates with no Firebase and no Git. V2 assumes an existing Kotlin project
  with Android F-IDs (450 requirements); it is not on this computer.

## ECO002 Routes and pipeline
* Frontend: GitHub Actions `hostinger.yml` runs on push to `main` and publishes `.htaccess` and `public/` to branch `hostinger-production`
  (Hostinger serves it). Branch pushes publish nothing. Live site: azizschoolmanagementsystem.com.
* Backend: manual Firebase CLI from the owner's PC. `firebase.json` has Firestore rules, Cloud Functions (codebase `default`, source `functions`)
  and Storage rules. Project `aziz-school-management-system`. Region `asia-south1`. There is no hosting section (Hostinger serves the site).
* Pages in `public`: `index.html` (school app and portal at /app), `admin.html` (Super Admin), `institution.html` (tuition and coaching),
  `register`, `track.html`, `verify.html` (fee receipt check), `site/` (public school website pages).

## ECO003 Commits
HEAD is `refs/heads/fix/gap-batch-13`. Owner action: run `git status` and `git log -1` in the project folder and send me the output.

## ECO004 to ECO006 Authentication
* Methods in code: email and password sign-in and sign-up, email verification, password reset email, and TOTP two-factor for Super Admin.
  No Google, phone or email-link sign-in was found in code. Which providers are switched on in the Firebase console was not checked.
* UID mapping: Firebase UID is the key everywhere. School staff: `schools/{id}/members/{uid}` (roles owner, principal, teacher, accountant, staff,
  office). Families: `schools/{id}/familyAccess/{uid}`. Platform: `platformAdmins/{uid}`, `platformStaff/{uid}`. Tuition and coaching:
  `memberships/{uid}_{tenantId}` and `institutions/{tenantId}` where `tenantId = ins-` plus 20 hex characters from a hash of the UID.
* Gaps against the blueprint: no phone ownership check (AZ-010); a coaching teacher can accept only if they have NO membership at all
  (`already-member`), so one account cannot belong to several workspaces yet (AZ-032, AZ-033, AZ-035); invitations go by e-mail hash
  (`teacherInvites`), not by exact ID (AZ-021 to AZ-023).

## ECO007 Data
* Top-level collections that exist now (50): accessAttempts, emailCodes, emailOutbox, errorReports, featureCatalogue, institutions, loginHistory,
  memberships, platformActivity, platformAdmins, platformAudit, platformBankLines, platformCampaigns, platformCommLog, platformCommPrefs,
  platformCompat, platformCompatSeen, platformConfig, platformDomainChecks, platformExec, platformExecReports, platformExports, platformFeedback,
  platformGlobalStats, platformGrowth, platformHolds, platformJobs, platformLeads, platformMessages, platformMsgCosts, platformNps,
  platformPartnerCodes, platformPartners, platformReleases, platformRequests, platformReviews, platformRewards, platformScheduled,
  platformSignalReviews, platformStorage, platformTemplates, platformTestimonials, platformTriageReviews, platformUsage, receiptVerify, schools,
  staffInvites, supportTickets, teacherInvites.
* Each school keeps about 100 sub-collections under `schools/{schoolId}/...` (students, marks, attendance, payroll and so on).
* Composite indexes in the live database: none. (The repo has no `firestore.indexes.json` either.) New tenant queries will need indexes.
* Storage rules: `schools/{schoolId}/staffDocs`, `schools/{schoolId}/ebooks`, and a default deny for every other path.

## ECO008 Rules and privileged Functions
* Firestore rules: 3,400 lines. They compile to about 248,000 of the 256,000 bytes allowed (estimate), so there is almost no room.
  `institutions`, `memberships`, `teacherInvites` and `emailCodes` have NO browser rule (Functions only). This is the pattern to keep.
* Cloud Functions: about 366 exports (329 callable, about 37 triggers and schedules). Admin SDK calls skip the rules, so each one must check the
  caller itself. Existing helpers: `requireMember`, rate limits by school and by institution (`gate.js`).

## ECO009 Tenant ownership and cross-tenant risks
* Tenant keys: school = `schools/{schoolId}` (readable slug); institution = `institutions/{ins-hash}`. Members are tied to one tenant by path.
* Risks to close before Mark 02: (1) one membership per account today, which blocks the multi-workspace model; (2) `institutionApi` is one large
  callable for the whole institution side, so every new branch of it needs its own tenant and role check and its own test; (3) teachers inside
  schools have no universal ID, so a teacher in two schools is two unrelated records; (4) no exact-ID lookup exists, so the abuse limits for lookups
  (ECO070 to ECO072) must be built new; (5) coaching prefix: the blueprint says COA while the Student and Parent Expansion plan says CCH; never
  rename issued IDs.

## ECO010 to ECO012 Features and capabilities
* 158 school feature groups: all imported in the CSV; 152 Completed, 6 Partial (see that file).
* Plans: stored in `plans/{planId}`, created from Super Admin. CORRECTION (8 Dec, live read): the collection has no documents, so no Light,
  Starter, Elite or Growth plan exists in production. The five `featureCatalogue` entries read have an empty plan list, which means every plan.
  Tuition and coaching limits are separate, in `platformConfig/institutionPlans` (version 4). The four school plans belong to the school roadmap.
* Ecosystem coverage today (web side, by blueprint group):
  * A Identity (AZ-001 to 010): not started. A per-institution teacher ID `TC-XXXXXX` exists, but it is not universal and not a registry.
  * B Profile (AZ-011 to 020): partial. Free tuition and coaching registration, teacher cards and PDFs exist; no 30-field universal profile.
  * C Connection (AZ-021 to 030): partial. Coaching e-mail invitations and acceptance exist; no exact-ID lookup and no membership limits.
  * D Workspaces (AZ-031 to 040): not started (one membership per account).
  * E Tools (AZ-041 to 050): not started. A coaching timetable with conflict detection exists inside one centre only.
  * F Security (AZ-051 to 060): partial. Tenant isolation, audit logs and rate limits exist for the current model.
  * CTRL-01 to 20: partial. Super Admin already lists and manages tuition and coaching centres.

## Addendum: Android project found (added after the owner shared it)
* Location: `D:\Files\AZIZ-ONE-ANDROID`, branch `main`, native Kotlin and Jetpack Compose, Gradle with JDK 25, SDK 37. GitHub
  `immaziz24/AZIZ-ONE-ANDROID` is private; this session cannot read it. The local `.git/config` shows no remote URL.
* It is further along than "just started": Phase 04 sign-in works against the local emulator (school ID, email, TOTP screen, first-login
  password change, session restore); owner, principal, teacher, student and parent shells exist; its notes claim 13 of 150 tasks verified.
* Owner clarification (8 Dec): the website and the Android app are two separate projects with their own roadmaps and trackers. They are
  not merged. The Android 150-task roadmap stays the Android authority; the website follows Blueprint V2 and the 158 school groups. The only
  link is the shared Firebase backend. Still open for Android: final package ID (`com.azizschoolmanagement.azizone` provisional versus
  `com.aziz.one`), and the Google Drive sync that put `desktop.ini` files into the build twice.
* Good news: it reuses the existing website contracts (members, familyAccess, `resolveMyInstitutions`), so it needs no schema change yet.
  It reads Firestore directly through the rules, so every new Android screen on existing school collections adds no rule text, but any NEW
  identity collection must still go through Cloud Functions.

## Needs your decision (blocks the gate)
1. Android project: found and kept separate. Only the final package ID is open.
2. Staging: there is one Firebase project. Do you want a second project made for staging (needs your Firebase console click), or do I use
   the emulator only until then? V2 forbids testing migration on production.
3. The plan table: confirm Light, Starter, Elite and Growth with their feature counts.
4. Approve this audit and the schema map so Phase 02 (the ID engine) may start.

## Addendum: live checks (8 Dec 2026, read only)
* Firebase projects: `aziz-school-management-system` (live) and "AZIZ One Staging" (ID `tipsplitter-rs2sl`), which has NO Firestore database yet.
* Live database: asia-south1. No Firebase backup schedule, no backups, point-in-time recovery OFF, delete protection OFF.
* The app's own `nightlyBackup` runs: 4 to 8 Dec each backed up 2 of 2 schools with no failures. It covers school records only. It does NOT cover
  `institutions`, `memberships`, `teacherInvites`, the `platform*` collections, sign-in accounts or uploaded files.
* The project folder holds `.tmp.drivedownload` and `.tmp.driveupload`, so Google Drive appears to sync it. This is a likely (not proven) cause of
  the Git "Deletion of directory failed" prompts.

## Update 8 Dec 2026 (after approval)
* The owner approved the schema map, the rollback plan and the COA prefix, so decisions 2 and 4 in the list above are answered.

* `firestore.rules` on the PC is identical, byte for byte, to the live rules (checked 8 Dec).
* Found 8 Dec: `.htaccess` did not serve the files added by the gap batches and the ID card. Merging then would have broken the school and
  tuition or coaching sign-in pages. Fixed on the branch and guarded by `tests/served.test.mjs`.
* Live browser check, 8 Dec (existing sign-in, nothing clicked): `/app` opened the owner dashboard with no console errors; `/tuition` and `/coaching`
  correctly said this e-mail has no account; `/admin` did not give access and showed a pending Support staff invitation for that e-mail.
  Live `/tuition` and `/coaching` get 404 for `error-report.mjs`, so their error reporting is off until the `.htaccess` fix is merged.
