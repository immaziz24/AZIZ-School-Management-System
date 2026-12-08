// Mark 1, batch B1 (SA-096, SA-021, SA-144, SA-170): server-side recent-MFA check for sensitive Super Admin functions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const src = read('functions/index.js').replace(/\r/g, '');
const pure = src.match(/\/\/ --- platform access rules begin[\s\S]*?\/\/ --- platform access rules end ---/)[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const { mfaGate } = new Function(pure + '\nreturn { mfaGate };')();
const guardText = src.slice(src.indexOf('async function requireRecentMfa'), src.indexOf('// --- registration rules begin'));
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }

// A tiny stand-in database: platformAdmins and the security switch only. Audit writes are collected.
const make = ({ admins = [], requireMfa } = {}) => {
  const audits = [];
  const db = { doc: (path) => ({ get: async () => {
    if (path.startsWith('platformAdmins/')) return { exists: admins.includes(path.split('/')[1]) };
    if (path === 'platformConfig/security') return requireMfa === undefined ? { exists: false } : { exists: true, data: () => ({ requireMfa }) };
    throw new Error('unexpected read ' + path); } }) };
  const adminAudit = async (uid, email, action, tenantId, reason, detail) => { audits.push({ uid, email, action, reason, detail }); };
  const logger = { error() {}, warn() {} };
  const { requirePlatformAdmin } = new Function('db', 'HttpsError', 'adminAudit', 'logger', 'mfaGate', guardText + '\nreturn { requirePlatformAdmin };')(db, HttpsError, adminAudit, logger, mfaGate);
  return { requirePlatformAdmin, audits };
};
const nowS = () => Math.floor(Date.now() / 1000);
const req = (uid, extra = {}) => ({ auth: { uid, token: { email: uid + '@x.test', auth_time: nowS(), firebase: {}, ...extra } } });
const rejects = async (promise, code) => assert.rejects(promise, (e) => e.code === code, 'expected ' + code);

test('the MFA rule matches the database rule: off means allowed, on needs a second factor signed in within the last hour', () => {
  const now = Date.now();
  assert.equal(mfaGate({ required: false, token: {}, nowMs: now }).ok, true);
  assert.equal(mfaGate({ required: undefined, token: {}, nowMs: now }).ok, true);
  assert.equal(mfaGate({ required: true, token: { auth_time: nowS(), firebase: {} }, nowMs: now }).code, 'mfa-missing');
  assert.equal(mfaGate({ required: true, token: { auth_time: nowS(), firebase: { sign_in_second_factor: 'totp' } }, nowMs: now }).ok, true);
  assert.equal(mfaGate({ required: true, token: { auth_time: nowS() - 3601, firebase: { sign_in_second_factor: 'totp' } }, nowMs: now }).code, 'mfa-stale');
  assert.equal(mfaGate({ required: true, token: { auth_time: nowS() - 3599, firebase: { sign_in_second_factor: 'totp' } }, nowMs: now }).ok, true);
  assert.equal(mfaGate({ required: true, token: { firebase: { sign_in_second_factor: 'totp' } }, nowMs: now }).code, 'mfa-stale');
  assert.equal(mfaGate({ required: true, token: null, nowMs: now }).ok, false);
});

test('refused calls: no sign-in, and a signed-in person who is not a platform administrator', async () => {
  const { requirePlatformAdmin, audits } = make({ admins: ['boss'], requireMfa: true });
  await rejects(requirePlatformAdmin({}, { sensitive: true }), 'unauthenticated');
  await rejects(requirePlatformAdmin(req('teacher'), { sensitive: true }), 'permission-denied');
  await rejects(requirePlatformAdmin(req('teacher')), 'permission-denied');
  assert.equal(audits.length, 0);
});

test('while the MFA switch is off, a sensitive call works exactly as before (nobody is locked out)', async () => {
  for (const requireMfa of [undefined, false]) {
    const { requirePlatformAdmin, audits } = make({ admins: ['boss'], requireMfa });
    const who = await requirePlatformAdmin(req('boss'), { sensitive: true });
    assert.deepEqual(who, { uid: 'boss', email: 'boss@x.test' }); assert.equal(audits.length, 0);
  }
});

test('with the switch on, a sensitive call without a recent second factor is refused and the refusal is audited', async () => {
  const { requirePlatformAdmin, audits } = make({ admins: ['boss'], requireMfa: true });
  await rejects(requirePlatformAdmin(req('boss'), { sensitive: true }), 'failed-precondition');
  await rejects(requirePlatformAdmin(req('boss', { auth_time: nowS() - 7200, firebase: { sign_in_second_factor: 'totp' } }), { sensitive: true }), 'failed-precondition');
  assert.deepEqual(audits.map((a) => a.action), ['denied-mfa-missing', 'denied-mfa-stale']);
  assert.ok(audits.every((a) => a.uid === 'boss' && !JSON.stringify(a).includes('totp')));
  const ok = await requirePlatformAdmin(req('boss', { firebase: { sign_in_second_factor: 'totp' } }), { sensitive: true });
  assert.equal(ok.uid, 'boss'); assert.equal(audits.length, 2);
});

test('with the switch on, ordinary admin calls (reading lists) still work without a second factor', async () => {
  const { requirePlatformAdmin } = make({ admins: ['boss'], requireMfa: true });
  assert.equal((await requirePlatformAdmin(req('boss'))).uid, 'boss');
});

test('exactly the sixty-two sensitive functions ask for the recent-MFA check; the read-only ones do not', () => {
  const bodyOf = (name) => { const i = src.indexOf('exports.' + name + ' = '); assert.ok(i > 0, name); const j = src.indexOf('\nexports.', i + 10); return src.slice(i, j > 0 ? j : undefined); };
  const sensitive = ['activateSchool', 'adminStorageAddonGrant', 'adminStorageAddonEnd', 'adminStorageAddonBillNow', 'adminRewardAdd', 'adminRewardSetStatus', 'adminScheduleCreate', 'adminInstitutionSetStatus', 'adminInstitutionSetLimits', 'adminInstitutionUpgrade', 'adminInstitutionSetFeatures', 'adminInstitutionPlanSave', 'adminInstitutionPrivateAccess', 'adminStaffSetStatus', 'adminOwnerSetActive', 'adminOwnerTransferComplete', 'adminBulkStatus', 'adminExplorerList', 'adminPrivacyRequestUpdate', 'adminBillingNoteCreate', 'adminCouponSave', 'adminCouponApply', 'adminTaxSet', 'adminPeriodSet', 'adminExpenseSave', 'adminExpenseVoid', 'adminRecurringSave', 'adminRecurringRun', 'adminSchoolPlanChange', 'adminTrialExtend', 'adminEntitlementsPublish', 'adminBillingScheduleSet', 'adminBankImport', 'adminBankMatch', 'adminBankRelease', 'adminTargetSet', 'adminQuoteSave', 'adminCostAttributionSet', 'adminFeatureApply', 'adminThemeSave', 'adminThemeRollback', 'adminThemeRemove', 'adminThemeAssign', 'adminStorageAllocate', 'adminStorageSyncReported', 'adminStorageRequestDecide', 'adminDrillRecord', 'adminLegalHoldPlace', 'adminLegalHoldRelease', 'adminRetentionPolicySet', 'adminExportRequest', 'adminExportDecide', 'adminExportClose', 'adminAccessReviewRecord', 'adminReleaseAdd', 'adminReleaseRollback', 'adminNotifyRun', 'adminNotifyPolicySet', 'adminGlobalSearch', 'adminGlobalReveal', 'adminOwnerResetPrepare', 'adminSupportAccessSet'];
  for (const n of sensitive) assert.match(bodyOf(n), /requirePlatformAdmin\(request, \{ sensitive: true \}\)/, n);
  for (const n of ['adminInstitutionList', 'adminInstitutionDetail', 'adminInstitutionPlanGet', 'adminInstitutionCost']) assert.doesNotMatch(bodyOf(n), /sensitive: true/, n);
  assert.equal((src.match(/sensitive: true/g) || []).length, sensitive.length);
});

test('private-record access still writes its audit entry before it reads any record', () => {
  const body = src.slice(src.indexOf('exports.adminInstitutionPrivateAccess = '));
  const audit = body.indexOf("await adminAudit(uid, email, 'private-access-'");
  assert.ok(audit > 0 && audit < body.indexOf("ref.collection('students')") && audit < body.indexOf("ref.collection('payments')"));
});
