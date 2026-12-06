// Mark 3 (SA-180 free-to-paid upgrades, SA-085 upload blocking): the checking is run on its own; the server call and the screen are checked by their source.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const src = read('functions/index.js'); const screen = read('public/institutions-admin.mjs');
const blocks = ['institution rules', 'tuition rules', 'coaching rules', 'institution admin rules'].map((n) => { const m = src.match(new RegExp('// --- ' + n + ' begin[\\s\\S]*?// --- ' + n + ' end')); assert.ok(m, n + ' block missing'); return m[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, ''); });
const lib = new Function('HttpsError', 'nodeCrypto', 'FieldValue', blocks.join('\n') + '\n; return { upgradeInput };')(class extends Error {}, {}, {});
const bodyOf = (name) => { const i = src.indexOf('exports.' + name + ' = '); assert.ok(i > 0, name + ' missing'); const j = src.indexOf('\nexports.', i + 10); return src.slice(i, j > 0 ? j : undefined); };
const good = { target: 'paid', limits: { activeStudents: 500, extraTeachers: 2, batches: 20, storageMB: 2000 }, monthlyInr: 999, paymentNote: 'UPI, receipt 12' };

test('SA-180: a paid upgrade needs quotas, a whole-rupee price and a note saying how the money was received', () => {
  const r = lib.upgradeInput(good); assert.equal(r.ok, true); assert.deepEqual([r.target, r.monthlyInr, r.paymentNote], ['paid', 999, 'UPI, receipt 12']); assert.ok(r.limits && r.limits.activeStudents === 500);
  for (const bad of [{ ...good, monthlyInr: 0 }, { ...good, monthlyInr: 9.5 }, { ...good, monthlyInr: '' }, { ...good, monthlyInr: null }, { ...good, monthlyInr: 20000000 }, { ...good, paymentNote: '   ' }, { ...good, paymentNote: undefined }, { ...good, limits: { activeStudents: -1 } }, { ...good, target: 'gold' }, null]) assert.equal(lib.upgradeInput(bad).ok, false, JSON.stringify(bad));
  assert.equal(lib.upgradeInput({ ...good, paymentNote: 'x'.repeat(500) }).paymentNote.length, 200);
});
test('SA-180: going back to the free plan needs nothing else', () => { assert.deepEqual(lib.upgradeInput({ target: 'free' }), { ok: true, target: 'free' }); });
test('SA-180: the upgrade is Super Admin only, audited, changes quotas and the plan together, and takes no money', () => {
  const b = bodyOf('adminInstitutionUpgrade');
  assert.ok(/requirePlatformAdmin\(request/.test(b) && /adminAudit\(/.test(b) && /runTransaction/.test(b) && /entitlementHistory/.test(b));
  assert.ok(/plan: 'paid'/.test(b) && /limitsCustom: true/.test(b) && /conversion: 'converted'/.test(b) && /plan: 'free'/.test(b) && /limitsCustom: false/.test(b) && /FieldValue\.delete\(\)/.test(b));
  assert.ok(!/razorpay|checkout|charge/i.test(b));
  assert.ok(/plan: inst\.plan === 'paid'/.test(bodyOf('adminInstitutionDetail')));
});
test('SA-180: the account screen has an Upgrade to a paid plan card with a back-to-free button and no reason box', () => {
  assert.ok(/Upgrade to a paid plan/.test(screen) && /adminInstitutionUpgrade/.test(screen) && /Move to paid plan/.test(screen) && /Back to free plan/.test(screen) && /upForm, convForm/.test(screen));
  const card = screen.slice(screen.indexOf('const upForm'), screen.indexOf('const priv ='));
  assert.ok(!/reason/i.test(card));
});
test('SA-085: new uploads are refused over the allowance by the Storage rules, and nothing is deleted', () => {
  const rules = read('storage.rules'); assert.ok(/function withinStorage/.test(rules) && (rules.match(/withinStorage\(schoolId\)/g) || []).length >= 2);
  const i = src.indexOf('async function smMeasureOne'); const body = src.slice(i, src.indexOf('const smLoadSchools', i)); assert.ok(/storageMb: realMb/.test(body) && !/\.delete\(/.test(body));
});
test('SA-114: a support ticket cannot be closed without a reply to the school', () => {
  const a = read('public/admin.mjs'); const i = a.indexOf("v.status === 'closed' && !String(v.reply"); assert.ok(i > 0); assert.ok(i < a.indexOf("batch.update(doc(db, 'supportTickets'"));
});
test('SA-267: private student records show guardian phone numbers masked, not in full', () => {
  const b = bodyOf('adminInstitutionPrivateAccess'); assert.ok(/guardianMobile: maskPhone\(d\.data\(\)\.guardianMobile\)/.test(b)); assert.ok(!/guardianMobile: d\.data\(\)\.guardianMobile/.test(b));
  const m = src.match(/const maskPhone = [^\n]+/); assert.ok(m); const maskPhone = new Function(m[0] + '; return maskPhone;')(); assert.equal(maskPhone('9830696872'), '********72'); assert.equal(maskPhone(''), '');
});
test('SA-120: the storage warning inbox copy uses the same id as the sent message, so Delivery tracking can find it', () => {
  const i = src.indexOf('async function smWarnSchool'); const body = src.slice(i, src.indexOf('async function smMeasureOne', i));
  assert.ok(/const msgId = /.test(body) && /platformMessages\/' \+ msgId/.test(body) && /platformInbox\/' \+ msgId/.test(body));
});
