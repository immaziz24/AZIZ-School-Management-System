# AZIZ One Mark 4, Phases 14 to 16: website and backend evidence

Tests: `node --test tests/mark4.test.mjs` (17 tests). New data is Functions-only (no browser rules): passportShares, teacherPortfolioConsent, employmentCertRequests, biometricDevices. Attendance uses the school's existing staffCheckins, staffSelfies and settings records.

## Phase 14 (earnings and ID card): earnings.js, passport.js
- ECO196 salary paid and pending: teacherEarnings. ECO197 private tuition collections and expenses (only where the teacher owns the account).
- ECO198 verified (gateway) versus manual flags and labels. ECO200 cash received less expenses. ECO201 teacherEarningsExport (CSV, source on every row, formulas defused).
- ECO202/203 teacherPassport: approved fields, status, non-government notice. ECO204 QR link via teacherPassportShare (PNG/PDF drawn by the app from this data).
- ECO205 passportVerify: minimum data, expiring, cancellable, secret never stored. ECO206 teacherPortfolioConsent + institutionTeacherPortfolio. ECO207 teacherCertRequest + institution/school CertRequestList/Decide.
- ECO208 totals re-checked against source records. ECO209 no institution route to earnings; request carries no teacher number. ECO210 ended membership removes workplaces from the passport at once.

## Phase 15 (alerts and smart attendance): attendance.js
- ECO211 teacherDeviceScope (register for workplaces held, revoke, list). ECO212 routeTokens used by sendTeacherPush: workplace alerts reach only that workplace's devices.
- ECO214 QR, ECO217 selfie, ECO218 consent, ECO219 time and place per shift and location policy, all through teacherAttendanceMark with the school's own rules (150 s code, 60 s previous).
- ECO215/221/223 plan check (Elite and Growth only; Light and Starter refused), coaching centres refused. ECO216 duplicates keep the first record.
- ECO220 fingerprint: signed event contract (HMAC) from a registered reader; ECO222 documented fallback message when none. No reader is registered yet, so fingerprint stays "not available" until the owner adds one.
- ECO224 revoked device or ended membership gets nothing. ECO225 teacherAttendanceList reads the same records the website shows.

## Phase 16 (reliability): reliability.js
- ECO228 teacherSyncWrites: each queued change is refused if stale (version), someone else's, or the teacher left the place.
- ECO233 teacherResourceOpen: only the place's own files or approved hosts, only for current staff.

## Not done here
Phone screens (Android), a Super Admin screen, and registering fingerprint readers. These need the Android project or a later batch.
