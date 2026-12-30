// Batch 2 (24 Dec 2026): after registration. Banner and locks for a school that has not paid, the owner's school profile,
// the owner's plan choice with the one-time setup fee, the Super Admin's own price for each school, and "Mark as paid".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const act = require('../functions/school-activation.js');
const { startPlan } = require('../functions/plan-pay.js');
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const PUB = { plans: [
  { id: 'light', name: 'Light', studentLimit: 100, staffLimit: 10, setupFee: 2000, cycles: [{ cycle: 'Monthly', price: 999 }, { cycle: 'Yearly', price: 9990 }] },
  { id: 'starter', name: 'Starter', studentLimit: 300, staffLimit: 30, setupFee: 5000, cycles: [{ cycle: 'Monthly', price: 1999 }, { cycle: 'Quarterly', price: 5700 }] },
  { id: 'other', name: 'Not ours', cycles: [{ cycle: 'Monthly', price: 1 }] }] };

test('the price for one school: offer on top of the published prices; setup fee may be 0, higher or lower', () => {
  const t = act.priceTable(PUB, { plans: { light: { Monthly: 700, setupFee: 0 }, starter: { setupFee: 9000 } } });
  assert.deepEqual(t.map((p) => p.id), ['light', 'starter']);
  const light = t[0]; assert.equal(light.cycles[0].price, 700); assert.equal(light.cycles[0].special, true); assert.equal(light.cycles[1].price, 9990); assert.equal(light.setupFee, 0); assert.equal(light.setupSpecial, true);
  assert.equal(t[1].setupFee, 9000); assert.equal(t[1].listSetupFee, 5000);
  assert.equal(act.cleanOffer({ plans: { light: { Monthly: '700', setupFee: '0' } } }).ok, true);
  for (const bad of [{ light: { Monthly: 0 } }, { light: { Monthly: 'abc' } }, { light: { Monthly: 1.5 } }, { nope: { Monthly: 5 } }, { light: { Weekly: 5 } }, { light: { setupFee: -1 } }])
    assert.equal(act.cleanOffer({ plans: bad }).ok, false, JSON.stringify(bad));
});

test('the price record is the one the payment flow already reads: first bill = plan + setup fee, renewals = plan only', () => {
  const row = act.priceTable(PUB, { plans: { starter: { Quarterly: 5000, setupFee: 3000 } } }).find((p) => p.id === 'starter');
  const rec = act.priceRecord({ planVersion: 'v7' }, row, row.cycles.find((c) => c.cycle === 'Quarterly'), row.setupFee, 'now');
  assert.equal(rec.amount, 5000); assert.equal(rec.cycleMonths, 3); assert.equal(rec.quote.setupMinor, 300000); assert.equal(rec.source, 'school-offer');
  const s = startPlan({ billing: { status: 'pending' }, price: rec, plan: { active: true, name: 'Starter', studentLimit: 300, staffLimit: 30 }, today: '2026-12-24', addMonths: (d, m) => '2027-03-24' });
  assert.equal(s.invoice.amount, 8000); assert.match(s.invoice.note, /setup fee Rs 3000/); assert.equal(s.fields.status, 'active'); assert.equal(s.fields.renewsOn, '2027-03-24');
  assert.match(startPlan({ billing: { status: 'active' }, price: rec, plan: { active: true } }).error, /not started a plan yet/);
});

test('profile: only known fields, short text; the owner fills the old registration questions', () => {
  assert.equal(act.cleanProfile({ name: 'Green Valley', board: 'CBSE' }).ok, true);
  assert.equal(act.cleanProfile({ ownerEmail: 'x@y.in' }).ok, false, 'the login email is not the owner\'s to change');
  assert.equal(act.cleanProfile({ name: 'x'.repeat(1001) }).ok, false); assert.equal(act.cleanProfile({ board: 5 }).ok, false);
  assert.deepEqual(act.SECTIONS, 'ABCDEFGHIJKL'.split(''));
});

test('wiring: functions, locks, owner banner and profile, plan picker, admin card, versions, no reason prompts', () => {
  const idx = rd('functions/index.js');
  assert.match(idx, /exports\.schoolActivation = onCall/); assert.match(idx, /exports\.adminSchoolActivation = onCall/);
  assert.match(idx, /exports\.admitStudent = [\s\S]{0,200}await activationApi\.assertActive\(schoolId\)/);
  assert.match(idx, /exports\.schoolTeacherInvite = [^\n]*activationApi\.assertActive/);
  assert.match(idx, /afterStart: async \(schoolId\) => \{ await applyPendingUpgrade06\(schoolId\); await markActivated\(schoolId\); \}/);
  assert.match(rd('firestore.rules'), /get\(billing\)\.data\.status != 'pending'/);
  const pf = rd('public/platform.mjs');
  assert.match(pf, /\['trial', 'pending'\]\.includes\(billing\.status\)/); assert.match(pf, /activation\.mjs\?v=act3-8/); assert.match(pf, /Paying activates your school today/);
  assert.match(rd('public/index.html'), /platform\.mjs\?v=batch-143-sp/); assert.match(rd('public/admin.html'), /admin\.mjs\?v=batch-180-lc1012/);
  const am = rd('public/activation.mjs'); assert.doesNotMatch(am, /innerHTML/); assert.match(am, /cannot add|To add teachers, students, the principal or staff/);
  const ad = rd('public/activation-admin.mjs'); assert.doesNotMatch(ad, /innerHTML|prompt\(|confirm\(|Reason/); assert.match(ad, /Mark as paid and activate/); assert.match(ad, /Give free trial/); assert.match(ad, /plan-board\.mjs\?v=pb1-4/); assert.match(ad, /Free \/ complimentary/); assert.match(ad, /Price for this school/);
  assert.match(rd('public/admin.mjs'), /activation-admin\.mjs\?v=act3-7/);
  const ht = rd('.htaccess'); assert.match(ht, /activation\\\.mjs/); assert.match(ht, /activation-admin\\\.mjs/);
});

const host = process.env.FIRESTORE_EMULATOR_HOST; const run = host ? test : test.skip;
run('on the emulator: pending school, profile, owner plan choice at the school\'s price, mark as paid, active', async () => {
  const admin = require('../functions/node_modules/firebase-admin');
  const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' });
  const db = admin.firestore(app); const { Timestamp } = admin.firestore;
  await fetch('http://' + host + '/emulator/v1/projects/demo-aziz/databases/(default)/documents', { method: 'DELETE' });
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const id = 'green-valley'; const S = (p) => db.doc('schools/' + id + (p ? '/' + p : ''));
  await S().set({ name: 'Green Valley', phone: '', contactEmail: 'rina@example.in', address: '' });
  await S('members/own').set({ role: 'owner', active: true }); await S('members/prin').set({ role: 'principal', active: true });
  await S('billing/main').set({ plan: 'none', status: 'pending' });
  await S('registration/main').set({ emailConfirmed: true, activationStatus: 'Waiting for payment', ownerEmail: 'rina@example.in' });
  for (const p of PUB.plans) await db.doc('plans/' + p.id).set({ active: true, name: p.name, studentLimit: p.studentLimit || 0, staffLimit: p.staffLimit || 0, storageMb: 500 });
  const audits = []; let n = 0;
  const api = act.makeActivation({ db, HttpsError, Timestamp, requirePlatformAdmin: async (r, o) => { if (r.auth?.uid !== 'boss') throw new HttpsError('permission-denied', 'no'); return { uid: 'boss', email: 'b@x.in', sensitive: o.sensitive }; },
    audit: async (...a) => audits.push(a[2]), publicView: async () => PUB, buildQuote: () => ({ planVersion: 'v1' }), startPlan,
    applyStart: async (sid) => { const pu = (await db.doc('schools/' + sid + '/billing/pendingUpgrade').get()).data(); await db.doc('schools/' + sid + '/billing/main').set(pu.fields, { merge: true }); await db.doc('schools/' + sid + '/billing/pendingUpgrade').set({ status: 'applied' }, { merge: true }); await db.doc('schools/' + sid + '/registration/main').set({ activationStatus: 'Active' }, { merge: true }); },
    today: () => '2026-12-24', addMonths: (d, m) => (m === 1 ? '2027-01-24' : '2027-12-24'), nowMs: () => 1_800_000_000_000, newId: (p) => p + (++n) });
  const own = (data) => api.ownerHandle({ auth: { uid: 'own' }, data: { schoolId: id, ...data } });
  const boss = (data) => api.adminHandle({ auth: { uid: 'boss' }, data: { schoolId: id, ...data } });

  await assert.rejects(api.ownerHandle({ auth: { uid: 'prin' }, data: { schoolId: id, action: 'status' } }), /Only the school owner/);
  await assert.rejects(api.adminHandle({ auth: { uid: 'own' }, data: { schoolId: id, action: 'get' } }), /no/);
  const st = await own({ action: 'status' }); assert.equal(st.pending, true); assert.equal(st.profile.done, 0);
  await assert.rejects(api.assertActive(id), /not active yet/);

  // Profile: section C saves and the school card follows.
  const pg = await own({ action: 'profileGet' }); assert.equal(pg.values.name, 'Green Valley'); assert.equal(pg.loginEmail, 'rina@example.in');
  const saved = await own({ action: 'profileSave', section: 'C', values: { town: 'Malda', district: 'Malda', state: 'West Bengal', pin: '732101', country: 'India', schoolPhone: '+919830012345' } });
  assert.equal(saved.progress.done, 1); assert.equal(saved.progress.sections.find((s) => s.id === 'C').done, true);
  const card = (await S().get()).data(); assert.equal(card.phone, '+919830012345'); assert.match(card.address, /Malda/);
  await assert.rejects(own({ action: 'profileSave', section: 'Z', values: {} }), /Unknown section/);
  // Batch 36: the Super Admin reads and edits the same profile; saved and audited, no reason asked.
  const bp = await boss({ action: 'profileGet' }); assert.equal(bp.values.town, 'Malda'); assert.equal(bp.progress.done, 1);
  const bs = await boss({ action: 'profileSave', section: 'A', values: { name: 'Green Valley School', estYear: '1998' } }); assert.equal(bs.progress.done, 2); assert.equal(bs.values.estYear, '1998');
  assert.equal((await S().get()).data().name, 'Green Valley School'); assert.ok(audits.includes('school-profile-edited'));
  await assert.rejects(api.adminHandle({ auth: { uid: 'own' }, data: { schoolId: id, action: 'profileGet' } }), /no/, 'only the Super Admin');

  // Super Admin's own price for this school, then the owner sees and chooses it.
  await assert.rejects(boss({ action: 'saveOffer', plans: { light: { Monthly: 0 } } }), /whole number/);
  const g = await boss({ action: 'saveOffer', plans: { light: { Monthly: 700, setupFee: 1500 } }, note: 'new comer' });
  assert.equal(g.offer.light.Monthly, 700); assert.equal(g.offerNote, 'new comer');
  const opt = await own({ action: 'planOptions' }); const light = opt.plans.find((p) => p.id === 'light');
  assert.equal(light.cycles.find((c) => c.cycle === 'Monthly').price, 700); assert.equal(light.setupFee, 1500); assert.equal(opt.hasOffer, true);
  const ch = await own({ action: 'planChoose', planId: 'light', cycle: 'Monthly' }); assert.equal(ch.total, 2200);
  const price = (await S('billing/price').get()).data(); assert.equal(price.amount, 700); assert.equal(price.quote.setupMinor, 150000);
  assert.equal((await own({ action: 'status' })).planChosen, true);
  await assert.rejects(own({ action: 'planChoose', planId: 'light', cycle: 'Weekly' }), /Choose a plan/);

  // Mark as paid: reference needed except for cash; first invoice paid; the school becomes active.
  await assert.rejects(boss({ action: 'markPaid', method: 'upi', reference: '' }), /reference/);
  await assert.rejects(boss({ action: 'markPaid', method: 'gold', reference: 'x' }), /how the money/);
  const paid = await boss({ action: 'markPaid', method: 'cash', reference: '' });
  assert.equal(paid.amount, 2200); assert.match(paid.invoiceId, /^INV-START-20261224-/); assert.equal(paid.status, 'active');
  const inv = (await S('invoices/' + paid.invoiceId).get()).data(); assert.equal(inv.status, 'paid'); assert.equal(inv.amountPaid, 2200);
  const pays = await db.collection('schools/' + id + '/invoices/' + paid.invoiceId + '/payments').get(); assert.equal(pays.size, 1); assert.equal(pays.docs[0].data().method, 'cash');
  const bm = (await S('billing/main').get()).data(); assert.equal(bm.status, 'active'); assert.equal(bm.plan, 'light'); assert.equal(bm.studentLimit, 100);
  assert.equal((await S('registration/main').get()).data().activationStatus, 'Active');
  await api.assertActive(id); // no longer throws
  await assert.rejects(boss({ action: 'markPaid', method: 'cash' }), /not started a plan yet/, 'cannot be paid twice');
  await assert.rejects(own({ action: 'planChoose', planId: 'light', cycle: 'Monthly' }), /already has an active plan/);
  assert.deepEqual(audits, ['school-profile-edited', 'school-offer-saved', 'school-marked-paid']);
});

test('Batch 3: stages - trial, trial ended (read-only), suspended, pending; the server guard agrees', () => {
  const ts = (ms) => ({ toMillis: () => ms }); const now = 1_800_000_000_000; const day = 86400000;
  assert.deepEqual(act.stageOf({ status: 'trial', trialEnds: ts(now + 3.5 * day) }, now).daysLeft, 4);
  assert.equal(act.stageOf({ status: 'trial', trialEnds: ts(now - 1) }, now).stage, 'trial-ended');
  assert.equal(act.stageOf({ status: 'trial', trialEnds: ts(now - 1) }, now).readOnly, true);
  assert.equal(act.stageOf({ status: 'trial', trialEnds: ts(now - day), graceDays: 2 }, now).readOnly, false, 'grace days still count');
  assert.equal(act.stageOf({ status: 'suspended' }, now).readOnly, true); assert.equal(act.stageOf({ status: 'pending' }, now).readOnly, false);
  assert.equal(act.TRIAL_DAYS, 15);
  const ent = require('../functions/entitlement.js');
  assert.equal(ent.trialOver({ status: 'trial', trialEnds: ts(now - 1) }, now), true); assert.equal(ent.trialOver({ status: 'trial', trialEnds: ts(now + 1) }, now), false); assert.equal(ent.trialOver({ status: 'active' }, now), false);
  const rules = rd('firestore.rules');
  assert.match(rules, /function canChange\(schoolId\) \{\s+let b = \/databases\/\$\(database\)\/documents\/schools\/\$\(schoolId\)\/billing\/main;\s+return !exists\(b\) \|\| !billingBlocked\(get\(b\)\.data\) && /); // the same read-only check as schoolSuspended(), plus the ACC143 emergency freeze
  assert.ok((rules.match(/canChange\(schoolId\) && (planOpens\('[a-z]+'\) && )?\(/g) || []).length >= 50, 'teacher, parent and staff writes all stop in a read-only school'); // Access Control Phase 03 adds the plan check after it
  assert.doesNotMatch(rules, /allow read: if !schoolSuspended/, 'reading stays open');
  const idx = rd('functions/index.js'); assert.match(idx, /exports\.promoteStudents[\s\S]{0,300}assertWritable/);
});

run('on the emulator (Batch 3): free trial with Growth limits, extend, end, read-only, start free, change plan', async () => {
  const admin = require('../functions/node_modules/firebase-admin');
  const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' });
  const db = admin.firestore(app); const { Timestamp } = admin.firestore;
  await fetch('http://' + host + '/emulator/v1/projects/demo-aziz/databases/(default)/documents', { method: 'DELETE' });
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const id = 'blue-hill'; const S = (p) => db.doc('schools/' + id + (p ? '/' + p : ''));
  await S().set({ name: 'Blue Hill' }); await S('members/own').set({ role: 'owner', active: true }); await S('billing/main').set({ plan: 'none', status: 'pending' });
  for (const p of PUB.plans) await db.doc('plans/' + p.id).set({ active: true, name: p.name, studentLimit: p.studentLimit || 0, staffLimit: p.staffLimit || 0, storageMb: 500 });
  await db.doc('plans/growth').set({ active: true, name: 'Growth', studentLimit: 2000, staffLimit: 200, storageMb: 20000 });
  let clock = 1_800_000_000_000; const audits = []; let n = 0;
  const api = act.makeActivation({ db, HttpsError, Timestamp, requirePlatformAdmin: async () => ({ uid: 'boss', email: 'b@x.in' }), audit: async (...a) => audits.push(a[2]),
    publicView: async () => PUB, buildQuote: () => ({ planVersion: 'v1' }), startPlan,
    applyStart: async (sid) => { const pu = (await db.doc('schools/' + sid + '/billing/pendingUpgrade').get()).data(); await db.doc('schools/' + sid + '/billing/main').set(pu.fields, { merge: true }); },
    today: () => '2026-12-24', addMonths: () => '2027-01-24', nowMs: () => clock, newId: (p) => p + (++n) });
  const boss = (data) => api.adminHandle({ auth: { uid: 'boss' }, data: { schoolId: id, ...data } });
  await assert.rejects(boss({ action: 'trialStart', days: 0 }), /whole number/);
  let g = await boss({ action: 'trialStart' }); assert.equal(g.stage, 'trial'); assert.equal(g.daysLeft, 15);
  let b = (await S('billing/main').get()).data(); assert.equal(b.plan, 'trial'); assert.equal(b.studentLimit, 2000); assert.equal(b.staffLimit, 200); assert.equal(b.graceDays, 0);
  await api.assertActive(id); // a trial can add people
  g = await boss({ action: 'trialExtend', days: 5 }); assert.equal(g.daysLeft, 20);
  g = await boss({ action: 'trialEnd' }); assert.equal(g.stage, 'trial-ended'); assert.equal(g.readOnly, true);
  await assert.rejects(api.assertActive(id), /free trial has ended/); await assert.rejects(api.assertWritable(id), /read-only/);
  await assert.rejects(api.ownerHandle({ auth: { uid: 'own' }, data: { schoolId: id, action: 'profileSave', section: 'A', values: { name: 'Blue Hill' } } }), /free trial has ended/);
  assert.equal((await api.ownerHandle({ auth: { uid: 'own' }, data: { schoolId: id, action: 'status' } })).stage, 'trial-ended');
  // The owner (or the Super Admin) can still start a plan after the trial: complimentary here.
  const r = await boss({ action: 'markPaid', planId: 'starter', cycle: 'Monthly', method: 'free' });
  assert.equal(r.amount, 0); assert.equal(r.stage, 'active');
  const inv = (await S('invoices/' + r.invoiceId).get()).data(); assert.equal(inv.amount, 0); assert.match(inv.note, /complimentary - plan Rs \d+ and setup fee Rs \d+ waived/);
  assert.equal((await db.collection('schools/' + id + '/invoices/' + r.invoiceId + '/payments').get()).size, 0, 'no money recorded');
  b = (await S('billing/main').get()).data(); assert.equal(b.plan, 'starter'); assert.equal(b.studentLimit, 300);
  await api.assertWritable(id); await api.assertActive(id);
  await assert.rejects(boss({ action: 'trialStart' }), /paid plan/);
  g = await boss({ action: 'switchPlan', planId: 'light' }); assert.equal(g.plan, 'light');
  b = (await S('billing/main').get()).data(); assert.equal(b.studentLimit, 100); assert.equal(b.monthlyPrice, 999);
  assert.equal((await S('billing/price').get()).data().planId, 'light');
  await assert.rejects(boss({ action: 'switchPlan', planId: 'gold' }), /Choose a plan/);
  assert.deepEqual(audits, ['school-trial-started', 'school-trial-extended', 'school-trial-ended', 'school-marked-paid', 'school-plan-switched']);
});

test('Batch 4: plan board - one billing period on at a time, four plans with what they open, extras', () => {
  const pb = rd('public/plan-board.mjs'); assert.doesNotMatch(pb, /innerHTML/); assert.match(pb, /role: 'radio', 'aria-checked'/); assert.match(pb, /Upgrade to /); assert.match(pb, /Extras \(add-ons\)/);
  assert.match(rd('.htaccess'), /plan-board\\\.mjs/);
  assert.match(rd('public/platform.mjs'), /mountPlanBoard\(\{ schoolId: SCHOOL_ID, container: pb, payInvoice/);
});

run('on the emulator (Batch 4): owner upgrade bills the difference and waits for payment; add-on request reaches the Super Admin', async () => {
  const admin = require('../functions/node_modules/firebase-admin');
  const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' });
  const db = admin.firestore(app); const { Timestamp } = admin.firestore;
  await fetch('http://' + host + '/emulator/v1/projects/demo-aziz/databases/(default)/documents', { method: 'DELETE' });
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const id = 'red-rose'; const S = (p) => db.doc('schools/' + id + (p ? '/' + p : ''));
  await S().set({ name: 'Red Rose' }); await S('members/own').set({ role: 'owner', active: true });
  await S('billing/main').set({ plan: 'light', status: 'active', cycleMonths: 1, monthlyPrice: 999, renewsOn: '2027-01-24', studentLimit: 100 });
  for (const p of PUB.plans) await db.doc('plans/' + p.id).set({ active: true, name: p.name, studentLimit: p.studentLimit || 0, staffLimit: p.staffLimit || 0, storageMb: 500 });
  const lc = require('../functions/lifecycle.js'); const billed = []; let applied = 0; let n = 0;
  const api = act.makeActivation({ db, HttpsError, Timestamp, requirePlatformAdmin: async () => ({ uid: 'boss', email: 'b@x.in' }), audit: async () => {}, publicView: async () => ({ ...PUB, features: [{ id: 1, name: 'Homepage', from: 'light' }], recommended: 'starter', badge: 'RECOMMENDED' }),
    buildQuote: () => ({ planVersion: 'v1' }), startPlan, applyStart: async () => {}, today: () => '2027-01-09', addMonths: () => '2027-02-09', nowMs: () => 1_800_000_000_000, newId: (p) => p + (++n),
    addonList: async () => [{ key: 'students', name: 'Extra 100 students', type: 'monthly', price: 199 }], upgradeCharge: lc.upgradeCharge,
    billUpgrade: async (sid, plan, a) => { billed.push(a); const amount = lc.upgradeCharge({ ...a, today: '2027-01-09' }); await db.doc('schools/' + sid + '/invoices/INV-UPG-1').set({ amount, status: 'due' }); return { amount, id: 'INV-UPG-1' }; },
    applyUpgrade: async () => { applied++; } });
  const own = (data) => api.ownerHandle({ auth: { uid: 'own' }, data: { schoolId: id, ...data } });
  const opt = await own({ action: 'planOptions' }); assert.equal(opt.stage, 'active'); assert.equal(opt.current.plan, 'light'); assert.equal(opt.addons[0].price, 199); assert.equal(opt.features.length, 1); assert.equal(opt.recommended, 'starter');
  await assert.rejects(own({ action: 'upgradeQuote', planId: 'light' }), /bigger plan/);
  const q = await own({ action: 'upgradeQuote', planId: 'starter' }); assert.equal(q.renewal, 1999); assert.ok(q.payNow > 0 && q.payNow < 1000, 'difference for the rest of the month: ' + q.payNow);
  const r = await own({ action: 'upgrade', planId: 'starter' }); assert.equal(r.waiting, true); assert.equal(r.invoiceId, 'INV-UPG-1');
  assert.deepEqual(billed[0], { renewsOn: '2027-01-24', months: 1, oldAmount: 999, newAmount: 1999 });
  const pend = (await S('billing/pendingUpgrade').get()).data(); assert.equal(pend.status, 'waiting'); assert.equal(pend.invoiceId, 'INV-UPG-1'); assert.equal(pend.fields.plan, 'starter'); assert.equal(pend.fields.studentLimit, 300);
  assert.equal((await S('billing/main').get()).data().plan, 'light', 'not changed before payment'); assert.equal(applied, 0);
  await assert.rejects(own({ action: 'upgrade', planId: 'elite' }), /already waiting/);
  const ar = await own({ action: 'addonRequest', key: 'students', qty: '2', note: 'admissions rush' }); assert.match(ar.requestId, /^AR-/);
  await assert.rejects(own({ action: 'addonRequest', key: 'nope' }), /Unknown add-on/);
  const g = await api.adminHandle({ auth: { uid: 'boss' }, data: { schoolId: id, action: 'get' } }); assert.equal(g.addonRequests[0].qty, 2); assert.equal(g.addonRequests[0].status, 'open');
  const g2 = await api.adminHandle({ auth: { uid: 'boss' }, data: { schoolId: id, action: 'addonRequestDone', requestId: ar.requestId } }); assert.equal(g2.addonRequests[0].status, 'done');
});

test('Batch 5: /app without ?school= finds the login\'s school; old trial date cleared once a plan starts', () => {
  const idx = rd('functions/index.js'); assert.match(idx, /exports\.resolveMySchools = onCall/); assert.match(idx, /trialEnds: FieldValue\.delete\(\), graceDays: FieldValue\.delete\(\)/);
  const si = rd('public/sign-in.mjs'); assert.match(si, /restoreCall\('resolveMySchools', \{\}\)/); assert.match(si, /location\.replace\('\/app\?school=' \+ encodeURIComponent/);
  assert.match(rd('public/index.html'), /sign-in\.mjs\?v=batch-211-sp/);
  assert.match(rd('public/admin.mjs'), /b\.status === 'trial' && b\.trialEnds/);
});

test('Batch 6/7: each plan opens its own modules (Light 29, Starter 36, Elite 82, Growth 113 of 113); trial and unpaid see all; Upgrade opens the plan module', async () => {
  const m = await import('../public/plan-modules.mjs');
  assert.deepEqual(m.RANK.map((p) => m.ownerCount(p)), [29, 36, 82, 113]); assert.equal(m.ownerTotal(), 113);
  assert.equal(m.gateOf({ status: 'trial', plan: 'trial' }), ''); assert.equal(m.gateOf({ status: 'pending', plan: 'none' }), ''); assert.equal(m.gateOf({ status: 'active', plan: 'starter' }), 'starter');
  assert.equal(m.gateOf({ status: 'active', plan: 'standard' }), '', 'older plan without a base plan: nothing hidden'); assert.equal(m.gateOf({ status: 'active', plan: 'custom-x' }, 'elite'), 'elite');
  const html = rd('public/index.html'); for (const k of Object.keys(m.ALL_MODULES)) if (!k.includes(' ')) assert.ok(html.includes('id="' + k + '"'), k);
  const si = rd('public/sign-in.mjs'); assert.match(si, /planModules\.then\(\(m\) => m\.applyPlanModules\(flags\.__planGate \|\| ''\)\)/);
  assert.match(rd('public/platform.mjs'), /#m=plan-section'\); dispatchEvent\(new PopStateEvent\('popstate'\)\)/);
  assert.match(rd('.htaccess'), /plan-modules\\\.mjs/);
});

test('Batch 7: all modules stay on screen; the ones outside the plan are locked with the plan name and an upgrade note', () => {
  const ui = rd('public/ui.mjs'); assert.match(ui, /if \(section\.hasAttribute\('data-plan-lock'\)\) \{ wanted = ''; lockNotice\(section, dash\); return; \}/);
  assert.match(ui, /'🔒 ' \+ \(PLAN_NAME\[tier\] \|\| tier\)/); assert.match(ui, /attributeFilter: \['hidden', 'data-off', ('data-perm-off', )?'data-plan-lock'\]/); assert.match(ui, /See plans and upgrade/);
  assert.doesNotMatch(rd('public/plan-modules.mjs'), /setAttribute\('data-off'/);
  assert.match(rd('public/platform.mjs'), /addEventListener\('aziz-open-plan'/);
});

test('Batch 8: Starter teachers get 10 screens (Class Tests, Lesson Plans, Homework Submissions added); the owner count stays 36', async () => {
  const m = await import('../public/plan-modules.mjs'); const t = Object.values(m.TEACHER_MODULES);
  assert.deepEqual(m.RANK.map((p) => t.filter((x) => m.inPlan(x, p)).length), [5, 10, 19, 20]);
  assert.deepEqual(m.RANK.map((p) => m.ownerCount(p)), [29, 36, 82, 113]);
  assert.equal(m.PORTAL_MODULES['portal-submit'], 'starter', 'students can hand in homework on Starter');
  const idx = rd('functions/index.js'); assert.match(idx, /exports\.schoolTeacherMemberSync = onDocumentWritten\(\{ document: 'identityMemberships\/\{id\}'/); assert.match(idx, /exports\.teacherWorkspaceOpen = onCall/); assert.match(idx, /exports\.myWorkspaces = onCall/);
  const ws = rd('public/workspace-switch.mjs'); assert.doesNotMatch(ws, /innerHTML/); assert.match(ws, /'Teaching at: '/); assert.match(ws, /Switch account/);
  assert.match(rd('public/platform.mjs'), /workspace-switch\.mjs\?v=ws1-\d+/); assert.match(rd('public/teacher-ui.mjs'), /teacherWorkspaceOpen/); assert.match(rd('public/institution.mjs'), /mountWorkspaceSwitch/);
  assert.match(rd('.htaccess'), /workspace-switch\\\.mjs/);
});

run('on the emulator (Batch 8): an AZIZ-ID teacher gets the school login while the place is live, loses it when it ends; other records untouched', async () => {
  const admin = require('../functions/node_modules/firebase-admin');
  const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' });
  const db = admin.firestore(app); const { Timestamp } = admin.firestore;
  await fetch('http://' + host + '/emulator/v1/projects/demo-aziz/databases/(default)/documents', { method: 'DELETE' });
  const MS = require('../functions/membership.js');
  const sync = require('../functions/school-teacher.js').makeSchoolTeacherSync({ db, Timestamp, isLive: MS.isLive, emailOf: async () => 'T@X.IN' });
  const base = { uid: 't9', scope: 'school', scopeId: 'abcd-school', role: 'teacher', status: 'active', active: true, auid: 'TCH123' };
  assert.equal((await sync(base)).ok, true);
  let mem = (await db.doc('schools/abcd-school/members/t9').get()).data(); assert.equal(mem.role, 'teacher'); assert.equal(mem.active, true); assert.equal(mem.via, 'aziz-id'); assert.equal(mem.email, 't@x.in');
  await sync({ ...base, status: 'suspended' }); assert.equal((await db.doc('schools/abcd-school/members/t9').get()).data().active, false, 'paused: login off');
  await sync({ ...base, status: 'notice', noticeEndsMs: Date.now() + 86400000 }); assert.equal((await db.doc('schools/abcd-school/members/t9').get()).data().active, true, 'notice: still teaching');
  await sync({ ...base, status: 'ended', active: false }); assert.equal((await db.doc('schools/abcd-school/members/t9').get()).data().active, false, 'ended: login off');
  await db.doc('schools/abcd-school/members/own').set({ role: 'owner', active: true });
  const r = await sync({ ...base, uid: 'own', status: 'ended', active: false }); assert.equal(r.kept, true); assert.equal((await db.doc('schools/abcd-school/members/own').get()).data().role, 'owner', 'an owner record is never changed');
  assert.equal((await sync({ ...base, uid: 'x1', status: 'ended', active: false })).ok, false); assert.equal((await db.doc('schools/abcd-school/members/x1').get()).exists, false, 'nothing made for an ended place');
  assert.equal((await sync({ ...base, scope: 'institution' })).ok, false, 'coaching places are not school logins');
});

run('on the emulator (Batch 9): a TCH ID that came with a tuition account is found by a school before the teacher profile exists', async () => {
  const admin = require('../functions/node_modules/firebase-admin');
  const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' });
  const db = admin.firestore(app); const { Timestamp } = admin.firestore;
  await fetch('http://' + host + '/emulator/v1/projects/demo-aziz/databases/(default)/documents', { method: 'DELETE' });
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const api = require('../functions/teacherreg.js').makeTeacherRegApi({ db, gate: async () => {}, bucket: () => null, reserveAuid: async () => '', HttpsError, logger: { warn() {} }, newEventId: (p) => p + '1', now: () => Timestamp.now(), requireAdmin: async () => ({}) });
  await db.doc('auidRegistry/TCHQ63BMHPHM').set({ type: 'teacher', status: 'active', uid: 'tu1' });
  assert.equal(await api.lookupPreview('TCHQ63BMHPHM'), null, 'no tuition, no profile: not found');
  await db.doc('memberships/m1').set({ uid: 'tu1', tenantId: 'ins-00000000000000000001', role: 'owner', status: 'active' });
  await db.doc('institutions/ins-00000000000000000001').set({ type: 'tuition', name: 'Aziz Tuition', profile: { ownerName: 'Munna Aziz' } });
  const p = await api.lookupPreview('TCHQ63BMHPHM'); assert.equal(p.fullName, 'Munna Aziz'); assert.equal(p.profilePending, true); assert.equal(p.auid, 'TCHQ63BMHPHM');
  await db.doc('teacherProfiles/tu1').set({ auid: 'TCHQ63BMHPHM', fullName: 'Munna A', visibility: {} });
  assert.equal((await api.lookupPreview('TCHQ63BMHPHM')).fullName, 'Munna A', 'the teacher profile wins once it exists');
});

test('Batch 9: the school can invite the teacher it found, and sees the invitations it sent', () => {
  const a = rd('public/auid-card.mjs'); assert.match(a, /fn\('schoolTeacherInvite'\)\(\{ schoolId, \.\.\.d \}\)/); assert.match(a, /fn\('schoolInviteList'\)/); assert.match(a, /'Send invitation'/); assert.doesNotMatch(a, /innerHTML/);
  assert.match(rd('public/sign-in.mjs'), /auid-card\.mjs\?v=auid-1[1-9]/);
});

run('on the emulator (Batch 9d): the teacher\'s picture comes with the search result', async () => {
  const admin = require('../functions/node_modules/firebase-admin');
  const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' });
  const db = admin.firestore(app); const { Timestamp } = admin.firestore;
  await fetch('http://' + host + '/emulator/v1/projects/demo-aziz/databases/(default)/documents', { method: 'DELETE' });
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const png = 'data:image/png;base64,' + Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]).toString('base64');
  const files = { 'teacherPhotos/tu2': Buffer.from([0x89, 0x50, 0x4e, 0x47, 9, 9]) };
  const api = require('../functions/teacherreg.js').makeTeacherRegApi({ db, gate: async () => {}, bucket: () => ({ file: (n) => ({ download: async () => { if (!files[n]) throw new Error('none'); return [files[n]]; } }) }), reserveAuid: async () => '', HttpsError, logger: { warn() {} }, newEventId: (p) => p + '1', now: () => Timestamp.now(), requireAdmin: async () => ({}) });
  await db.doc('auidRegistry/TCHQ63BMHPHM').set({ type: 'teacher', status: 'active', uid: 'tu1' });
  await db.doc('memberships/m1').set({ uid: 'tu1', tenantId: 'ins-00000000000000000001', role: 'owner', status: 'active' });
  await db.doc('institutions/ins-00000000000000000001').set({ type: 'tuition', name: 'Aziz Tuition', profile: { ownerName: 'Munna Aziz' } });
  await db.doc('institutions/ins-00000000000000000001/config/studioPhoto').set({ dataUrl: png, bytes: 7 });
  assert.equal((await api.lookupPreview('TCHQ63BMHPHM')).photoUrl, png, 'tuition card photo');
  await db.doc('auidRegistry/TCHAAAAAAAAA').set({ type: 'teacher', status: 'active', uid: 'tu2' });
  await db.doc('teacherProfiles/tu2').set({ auid: 'TCHAAAAAAAAA', fullName: 'Rina', hasPhoto: true, visibility: { photo: true } });
  assert.match((await api.lookupPreview('TCHAAAAAAAAA')).photoUrl, /^data:image\/png;base64,/, 'shared profile photo');
  await db.doc('teacherProfiles/tu2').set({ auid: 'TCHAAAAAAAAA', fullName: 'Rina', hasPhoto: true, visibility: { photo: false } });
  assert.equal((await api.lookupPreview('TCHAAAAAAAAA')).photoUrl, undefined, 'a teacher who hides the photo shows none');
});

test('Batch 10: free verification with one government ID; Get verified in tuition Settings; Super Admin tab; real changes only count as unsaved', () => {
  const v = require('../functions/teacher-verify.js');
  const pdf = 'data:application/pdf;base64,' + Buffer.concat([Buffer.from('%PDF-1.4 '), Buffer.alloc(200, 32)]).toString('base64');
  assert.equal(v.checkUpload({ idType: 'pan', file: pdf }).ok, true);
  assert.match(v.checkUpload({ idType: 'aadhaar-full', file: pdf }).error, /government ID/);
  assert.match(v.checkUpload({ idType: 'pan', file: 'data:image/png;base64,' + Buffer.alloc(200, 1).toString('base64') }).error, /not a real PNG/);
  assert.match(v.checkUpload({ idType: 'pan', file: 'data:application/pdf;base64,' + Buffer.concat([Buffer.from('%PDF'), Buffer.alloc(2.1 * 1024 * 1024)]).toString('base64') }).error, /2 MB/);
  const idx = rd('functions/index.js'); for (const n of ['teacherVerifyStatus', 'teacherVerifyRequest', 'adminTeacherVerifyList', 'adminTeacherVerifyGet', 'adminTeacherVerifyDecide']) assert.match(idx, new RegExp('exports\\.' + n + ' = onCall'));
  const a = rd('public/academic-ui.mjs'); assert.match(a, /\['verify', 'Get verified ✓', 'shield'\]/); assert.match(a, /verify-ui\.mjs\?v=vf-1/); assert.match(a, /profile-studio\.mjs\?v=ps-8-dirty/);
  assert.doesNotMatch(rd('public/verify-ui.mjs'), /innerHTML/); assert.match(rd('public/identity-admin.mjs'), /\['verify', 'Verification ✓'\]/);
  const ps = rd('public/profile-studio.mjs'); assert.match(ps, /const mark = \(\) => \{ ST\.dirty = ST\.cleanSig === undefined \? true : sig\(\) !== ST\.cleanSig;/); assert.match(ps, /if \(auto && !ST\.dirty\)/);
  assert.match(rd('functions/teacherreg.js'), /teacherVerification\/' \+ uid0/); assert.match(rd('public/auid-card.mjs'), /✓ Verified by AZIZ/);
  assert.match(rd('.htaccess'), /verify-ui\\\.mjs/);
});

run('on the emulator (Batch 10): request, pending, Super Admin verifies, green tick in search', async () => {
  const admin = require('../functions/node_modules/firebase-admin');
  const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' });
  const db = admin.firestore(app); const { Timestamp } = admin.firestore;
  await fetch('http://' + host + '/emulator/v1/projects/demo-aziz/databases/(default)/documents', { method: 'DELETE' });
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const files = {}; const bucket = () => ({ file: (n) => ({ save: async (b) => { files[n] = b; }, download: async () => [files[n]] }) });
  const api = require('../functions/teacher-verify.js').makeTeacherVerify({ db, bucket, HttpsError, requirePlatformAdmin: async (r) => { if (r.auth.uid !== 'boss') throw new HttpsError('permission-denied', 'no'); return { uid: 'boss' }; } });
  const pdf = 'data:application/pdf;base64,' + Buffer.concat([Buffer.from('%PDF-1.4 '), Buffer.alloc(200, 32)]).toString('base64');
  const me = { auth: { uid: 'tu1', token: { email: 'T@X.IN', email_verified: true } } };
  await assert.rejects(api.requestIt({ ...me, data: { idType: 'pan', file: pdf } }), /no teacher AZIZ ID/);
  await db.doc('auidOwners/tu1_teacher').set({ auid: 'TCHQ63BMHPHM', uid: 'tu1' }); await db.doc('auidRegistry/TCHQ63BMHPHM').set({ type: 'teacher', status: 'active', uid: 'tu1' });
  assert.equal((await api.status(me)).status, 'none');
  assert.equal((await api.requestIt({ ...me, data: { idType: 'pan', file: pdf } })).status, 'pending'); assert.ok(files['teacherIdProofs/tu1']);
  const boss = (data) => ({ auth: { uid: 'boss' }, data });
  await assert.rejects(api.adminList({ auth: { uid: 'x' }, data: {} }), /no/);
  assert.equal((await api.adminList(boss({ status: 'pending' }))).items[0].auid, 'TCHQ63BMHPHM');
  assert.match((await api.adminGet(boss({ uid: 'tu1' }))).dataUrl, /^data:application\/pdf;base64,/);
  await api.adminDecide(boss({ uid: 'tu1', decision: 'rejected', note: 'Blurred, upload again' }));
  let st = await api.status(me); assert.equal(st.status, 'rejected'); assert.equal(st.note, 'Blurred, upload again');
  await api.requestIt({ ...me, data: { idType: 'voter', file: pdf } }); await api.adminDecide(boss({ uid: 'tu1', decision: 'verified' }));
  st = await api.status(me); assert.equal(st.status, 'verified'); assert.equal(st.note, '');
  await assert.rejects(api.requestIt({ ...me, data: { idType: 'pan', file: pdf } }), /already verified/);
  // The AZIZ ID search shows the tick (tuition-only teacher, no teacher profile yet).
  await db.doc('memberships/m1').set({ uid: 'tu1', tenantId: 'ins-00000000000000000001', role: 'owner', status: 'active' });
  await db.doc('institutions/ins-00000000000000000001').set({ type: 'tuition', name: 'Aziz Tuition', profile: { ownerName: 'Munna Aziz' } });
  const reg = require('../functions/teacherreg.js').makeTeacherRegApi({ db, gate: async () => {}, bucket, reserveAuid: async () => '', HttpsError, logger: { warn() {} }, newEventId: (p) => p + '1', now: () => Timestamp.now(), requireAdmin: async () => ({}) });
  assert.equal((await reg.lookupPreview('TCHQ63BMHPHM')).verificationStatus, 'verified');
});

// Batch 11: short Super Admin sidebar and the ID document view.
test('batch 11: short sidebar keeps every page and keeps the area lit across its tabs', async () => {
  const { GROUPS, groupFor } = await import('../public/admin-nav.mjs');
  assert.ok(GROUPS.length <= 14);
  const html = rd('public/admin.html');
  const hrefs = [...html.matchAll(/class="item" data-r="[a-z]+"(?: data-tab="[a-z]+")? href="(#\/[a-z/]+)"/g)].map((m) => m[1]);
  const inGroups = new Set(GROUPS.flatMap((g) => g.tabs.map((t) => t[1])));
  for (const href of hrefs) assert.ok(inGroups.has(href) || groupFor(href, '').id !== 'dashboard' || href === '#/dashboard', 'page reachable: ' + href);
  assert.equal(groupFor('#/plans', 'plans').id, 'plans');
  assert.equal(groupFor('#/billing', 'plans').id, 'plans');
  assert.equal(groupFor('#/billing', '').id, 'money');
  assert.equal(groupFor('#/planregistry', 'money').id, 'plans');
  assert.equal(groupFor('#/institutions/coaching', 'tuition').id, 'coaching');
  assert.equal(groupFor('#/institutions/ins-0123456789abcdef0123', 'coaching').id, 'coaching');
  assert.equal(groupFor('#/school/abc', '').id, 'schools');
  assert.match(rd('public/admin.mjs'), /admin-nav\.mjs\?v=nav1-4/);
  assert.match(rd('.htaccess'), /admin-nav\\\.mjs/);
  assert.match(rd('public/plan-hub-admin.mjs'), /grp !== 'plans'/);
  assert.match(rd('public/identity-admin.mjs'), /URL\.createObjectURL\(new Blob/);
});

test('batch 11b: tuition and coaching admin screen loads (no repeated declaration)', () => {
  const src = rd('public/institutions-admin.mjs');
  assert.equal((src.match(/const optBox =/g) || []).length, 1);
  assert.match(rd('public/admin.mjs'), /institutions-admin\.mjs\?v=m3b11-3/);
});

test('batch 11c: verification tabs move the teacher and close the document', () => {
  const src = rd('public/identity-admin.mjs');
  assert.match(src, /want = decision; close\(\); await load\(\);/);
  assert.match(src, /'Hide' : 'Open'/);
  assert.match(src, /want = k; close\(\);/);
});

test('batch 13: school app uses the full width and the plan lives in the Account menu', async () => {
  const html = rd('public/index.html');
  assert.match(html, /body\.signed-in main\{width:calc\(100% - 64px\);max-width:none\}/);
  const am = rd('public/activation.mjs');
  assert.match(am, /window\.__azizPlan = \{/); assert.match(am, /g\.stage === 'active'\) return; \/\/ shown in the Account menu/);
  assert.doesNotMatch(am, /'Your plan: '/);
  assert.match(rd('public/sign-in.mjs'), /account-menu\.mjs\?v=am2-7/);
  assert.match(rd('.htaccess'), /account-menu\\\.mjs/);
  const { planText } = await import('../public/account-menu.mjs');
  assert.deepEqual(planText({ stage: 'active', plan: 'starter', renewsOn: '2027-12-24', owner: true }), { line: 'Plan: Starter', sub: 'Renews on 2027-12-24', button: 'Upgrade plan' });
  assert.equal(planText({ stage: 'active', plan: 'starter', owner: false }).button, '');
  assert.equal(planText({ stage: 'trial', daysLeft: 3, owner: true }).sub, '3 days left');
  assert.equal(planText(null), null);
});
