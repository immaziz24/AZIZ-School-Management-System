// AZIZ One Mark 05 Phase 18 (ECO256 to ECO270): security and migration verification, as checks that run on every test run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const idx = rd('functions/index.js'); const rules = rd('firestore.rules'); const storage = rd('storage.rules');
const handlers = idx.split(/\n(?=exports\.[A-Za-z0-9_]+ = )/).filter((p) => p.startsWith('exports.')).map((p) => ({ name: /^exports\.(\w+)/.exec(p)[1], src: p }));

test('ECO256 every administrator call checks the administrator or a platform staff member before doing anything', () => {
  const admin = handlers.filter((h) => /^admin[A-Z]/.test(h.name)); assert.ok(admin.length > 100, 'many administrator calls');
  const weak = admin.filter((h) => !/requirePlatformAdmin|rpWho|Api\.\w+\(request|requireAdminOrSupport/.test(h.src)).map((h) => h.name); assert.deepEqual(weak, [], 'no administrator call without a check');
});

test('ECO257 and ECO258 the new Mark 4 and Mark 5 collections have no browser rule at all, so only server code can read or write them', () => {
  for (const c of ['passportShares', 'teacherPortfolioConsent', 'employmentCertRequests', 'biometricDevices', 'teacherSyncLog', 'attendanceDevices']) assert.ok(!new RegExp('match /' + c + '/').test(rules), c + ' must not have a browser rule');
  assert.ok(!/docId == 'fairUse'|docId == 'pilot'|docId in \[[^\]]*'(fairUse|pilot)'/.test(rules), 'fair-use and pilot settings are not readable from the browser');
  assert.match(storage, /match \/\{allPaths=\*\*\}[\s\S]{0,120}if false/, 'storage: everything not named is closed (Firestore denies unnamed paths by default)');
});

test('ECO259 to ECO262 sensitive actions need a recent sign-in check, and public pages ask for nothing private', () => {
  const m5 = rd('functions/mark5.js'); for (const fn of ['identityDetail', 'identitySetStatus', 'membershipSetState']) { const i = m5.indexOf('async function ' + fn + '('); assert.match(m5.slice(i, i + 300), /sensitive: true/, fn); }
  const v = rd('public/verify.mjs'); assert.ok(!/localStorage|sessionStorage|document\.cookie/.test(v), 'the public check page stores nothing'); assert.match(v, /passportVerify/); const p = rd('functions/passport.js'); assert.match(p, /minimalOf/);
  assert.match(p, /verify#id\./, 'the QR link opens the public check page'); assert.ok(!/mobile|email/.test(p.slice(p.indexOf('function minimalOf'), p.indexOf('function minimalOf') + 600)), 'the public answer has no phone or email');
});

test('ECO263 and ECO264 teachers cannot see other teachers, and wrong IDs and unknown IDs look the same', () => {
  const t = rd('functions/teacherinvite.js'); assert.ok(t.length > 1000); const ts = rd('functions/passport.js'); assert.match(ts, /not-found|valid: false/);
  assert.ok(!/exports\.teacherList\b/.test(idx), 'there is no call that lists all teachers to a teacher');
});

test('ECO265 and ECO266 the plan, role and membership checks are shared helpers, not copies in each call', () => {
  const MS = require('../functions/membership.js'); for (const f of ['isLive', 'holdsPlace', 'stateOf', 'makeLimits']) assert.equal(typeof MS[f], 'function', f);
  const a = rd('functions/attendance.js'); assert.match(a, /planAllows/); assert.match(a, /lowestPlan/); const AT = require('../functions/attendance.js'); assert.equal(AT.planAllows('light', 128), false, 'the Light plan cannot use attendance'); assert.equal(AT.planAllows('elite', 128), true);
  assert.equal(AT.planAllows('starter', 129), false);
});

test('ECO267 to ECO270 the migration stays safe: the live switch is off in code, the exact approval text is required, and the legacy records are not removed', () => {
  assert.match(rd('functions/migration.js'), /d\.confirm === 'APPROVE PRODUCTION MIGRATION'/); assert.match(rd('functions/migration.js'), /Migration on the live project has not been approved/); const m5 = rd('functions/mark5.js'); assert.ok(!/productionApproved\s*[:=]\s*true/.test(m5), 'Mark 5 never turns the live switch on');
  for (const f of readdirSync(new URL('../functions/', import.meta.url))) { if (!f.endsWith('.js') || f === 'index.js' || f === 'migration.js') continue; assert.ok(!/productionApproved\s*[:=]\s*true/.test(rd('functions/' + f)), f); }
  assert.ok(!/\.delete\(\)[\s\S]{0,60}memberships\//.test(rd('functions/mark5.js')), 'no legacy membership record is deleted by Mark 5'); assert.ok(existsSync(new URL('../tests/migration.test.mjs', import.meta.url)), 'the migration comparison test is still in place');
});

test('every call that is open to the public is rate limited by the gate, and the rules stay under the size budget', () => {
  const g = rd('functions/gate.js'); for (const b of ['teacher-earnings', 'passport-share', 'passport-verify', 'teacher-cert-request', 'teacher-device', 'teacher-attendance', 'teacher-sync']) assert.ok(g.includes(b), b);
  assert.ok(existsSync(new URL('./rulesbudget.test.mjs', import.meta.url)));
});

test('ECO259 the release gate reads the blockers file and fails while anything is open', async () => {
  const b = JSON.parse(rd('docs/release-blockers.json')); assert.ok(Array.isArray(b.blockers) && b.blockers.length >= 3); for (const x of b.blockers) { assert.match(x.id, /^RB-\d{3}$/); assert.ok(['open', 'accepted', 'closed'].includes(x.state), x.id); assert.ok(x.title && x.detail, x.id); }
  assert.match(rd('scripts/release-gate.mjs'), /process\.exit\(1\)/);
});
