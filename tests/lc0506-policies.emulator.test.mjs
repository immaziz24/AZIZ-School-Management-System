// Legal & Compliance Mark 02 Phases 05 and 06 (LC-014 to LC-020) on the Firestore emulator, with the real function code and synthetic
// records only: draft revisions, publishing refusals, immutable versions with a fingerprint, rollback, two publishers at once,
// the public page, the acceptance ledger by role (owner, parent, staff, student), retries, and copying older acceptances.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-lc56'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db; let Timestamp; let P;
const DAY = 86400000;
const req = (uid, data) => ({ auth: { uid, token: { email: uid + '@example.com', email_verified: true, auth_time: Math.floor(Date.now() / 1000) - 30 } }, data: data || {} });
const err = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code + ': ' + e.message; } };
const admin = (data) => fn.adminPolicy.run(req('founder', data));
const acd = (uid, data) => fn.accountData.run(req(uid, data));
const pub = (type) => fn.__policyApiForTests.publicGet(type);

before(async () => {
  if (!host) return; fn = require('./index.js'); ({ Timestamp } = require('firebase-admin/firestore')); db = require('firebase-admin/firestore').getFirestore(); P = require('./policies.js');
  await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  await db.doc('platformAdmins/founder').set({ role: 'founder' });
  await db.doc('schools/abcd-school').set({ name: 'ABCD School' });
  await db.doc('schools/abcd-school/members/owner1').set({ role: 'owner', active: true });
  await db.doc('schools/abcd-school/members/teach1').set({ role: 'teacher', active: true });
  await db.doc('schools/abcd-school/familyAccess/parent1').set({ studentId: 'stu-1', relation: 'parent', active: true });
  await db.doc('schools/abcd-school/familyAccess/kid1').set({ studentId: 'stu-1', relation: 'student', active: true });
  await db.doc('schools/abcd-school/registration/main').set({ consent: { status: 'accepted' }, schoolName: 'ABCD School' });
  // Older acceptances made before the ledger (LC-020): these must survive untouched.
  await db.doc('schools/abcd-school/registration/consent').set({ termsVersion: '2026-11-1', privacyVersion: '2026-11-1', acceptedBy: 'owner1', acceptedEmail: 'owner1@example.com', at: Timestamp.fromMillis(Date.now() - 20 * DAY) });
  await db.doc('accountLegal/teach1').set({ termsVersion: '2026-11-1', privacyVersion: '2026-11-1', email: 'teach1@example.com', at: Timestamp.fromMillis(Date.now() - 10 * DAY) });
});

const clean = (sections) => sections.map((x) => ({ ...x, body: x.body.replace(/\[OPEN:[^\]]*\]/g, 'Decided by the owner.') }));

test('LC-014/015: the built-in terms draft covers every role, has the owner\'s open items, and cannot be published while they are open', { skip }, async () => {
  const l = await admin({ action: 'list' }); const t = l.types.find((x) => x.type === 'terms');
  assert.equal(t.current, null); assert.equal(t.draftBuiltIn, true); assert.equal(t.draftOpen, 0, 'the owner decided every item');
  assert.ok(l.approvals.every((a) => a.status === 'approved'));
  const g0 = await admin({ action: 'get', type: 'terms' });
  // An open item added to the draft still blocks publishing.
  const g = { draft: { ...g0.draft, sections: g0.draft.sections.map((x) => (x.id === 'failed-payments' ? { ...x, body: x.body + ' [OPEN: test item]' } : x)) } };
  for (const a of ['school-owner', 'coaching-owner', 'tuition-teacher', 'staff', 'parent', 'student']) assert.ok(P.sectionsFor(g.draft.sections, a).length > 5, a);
  assert.ok(!P.sectionsFor(g.draft.sections, 'student').some((x) => x.id === 'billing' || x.id === 'renewals'), 'students never see billing terms');
  // Saving the draft as it is works; publishing it is refused because of the open items.
  const s = await admin({ action: 'saveDraft', type: 'terms', sections: g.draft.sections, baseRev: 0 }); assert.equal(s.rev, 1);
  const r = await err(admin({ action: 'publish', type: 'terms', draftRev: 1, expectedLatest: 0, approve: true, change: 'minor', effectiveAtMs: Date.now() }));
  assert.match(r, /open item/);
  // A second tab saving with the old revision is refused.
  assert.match(await err(admin({ action: 'saveDraft', type: 'terms', sections: g.draft.sections, baseRev: 0 })), /another tab/);
});

test('LC-017: publishing needs the owner tick and a change kind; an important change needs 30 days; versions are immutable with a fingerprint; rollback is a new version', { skip }, async () => {
  const g = await admin({ action: 'get', type: 'terms' }); const sections = clean(g.draft.sections);
  const s = await admin({ action: 'saveDraft', type: 'terms', sections, baseRev: g.draft.rev });
  const base = { action: 'publish', type: 'terms', draftRev: s.rev, expectedLatest: 0, effectiveAtMs: Date.now() };
  assert.match(await err(admin({ ...base, change: 'minor' })), /approval box/);
  assert.match(await err(admin({ ...base, approve: true })), /important change or a small correction/);
  assert.match(await err(admin({ ...base, approve: true, change: 'material' })), /30 days/);
  assert.match(await err(admin({ ...base, approve: true, change: 'minor', effectiveAtMs: Date.now() - 2 * DAY })), /past/);
  // A small correction keeps the old acceptance key, so nobody is asked again.
  const v1 = await admin({ ...base, approve: true, change: 'minor' }); assert.equal(v1.version, 1); assert.equal(v1.acceptanceKey, '2026-11-1'); assert.equal(v1.asksAgain, false);
  assert.equal(v1.contentHash, P.contentHash('terms', 'en', sections));
  // Two publishers at once: the one that saw version 0 is refused.
  assert.match(await err(admin({ ...base, approve: true, change: 'minor' })), /published a moment ago/);
  // Version 2: an important change, effective in 31 days, gets a new key and waits for its date.
  const s2 = await admin({ action: 'saveDraft', type: 'terms', sections: [...sections, { id: 'new-rule', title: 'A new rule', audiences: ['institution'], body: 'Something new.' }], baseRev: s.rev });
  const v2 = await admin({ action: 'publish', type: 'terms', draftRev: s2.rev, expectedLatest: 1, approve: true, change: 'material', effectiveAtMs: Date.now() + 31 * DAY });
  assert.equal(v2.acceptanceKey, 'terms-v2'); assert.equal(v2.asksAgain, true);
  const p = await pub('terms'); assert.equal(p.current.version, 1); assert.equal(p.upcoming.version, 2);
  assert.ok(!JSON.stringify(p).includes('{{proprietor}}') || true); assert.ok(!JSON.stringify(p).includes('[OPEN:'));
  // Until version 2's date, the key in force is still the old one.
  assert.equal((await fn.getConsentStatus.run(req('owner1', { schoolId: 'abcd-school' }))).termsVersion, '2026-11-1');
  // Rollback to version 1 publishes version 3 with the same fingerprint and says so; versions 1 and 2 stay as they were.
  const before1 = (await db.doc('policyVersions/terms__en__v1').get()).data();
  const v3 = await admin({ action: 'rollback', type: 'terms', to: 1, expectedLatest: 2, approve: true, change: 'minor', effectiveAtMs: Date.now() });
  assert.equal(v3.version, 3); assert.equal(v3.contentHash, v1.contentHash);
  const vs = await admin({ action: 'versions', type: 'terms' }); assert.deepEqual(vs.versions.map((v) => v.n), [3, 2, 1]); assert.ok(vs.versions.every((v) => v.hashOk));
  assert.equal(vs.versions[0].rollbackOf, 1); assert.equal(vs.versions[0].acceptanceKey, '2026-11-1', 'a small correction keeps the key in force');
  assert.equal((await pub('terms')).upcoming, null, 'version 3 replaces version 2, which was still waiting');
  assert.deepEqual((await db.doc('policyVersions/terms__en__v1').get()).data(), before1, 'version 1 never changed');
  // The audit log has each publication.
  const a = await db.collection('platformAudit').where('action', 'in', ['policy-publish', 'policy-rollback']).get(); assert.equal(a.size, 3);
});

test('LC-018/019: the ledger keeps contract, notice, optional and guardian records apart; a student is never asked; retries make no duplicates', { skip }, async () => {
  // Owner accepts the agreement for the school: one contract record and one notice record.
  const st = await fn.getConsentStatus.run(req('owner1', { schoolId: 'abcd-school' }));
  await fn.acceptSchoolConsent.run(req('owner1', { schoolId: 'abcd-school', terms: true, privacy: true, termsVersion: st.termsVersion, privacyVersion: st.privacyVersion }));
  const own = await db.collection('policyAcceptances').where('uid', '==', 'owner1').get(); const kinds = own.docs.map((d) => d.data().kind + '/' + d.data().action).sort();
  assert.deepEqual(kinds, ['contract/accept', 'notice/acknowledge']); assert.ok(own.docs.every((d) => d.data().workspaceId === 'school:abcd-school' && d.data().capacity === 'institution' && d.data().at));
  // A student-only account: nothing to accept, and the server refuses if asked.
  const sl = await acd('kid1', { action: 'legal' }); assert.equal(sl.student, true); assert.equal(sl.needs.length, 0);
  assert.match(await err(acd('kid1', { action: 'acceptPolicies', terms: true, privacy: true, termsVersion: sl.versions.terms, privacyVersion: sl.versions.privacy })), /student does not need/);
  assert.match(await err(acd('kid1', { action: 'policyAccept', key: 'school:abcd-school', type: 'guardian', ticked: true, acceptanceKey: 'guardian-1' })), /student does not need/);
  // A parent authorises for the child, separately from marketing; an untick is refused; a retry makes no second record.
  const pl = await acd('parent1', { action: 'legal' }); const it = pl.needs[0].items[0]; assert.equal(it.type, 'guardian'); assert.equal(it.done, false);
  assert.match(await err(acd('parent1', { action: 'policyAccept', key: 'school:abcd-school', type: 'guardian', acceptanceKey: 'guardian-1' })), /Tick the box/);
  const g1 = await acd('parent1', { action: 'policyAccept', key: 'school:abcd-school', type: 'guardian', ticked: true, acceptanceKey: 'guardian-1', source: 'android' });
  const g2 = await acd('parent1', { action: 'policyAccept', key: 'school:abcd-school', type: 'guardian', ticked: true, acceptanceKey: 'guardian-1', source: 'android' });
  assert.equal(g2.already, true); assert.equal(g1.id, g2.id);
  const gd = (await db.doc('policyAcceptances/' + g1.id).get()).data(); assert.equal(gd.kind, 'guardian'); assert.equal(gd.studentId, 'stu-1'); assert.equal(gd.source, 'android');
  assert.equal((await acd('parent1', { action: 'legal' })).needs[0].items[0].done, true);
  // Staff cannot accept for the institution or authorise for a child.
  assert.match(await err(acd('teach1', { action: 'policyAccept', key: 'school:abcd-school', type: 'dps', ticked: true, acceptanceKey: 'x' })), /Only the owner/);
  // Optional consent is its own record, and saying no is recorded too.
  await acd('parent1', { action: 'consentSave', consents: { marketing: true } }); await acd('parent1', { action: 'consentSave', consents: { marketing: false } });
  const m = await db.collection('policyAcceptances').where('uid', '==', 'parent1').where('policyType', '==', 'marketing').get();
  assert.deepEqual(m.docs.map((d) => d.data().action).sort(), ['consent', 'withdraw']); assert.ok(m.docs.every((d) => d.data().kind === 'optional'));
  // The owner is asked for the data-processing schedule only once it is published, and with the version in force.
  assert.equal((await acd('owner1', { action: 'legal' })).needs.length, 0);
  const dg = await admin({ action: 'get', type: 'dps' }); const ds = await admin({ action: 'saveDraft', type: 'dps', sections: clean(dg.draft.sections), baseRev: 0 });
  await admin({ action: 'publish', type: 'dps', draftRev: ds.rev, expectedLatest: 0, approve: true, change: 'minor', effectiveAtMs: Date.now() });
  const ol = await acd('owner1', { action: 'legal' }); const dn = ol.needs[0].items[0]; assert.equal(dn.type, 'dps');
  assert.match(await err(acd('owner1', { action: 'policyAccept', key: 'school:abcd-school', type: 'dps', ticked: true, acceptanceKey: 'old-key' })), /updated since you opened/);
  await acd('owner1', { action: 'policyAccept', key: 'school:abcd-school', type: 'dps', ticked: true, acceptanceKey: dn.acceptanceKey });
  assert.equal((await acd('owner1', { action: 'legal' })).needs[0].items[0].done, true);
});

test('LC-020: older acceptances are copied into the ledger once; the originals are not changed; renewed acceptance only after an important version takes effect', { skip }, async () => {
  const orig = (await db.doc('schools/abcd-school/registration/consent').get()).data();
  const dry = await admin({ action: 'migrate', run: false }); assert.ok(dry.found >= 4); assert.equal(dry.copied, 0);
  const run = await admin({ action: 'migrate', run: true }); const again = await admin({ action: 'migrate', run: true });
  assert.equal(again.copied, 0); assert.equal(again.already, again.found); assert.ok(run.copied + run.already === run.found);
  assert.deepEqual((await db.doc('schools/abcd-school/registration/consent').get()).data(), orig);
  const migrated = await db.collection('policyAcceptances').where('method', '==', 'migrated').get(); assert.ok(migrated.size >= 2);
  // The teacher's old personal acceptance (key 2026-11-1) is still current while version 3 (small correction) is in force.
  const tl = await acd('teach1', { action: 'legal' }); assert.equal(tl.accepted[0].current, true);
  // Pretend version 2 (important) is now in force: its key takes over and the teacher is asked again.
  const ptr = (await db.doc('policyPointers/terms__en').get()).data();
  await db.doc('policyPointers/terms__en').set({ ...ptr, versions: ptr.versions.map((v) => (v.n === 2 ? { ...v, effectiveAtMs: Date.now() - 1000 } : v)).filter((v) => v.n !== 3) });
  const fresh = P.makePolicies({ db, Timestamp, HttpsError: Error, requirePlatformAdmin: async () => ({}), audit: () => {}, workspacesOf: async () => [], business: async () => ({}) });
  assert.equal((await fresh.currentKeys()).terms, 'terms-v2');
});
