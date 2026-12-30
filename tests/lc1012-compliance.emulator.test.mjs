// Legal & Compliance Mark 04 Phases 10 to 12 (LC-034 to LC-043) on the Firestore emulator, real function code, synthetic records only:
// separate roles (editor cannot publish, nobody changes their own roles), translations after English, change notices, the command centre,
// privacy tickets (identity check, then a data request) kept from staff without the privacy permission, and the support report.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const host = process.env.FIRESTORE_EMULATOR_HOST; const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-lc1012'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db; const DAY = 86400000;
const req = (uid, data) => ({ auth: { uid, token: { email: uid + '@example.com', email_verified: true, auth_time: Math.floor(Date.now() / 1000) - 30 } }, data: data || {} });
const err = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code + ': ' + e.message; } };
const clean = (s) => s.map((x) => ({ ...x, body: x.body.replace(/\[OPEN:[^\]]*\]/g, 'Decided.') }));

before(async () => {
  if (!host) return; fn = require('./index.js'); db = require('firebase-admin/firestore').getFirestore();
  await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  await db.doc('platformAdmins/owner1').set({ email: 'owner1@example.com' });
  await db.doc('platformAdmins/editor1').set({ email: 'editor1@example.com', legalRoles: ['legal-editor'] });
  await db.doc('platformAdmins/agent1').set({ email: 'agent1@example.com', legalRoles: ['support-agent'] });
  await db.doc('platformStaff/staff1').set({ email: 'staff1@example.com', status: 'active', perms: { support: true } });
  await db.doc('schools/abcd-school').set({ name: 'ABCD School' });
  const t = Date.now(); const base = { status: 'open', subject: 'Help', name: 'Asha Roy', email: 'asha@example.com', role: 'parent', message: 'x', dueFirstAtMs: t + DAY, dueResolveAtMs: t + 5 * DAY };
  await db.doc('supportEnquiries/AZ-261230-PRIV1').set({ ...base, ref: 'AZ-261230-PRIV1', category: 'privacy', createdAtMs: t - 2 * DAY, updatedAtMs: t });
  await db.doc('supportEnquiries/AZ-261230-BILL1').set({ ...base, ref: 'AZ-261230-BILL1', category: 'billing', createdAtMs: t - DAY, updatedAtMs: t, status: 'resolved', firstResponseAtMs: t - DAY + 3600000, resolvedAtMs: t - DAY + 7200000 });
  await db.doc('supportEnquiries/AZ-261230-GEN01').set({ ...base, ref: 'AZ-261230-GEN01', category: 'general', createdAtMs: t - 9 * DAY, updatedAtMs: t });
});

test('LC-036: an editor saves drafts but cannot publish; finance actions need the finance role; only the owner gives roles, never to themselves', { skip }, async () => {
  const pol = (uid, data) => fn.adminPolicy.run(req(uid, data));
  const g = await pol('editor1', { action: 'get', type: 'refund' }); const s = await pol('editor1', { action: 'saveDraft', type: 'refund', sections: clean(g.draft.sections), baseRev: 0 }); assert.equal(s.rev, 1);
  assert.match(await err(pol('editor1', { action: 'publish', type: 'refund', draftRev: 1, expectedLatest: 0, approve: true, change: 'minor', effectiveAtMs: Date.now() })), /legal publisher role/);
  assert.match(await err(fn.adminRefundList.run(req('editor1', {}))), /finance approver role/);
  assert.match(await err(fn.adminCommerce.run(req('agent1', { action: 'disputes' }))), /^ok$|ok/); // reading the list is open
  assert.match(await err(fn.adminCommerce.run(req('agent1', { action: 'disputeGet', id: 'disp_ABCDEF123' }))), /finance approver role/);
  assert.match(await err(fn.adminCompliance.run(req('editor1', { action: 'rolesSet', uid: 'agent1', roles: ['legal-publisher'] }))), /Only the owner/);
  assert.match(await err(fn.adminCompliance.run(req('owner1', { action: 'rolesSet', uid: 'owner1', roles: [] }))), /your own roles/);
  await fn.adminCompliance.run(req('owner1', { action: 'rolesSet', uid: 'editor1', roles: ['legal-editor', 'legal-publisher', 'nonsense'] }));
  assert.deepEqual((await db.doc('platformAdmins/editor1').get()).data().legalRoles, ['legal-editor', 'legal-publisher']);
  const p = await pol('editor1', { action: 'publish', type: 'refund', draftRev: 1, expectedLatest: 0, approve: true, change: 'minor', effectiveAtMs: Date.now() }); assert.equal(p.version, 1);
  const r = await fn.adminCompliance.run(req('owner1', { action: 'roles' })); assert.equal(r.canEdit, true); assert.equal(r.admins.find((x) => x.uid === 'owner1').owner, true);
  const denied = await db.collection('platformAudit').where('action', '==', 'denied-role').get(); assert.ok(denied.size >= 3);
});

test('LC-040 and LC-035: a translation needs English first and the checked tick; it shows on the public page; an important English change is announced', { skip }, async () => {
  const pol = (data) => fn.adminPolicy.run(req('owner1', data));
  assert.match(await err(pol({ action: 'copyEnglish', type: 'delivery', locale: 'bn', baseRev: 0 })), /English version first/);
  const g = await pol({ action: 'get', type: 'delivery' }); const s = await pol({ action: 'saveDraft', type: 'delivery', sections: g.draft.sections, baseRev: 0 });
  await pol({ action: 'publish', type: 'delivery', draftRev: s.rev, expectedLatest: 0, approve: true, change: 'minor', effectiveAtMs: Date.now() });
  const c = await pol({ action: 'copyEnglish', type: 'delivery', locale: 'bn', baseRev: 0 }); assert.equal(c.fromEnglishVersion, 1);
  const bg = await pol({ action: 'get', type: 'delivery', locale: 'bn' }); const bs = await pol({ action: 'saveDraft', type: 'delivery', locale: 'bn', sections: bg.draft.sections.map((x) => ({ ...x, body: 'বাংলা: ' + x.body })), baseRev: bg.draft.rev });
  const base = { action: 'publish', type: 'delivery', locale: 'bn', draftRev: bs.rev, expectedLatest: 0, approve: true, change: 'material', effectiveAtMs: Date.now() };
  assert.match(await err(pol(base)), /qualified person/);
  const v = await pol({ ...base, translationApproved: true }); assert.equal(v.asksAgain, false, 'a translation never asks anyone to accept again'); assert.equal(v.acceptanceKey, (await db.doc('policyVersions/delivery__en__v1').get()).data().acceptanceKey);
  const pub = await fn.__policyApiForTests.publicGet('delivery', 'bn'); assert.equal(pub.locale, 'bn'); assert.deepEqual(pub.available, ['en', 'bn']); assert.match(pub.current.sections[0].body, /^বাংলা/);
  const hi = await fn.__policyApiForTests.publicGet('delivery', 'hi'); assert.equal(hi.locale, 'en'); assert.equal(hi.fallback, true);
  // An important English change creates a notice that the Account Centre shows until its date.
  const tg = await pol({ action: 'get', type: 'terms' }); const ts = await pol({ action: 'saveDraft', type: 'terms', sections: clean(tg.draft.sections), baseRev: 0 });
  await pol({ action: 'publish', type: 'terms', draftRev: ts.rev, expectedLatest: 0, approve: true, change: 'material', effectiveAtMs: Date.now() + 31 * DAY });
  const n = await fn.__policyApiForTests.notices(); assert.equal(n.length, 1); assert.equal(n[0].type, 'terms');
  await pol({ action: 'notifySet', inApp: false }); assert.equal((await fn.__policyApiForTests.notices()).length, 0, 'switched off in the settings'); await pol({ action: 'notifySet', inApp: true });
});

test('LC-034/037: the command centre counts what is waiting, coverage and exceptions; analytics are counts only', { skip }, async () => {
  const o = await fn.adminCompliance.run(req('owner1', { action: 'overview' }));
  assert.ok(o.approvals.some((x) => /Live payments/.test(x.what))); assert.ok(o.policies.find((x) => x.type === 'refund').published === 1);
  assert.equal(o.grievances.enquiriesOpen, 2); assert.equal(o.coverage.school.total, 1);
  const a = await fn.adminCompliance.run(req('agent1', { action: 'analytics' })); assert.equal(a.months.length, 6); assert.ok(a.series['Website enquiries']); assert.doesNotMatch(JSON.stringify(a), /asha|Asha/);
});

test('LC-041 to LC-043: privacy tickets are hidden without the permission; identity check before a data request; report counts by role', { skip }, async () => {
  const desk = (uid, data) => fn.adminEnquiries.run(req(uid, data));
  const ag = await desk('agent1', { action: 'list' }); assert.ok(!ag.items.some((x) => x.category === 'privacy'), 'support agent without privacy does not see privacy tickets'); assert.ok(ag.items.some((x) => x.category === 'billing'));
  await db.doc('platformStaff/staff1').update({ perms: { support: true, payments: false } }); const st = await desk('staff1', { action: 'list' }); assert.ok(!st.items.some((x) => ['billing', 'refund', 'privacy'].includes(x.category)));
  assert.match(await err(desk('agent1', { action: 'get', ref: 'AZ-261230-PRIV1' })), /Unknown reference/);
  assert.match(await err(desk('owner1', { action: 'toPrivacy', ref: 'AZ-261230-PRIV1', kind: 'access' })), /Check who is asking first/);
  assert.match(await err(desk('owner1', { action: 'verify', ref: 'AZ-261230-PRIV1', method: 'guess' })), /how the identity was checked/);
  await desk('owner1', { action: 'verify', ref: 'AZ-261230-PRIV1', method: 'email-match' });
  const m = await desk('owner1', { action: 'toPrivacy', ref: 'AZ-261230-PRIV1', kind: 'access' }); assert.match(m.privacyRequestId, /^P-/);
  const again = await desk('owner1', { action: 'toPrivacy', ref: 'AZ-261230-PRIV1', kind: 'access' }); assert.equal(again.privacyRequestId, m.privacyRequestId, 'moved once');
  const pr = (await db.doc('platformPrivacyRequests/' + m.privacyRequestId).get()).data(); assert.equal(pr.status, 'verified'); assert.equal(pr.enquiryRef, 'AZ-261230-PRIV1'); assert.ok(pr.legalDueAtMs > pr.dueAtMs);
  const ev = await db.collection('supportEnquiries/AZ-261230-PRIV1/events').get(); assert.ok(ev.docs.every((x) => x.data().internal === true), 'the identity check and the move are internal notes');
  const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10); const from = new Date(Date.now() - 20 * DAY + 330 * 60000).toISOString().slice(0, 10);
  const own = await desk('owner1', { action: 'report', from, to: today }); assert.equal(own.received, 3); assert.equal(own.firstReplyHours.median, 1); assert.doesNotMatch(own.csv, /Asha|asha@/);
  const agr = await desk('agent1', { action: 'report', from, to: today }); assert.equal(agr.received, 2, 'privacy tickets are not counted for someone who cannot see them'); assert.equal(agr.seesPrivacy, false);
  assert.match(await err(desk('editor1', { action: 'list' })), /Only the Super Admin or support staff/);
});
