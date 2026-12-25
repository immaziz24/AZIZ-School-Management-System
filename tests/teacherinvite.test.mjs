// AZIZ One Mark 02 Phase 06 (ECO076 to ECO090): inviting a teacher and the teacher's acceptance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const I = require('../functions/teacherinvite.js');
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const DAY = 86400000; const T0 = Date.parse('2026-12-09T05:00:00Z');
const GOOD = 'TCHABCDEFGHJ'; const GOOD2 = 'TCHKKKKKKKKM'; const TEN = 'ins-0123456789abcdef0123';

function setup({ seats = 5, rateOk = true, pushFails = false } = {}) {
  const data = new Map(); let n = 0; let t = T0; const pushes = []; let queue = Promise.resolve();
  const snapOf = (p) => ({ exists: data.has(p), id: p.split('/').pop(), data: () => data.get(p), ref: mk(p) });
  const children = (col) => [...data.keys()].filter((k) => k.startsWith(col + '/') && !k.slice(col.length + 1).includes('/'));
  function mk(p) { return { path: p, get: async () => snapOf(p), set: async (v, o) => { data.set(p, o && o.merge ? { ...(data.get(p) || {}), ...v } : v); }, update: async (v) => { data.set(p, { ...data.get(p), ...v }); }, delete: async () => { data.delete(p); } }; }
  function query(col, filters = [], lim = 1000) { return { where: (f, op, v) => query(col, filters.concat([[f, v]]), lim), limit: (k) => query(col, filters, k), get: async () => ({ docs: children(col).filter((k) => filters.every(([f, v]) => data.get(k)[f] === v)).slice(0, lim).map((k) => snapOf(k)) }) }; }
  const db = { doc: mk, collection: (c) => query(c),
    runTransaction(fn) { // one at a time, like contention retries on the same records; nothing is written if the callback throws
      const run = queue.then(async () => { const w = []; const tx = { get: async (r) => snapOf(r.path), set: (r, v) => { w.push(() => data.set(r.path, v)); return tx; }, update: (r, v) => { w.push(() => data.set(r.path, { ...data.get(r.path), ...v })); return tx; }, delete: (r) => { w.push(() => data.delete(r.path)); return tx; } };
        const out = await fn(tx); w.forEach((f) => f()); return out; });
      queue = run.catch(() => {}); return run; } };
  data.set('auidRegistry/' + GOOD, { type: 'teacher', status: 'active', uid: 'teach1' }); data.set('teacherProfiles/teach1', { fullName: 'Rina Das' });
  data.set('auidRegistry/' + GOOD2, { type: 'teacher', status: 'active', uid: 'teach2' }); data.set('teacherProfiles/teach2', { fullName: 'Amit Roy' });
  data.set('auidRegistry/TCHJJJJJJJJK', { type: 'teacher', status: 'retired', uid: 'old' }); data.set('auidRegistry/COAABCDEFGHJ', { type: 'coaching', status: 'active', uid: 'c1' });
  data.set('schools/sch1/members/own', { role: 'owner', active: true }); data.set('schools/sch1/members/tea', { role: 'teacher', active: true });
  const members = { owner1: { tenantId: TEN, role: 'owner' }, tchr: { tenantId: TEN, role: 'teacher' } };
  const requireMember = async (request, d, roles) => { const m = members[request.auth.uid]; if (!m || m.tenantId !== d.tenantId || !roles.includes(m.role)) throw new HttpsError('permission-denied', 'You do not have access to this account.'); return { uid: request.auth.uid, tenantId: m.tenantId, role: m.role }; };
  const state = { active: true };
  const eligibility = async (scope, scopeId, { teacherUid }) => {
    if (!state.active) return { ok: false, reason: 'This account is not active.' };
    const mem = data.get('identityMemberships/' + teacherUid + '_' + scopeId); if (mem && mem.active) return { ok: false, reason: 'This teacher is already part of your institution.' };
    const used = [...data.entries()].filter(([k, v]) => k.startsWith('identityMemberships/') && v.scopeId === scopeId && v.active && v.inviteId).length;
    if (used >= seats) return { ok: false, reason: 'A coaching centre can have up to ' + seats + ' teachers. Switch one off first.' };
    return { ok: true, name: 'Star Coaching' };
  };
  const api = I.makeTeacherInviteApi({ db, gate: { takeRate: async () => (rateOk ? { ok: true } : { ok: false, retryAfterMs: 120000 }) }, requireMember, eligibility,
    push: async (uid, p) => { pushes.push([uid, p]); if (pushFails) throw new Error('fcm down'); return 1; }, HttpsError, logger: { warn() {} }, newEventId: (p) => p + (1000 + (n += 1)), clock: () => t });
  return { api, data, pushes, state, tick: (ms) => { t += ms; } };
}
const body = (extra = {}) => ({ tenantId: TEN, auid: GOOD, role: 'teacher', employmentType: 'part-time', subjects: ['Maths', 'Physics'], classes: ['Class 10'], batches: ['Morning'], startDate: '2026-12-20', terms: 'Rs 400 an hour, 6 hours a week.', ...extra });
const as = (uid, data, verified = true) => ({ auth: { uid, token: { email_verified: verified } }, data });
const invite = (w, extra, uid = 'owner1') => w.api.institutionInvite(as(uid, body(extra)));
const rejects = (p, code, re) => assert.rejects(p, (e) => e.code === code && (!re || re.test(e.message)), code + ' ' + (re || ''));
const audits = (w) => [...w.data.entries()].filter(([k]) => k.startsWith('teacherInviteAudit/')).map(([, v]) => v);

test('ECO076 and ECO077 role, employment type, subjects, classes, batches, start date and terms are checked', () => {
  const ok = I.checkInvite(body(), T0); assert.equal(ok.clean.role, 'teacher'); assert.deepEqual(ok.clean.subjects, ['Maths', 'Physics']); assert.equal(ok.clean.startDate, '2026-12-20');
  assert.equal(Object.keys(ok.clean).includes('tenantId'), false, 'nothing else from the request is kept');
  for (const bad of [{ role: 'owner' }, { role: undefined }, { employmentType: 'slave' }, { subjects: [] }, { subjects: 'Maths' }, { subjects: [5] }, { subjects: Array(11).fill('x') }, { classes: Array(21).fill('x') }, { startDate: '2026-02-30' }, { startDate: '20-12-2026' }, { startDate: '2020-01-01' }, { startDate: '2030-01-01' }, { terms: '   ' }, { terms: undefined }])
    assert.ok(I.checkInvite(body(bad), T0).error, JSON.stringify(bad));
  assert.equal(I.checkInvite(body({ terms: '<b>Hi</b>\u0000 there' }), T0).clean.terms, 'b Hi /b there', 'markup and control characters are stripped');
  assert.equal(I.checkInvite(body({ terms: 'x'.repeat(2000) }), T0).clean.terms.length, 1000);
});

test('ECO078 only the centre owner or a school owner or principal may invite; the centre and the teacher must be eligible', async () => {
  const w = setup();
  await rejects(invite(w, {}, 'tchr'), 'permission-denied'); await rejects(invite(w, {}, 'stranger'), 'permission-denied');
  await rejects(w.api.institutionInvite(as('owner1', { ...body(), tenantId: 'ins-ffffffffffffffffffff' })), 'permission-denied');
  await rejects(w.api.institutionInvite({ data: body() }), 'unauthenticated'); await rejects(w.api.institutionInvite(as('owner1', body(), false)), 'failed-precondition', /Verify your email/);
  await rejects(w.api.schoolInvite(as('tea', { schoolId: 'sch1', ...body() })), 'permission-denied'); await rejects(w.api.schoolInvite(as('own', { schoolId: 'other', ...body() })), 'permission-denied'); await rejects(w.api.schoolInvite(as('own', { schoolId: '../x', ...body() })), 'invalid-argument');
  assert.equal((await w.api.schoolInvite(as('own', { schoolId: 'sch1', ...body() }))).status, 'pending');
  // unknown, retired and not-a-teacher IDs all say the same thing
  const msgs = []; for (const auid of ['TCHMMMMMMMMN', 'TCHJJJJJJJJK']) await w.api.institutionInvite(as('owner1', body({ auid }))).catch((e) => msgs.push(e.code + e.message)); assert.equal(new Set(msgs).size, 1);
  await rejects(invite(w, { auid: 'COAABCDEFGHJ' }), 'invalid-argument', /teacher ID/); await rejects(invite(w, { auid: 'TCH*' }), 'invalid-argument');
  const w2 = setup(); w2.state.active = false; await rejects(invite(w2), 'failed-precondition', /not active/);
  const w3 = setup({ seats: 0 }); await rejects(invite(w3), 'failed-precondition', /up to/);
  const w4 = setup(); w4.data.set('auidRegistry/TCHSEKFSEKFM', { type: 'teacher', status: 'active', uid: 'owner1' }); w4.data.set('teacherProfiles/owner1', {}); await rejects(invite(w4, { auid: 'TCHSEKFSEKFM' }), 'failed-precondition', /yourself/);
  const w5 = setup(); w5.data.set('identityMemberships/teach1_' + TEN, { uid: 'teach1', scopeId: TEN, active: true }); await rejects(invite(w5), 'failed-precondition', /already part/);
  await rejects(setup({ rateOk: false }).api.institutionInvite(as('owner1', body())), 'resource-exhausted');
});

test('ECO079 and ECO082 a pending invitation with a 14 day expiry, a private alert, and an audit line', async () => {
  const w = setup(); const r = await invite(w);
  assert.equal(r.status, 'pending'); assert.equal(r.expiresAtMs, T0 + 14 * DAY);
  const inv = w.data.get('teacherInvites/' + r.id); assert.equal(inv.teacherUid, 'teach1'); assert.equal(inv.inviterUid, 'owner1'); assert.equal(inv.scopeName, 'Star Coaching'); assert.equal(inv.status, 'pending');
  const alerts = (uid) => w.api.alertList(as(uid, {}));
  const mine = (await alerts('teach1')).items; assert.equal(mine.length, 1); assert.equal(mine[0].inviteId, r.id); assert.ok(!JSON.stringify(mine[0]).includes('400 an hour'), 'the alert does not carry the terms');
  assert.equal((await alerts('teach2')).items.length, 0, 'another teacher sees nothing'); assert.equal((await alerts('owner1')).items.length, 0, 'the inviter has no copy');
  assert.deepEqual(audits(w).map((a) => [a.event, a.actor]), [['created', 'owner1']]);
});

test('ECO080 one pending invitation per centre and teacher; a new one is possible after cancel, decline or expiry', async () => {
  const w = setup(); const a = await invite(w); await rejects(invite(w), 'already-exists', /pending invitation/);
  await rejects(Promise.all([invite(setup()), invite(setup())]).then(() => { throw Object.assign(new Error('x'), { code: 'none' }); }), 'none'); // separate centres are independent
  const w2 = setup(); const both = await Promise.allSettled([invite(w2), invite(w2)]); assert.equal(both.filter((x) => x.status === 'fulfilled').length, 1, 'two at once: only one is created'); assert.equal([...w2.data.keys()].filter((k) => k.startsWith('teacherInvites/')).length, 1);
  await w.api.institutionInviteCancel(as('owner1', { tenantId: TEN, inviteId: a.id })); assert.equal((await invite(w)).status, 'pending', 'after cancel');
  w.tick(15 * DAY); const again = await invite(w); assert.equal(again.status, 'pending', 'after expiry'); assert.equal(w.data.get('teacherInvites/' + a.id).status, 'cancelled');
  const expired = [...w.data.values()].filter((v) => v.status === 'expired'); assert.equal(expired.length, 1, 'the stale one is marked expired');
  // another teacher, or another centre, is not blocked
  assert.equal((await invite(w, { auid: GOOD2 })).status, 'pending');
});

test('ECO081 cancel, decline and expiry', async () => {
  const w = setup(); const a = await invite(w); const mine = (id) => as('teach1', { inviteId: id, decision: 'decline' });
  await rejects(w.api.institutionInviteCancel(as('tchr', { tenantId: TEN, inviteId: a.id })), 'permission-denied');
  await rejects(w.api.institutionInviteCancel(as('owner1', { tenantId: TEN, inviteId: 'TI9999' })), 'not-found');
  assert.equal((await w.api.institutionInviteCancel(as('owner1', { tenantId: TEN, inviteId: a.id }))).status, 'cancelled'); assert.equal((await w.api.institutionInviteCancel(as('owner1', { tenantId: TEN, inviteId: a.id }))).status, 'cancelled', 'cancelling twice is harmless');
  await rejects(w.api.inviteRespond(mine(a.id)), 'failed-precondition', /cancelled/);
  const b = await invite(w); assert.equal((await w.api.inviteRespond(mine(b.id))).status, 'declined'); await rejects(w.api.institutionInviteCancel(as('owner1', { tenantId: TEN, inviteId: b.id })), 'failed-precondition', /declined/);
  const c = await invite(w); w.tick(15 * DAY);
  assert.equal((await w.api.inviteGet(as('teach1', { inviteId: c.id }))).status, 'expired', 'shown as expired as soon as the time passes');
  assert.equal((await w.api.institutionInviteList(as('owner1', { tenantId: TEN }))).items.find((i) => i.id === c.id).status, 'expired');
  const r = await w.api.inviteRespond(as('teach1', { inviteId: c.id, decision: 'accept', confirmed: true })); assert.equal(r.status, 'expired'); assert.equal(w.data.get('teacherInvites/' + c.id).status, 'expired');
  assert.ok(![...w.data.keys()].some((k) => k.startsWith('identityMemberships/')), 'an expired invitation never creates a membership');
  await rejects(w.api.institutionInviteCancel(as('owner1', { tenantId: TEN, inviteId: c.id })), 'failed-precondition');
});

test('ECO083 an optional push goes to the invited teacher only; a failed push never blocks; only your own device can be added', async () => {
  const w = setup(); const r = await invite(w); assert.equal(w.pushes.length, 1); assert.equal(w.pushes[0][0], 'teach1'); assert.equal(r.pushed, 1); assert.ok(!JSON.stringify(w.pushes[0][1]).includes('400 an hour'));
  const f = setup({ pushFails: true }); const r2 = await invite(f); assert.equal(r2.status, 'pending'); assert.equal(r2.pushed, 0);
  assert.deepEqual(await w.api.deviceRegister(as('teach1', { token: 'x'.repeat(40) }, false)), { ok: true }); assert.ok([...w.data.keys()].some((k) => k.startsWith('teacherDevices/teach1/tokens/')));
  for (const token of [undefined, 'short', 'has space ' + 'x'.repeat(30), 'x'.repeat(5000), 5]) await rejects(w.api.deviceRegister(as('teach1', { token })), 'invalid-argument');
  await rejects(w.api.deviceRegister({ data: { token: 'x'.repeat(40) } }), 'unauthenticated');
});

test('ECO084 only the invited teacher can open the invitation and its terms', async () => {
  const w = setup(); const r = await invite(w); const d = await w.api.inviteGet(as('teach1', { inviteId: r.id }));
  assert.equal(d.terms, 'Rs 400 an hour, 6 hours a week.'); assert.equal(d.scopeName, 'Star Coaching'); assert.equal(d.status, 'pending'); assert.equal(d.inviterUid, undefined, 'the inviter\'s account id is not shown');
  await rejects(w.api.inviteGet(as('teach2', { inviteId: r.id })), 'not-found'); await rejects(w.api.inviteGet(as('owner1', { inviteId: r.id })), 'not-found'); await rejects(w.api.inviteGet(as('teach1', { inviteId: 'nope' })), 'invalid-argument'); await rejects(w.api.inviteGet({ data: { inviteId: r.id } }), 'unauthenticated');
  assert.equal((await w.api.inviteList(as('teach1', {}))).items.length, 1); assert.equal((await w.api.inviteList(as('teach2', {}))).items.length, 0);
  assert.ok(!JSON.stringify((await w.api.inviteList(as('teach1', {}))).items).includes('400 an hour'), 'the list is headlines only');
});

test('ECO085 to ECO087 acceptance is explicit, rechecked, creates the membership once and is audited', async () => {
  const w = setup(); const r = await invite(w); const acc = (extra = {}, uid = 'teach1') => w.api.inviteRespond(as(uid, { inviteId: r.id, decision: 'accept', confirmed: true, ...extra }));
  await rejects(acc({ confirmed: false }), 'failed-precondition', /confirm/); await rejects(acc({ confirmed: undefined }), 'failed-precondition'); await rejects(acc({ decision: 'maybe' }), 'invalid-argument');
  await rejects(w.api.inviteRespond(as('teach1', { inviteId: r.id, decision: 'accept', confirmed: true }, false)), 'failed-precondition', /Verify your email/);
  await rejects(acc({}, 'teach2'), 'not-found'); assert.ok(![...w.data.keys()].some((k) => k.startsWith('identityMemberships/')), 'nothing exists before a real acceptance');
  // rechecks: no profile, centre switched off, centre now full
  w.data.delete('teacherProfiles/teach1'); w.data.set('teacherContacts/' + require('../functions/teacherreg.js').hashContact('email', 'taken@x.in'), { uid: 'someone', kind: 'email' }); // Batch 21n: no profile is made from an email another account holds
  await rejects(w.api.inviteRespond({ auth: { uid: 'teach1', token: { email_verified: true, email: 'taken@x.in' } }, data: { inviteId: r.id, decision: 'accept', confirmed: true } }), 'failed-precondition', /another AZIZ account/); w.data.set('teacherProfiles/teach1', {});
  w.state.active = false; await rejects(acc(), 'failed-precondition', /not active/); w.state.active = true;
  w.data.set('auidRegistry/' + GOOD, { type: 'teacher', status: 'retired', uid: 'teach1' }); await rejects(acc(), 'failed-precondition', /AZIZ ID/); w.data.set('auidRegistry/' + GOOD, { type: 'teacher', status: 'active', uid: 'teach1' });
  // the real acceptance
  const done = await acc(); assert.equal(done.status, 'accepted'); const mem = w.data.get('identityMemberships/teach1_' + TEN);
  assert.equal(mem.active, true); assert.equal(mem.role, 'teacher'); assert.equal(mem.inviteId, r.id); assert.equal(mem.scope, 'institution'); assert.deepEqual(mem.subjects, ['Maths', 'Physics']);
  assert.equal(w.data.get('teacherInvites/' + r.id).status, 'accepted'); assert.equal(w.data.has('teacherInviteLocks/' + TEN + '_teach1'), false, 'the pending lock is released');
  assert.deepEqual(audits(w).map((a) => a.event), ['created', 'accepted']); assert.equal(audits(w)[1].actor, 'teach1'); assert.equal(audits(w)[1].membershipId, 'teach1_' + TEN);
  assert.equal([...w.data.keys()].filter((k) => k.startsWith('identityMemberships/')).length, 1);
});

test('ECO088 accept, decline, cancel and expiry: a finished invitation cannot be changed into another outcome', async () => {
  const w = setup(); const reply = (id, decision) => w.api.inviteRespond(as('teach1', { inviteId: id, decision, confirmed: true }));
  const a = await invite(w); assert.equal((await reply(a.id, 'accept')).status, 'accepted'); await rejects(reply(a.id, 'decline'), 'failed-precondition', /accepted/); await rejects(w.api.institutionInviteCancel(as('owner1', { tenantId: TEN, inviteId: a.id })), 'failed-precondition', /accepted/);
  const w2 = setup(); const b = await invite(w2); assert.equal((await w2.api.inviteRespond(as('teach1', { inviteId: b.id, decision: 'decline' }))).status, 'declined'); await rejects(w2.api.inviteRespond(as('teach1', { inviteId: b.id, decision: 'accept', confirmed: true })), 'failed-precondition', /declined/);
  assert.ok(![...w2.data.keys()].some((k) => k.startsWith('identityMemberships/')), 'declined means no membership');
  const w3 = setup(); const c = await invite(w3); w3.tick(14 * DAY); await rejects(w3.api.inviteRespond(as('teach1', { inviteId: c.id, decision: 'decline' })).then((r) => { if (r.status !== 'expired') throw new Error('x'); throw Object.assign(new Error('ok'), { code: 'fine' }); }), 'fine');
  assert.deepEqual(audits(w3).map((x) => x.event), ['created', 'expired']);
  // a declined teacher can be invited again later
  assert.equal((await invite(w2)).status, 'pending');
});

test('ECO089 simultaneous acceptance and retries: one membership, no double count, the seat limit holds', async () => {
  const w = setup(); const r = await invite(w); const acc = () => w.api.inviteRespond(as('teach1', { inviteId: r.id, decision: 'accept', confirmed: true }));
  const out = await Promise.all([acc(), acc(), acc()]); assert.deepEqual(out.map((x) => x.status), ['accepted', 'accepted', 'accepted']); assert.equal(out.filter((x) => !x.already).length, 1, 'exactly one did the work');
  assert.equal([...w.data.keys()].filter((k) => k.startsWith('identityMemberships/')).length, 1); assert.equal(audits(w).filter((a) => a.event === 'accepted').length, 1);
  assert.equal((await acc()).already, true, 'a retry later is harmless');
  // one seat left, two teachers accept at the same moment
  const s = setup({ seats: 1 }); const i1 = await invite(s); const i2 = await invite(s, { auid: GOOD2 });
  const res = await Promise.allSettled([s.api.inviteRespond(as('teach1', { inviteId: i1.id, decision: 'accept', confirmed: true })), s.api.inviteRespond(as('teach2', { inviteId: i2.id, decision: 'accept', confirmed: true }))]);
  assert.equal(res.filter((x) => x.status === 'fulfilled').length, 1); assert.equal(res.filter((x) => x.status === 'rejected')[0].reason.code, 'failed-precondition');
  assert.equal([...s.data.values()].filter((v) => v.inviteId && v.active).length, 1, 'never more than the limit');
  // a failed attempt leaves nothing behind
  assert.equal([...s.data.values()].filter((v) => v.status === 'accepted').length, 1);
  // a retried decline is also harmless
  const d = setup(); const di = await invite(d); const dec = () => d.api.inviteRespond(as('teach1', { inviteId: di.id, decision: 'decline' })); assert.equal((await dec()).status, 'declined'); assert.equal((await dec()).already, true);
});

test('ECO090 a workspace appears only after a successful acceptance', async () => {
  const w = setup(); const ws = async (uid = 'teach1') => (await w.api.workspaces(as(uid, {}))).items;
  assert.deepEqual(await ws(), []); const r = await invite(w); assert.deepEqual(await ws(), [], 'pending: nothing');
  await assert.rejects(w.api.inviteRespond(as('teach1', { inviteId: r.id, decision: 'accept', confirmed: false })), /confirm/); assert.deepEqual(await ws(), [], 'a refused acceptance: nothing');
  w.state.active = false; await assert.rejects(w.api.inviteRespond(as('teach1', { inviteId: r.id, decision: 'accept', confirmed: true }))); w.state.active = true; assert.deepEqual(await ws(), [], 'a failed acceptance: nothing');
  await w.api.institutionInviteCancel(as('owner1', { tenantId: TEN, inviteId: r.id })); assert.deepEqual(await ws(), [], 'cancelled: nothing');
  const r2 = await invite(w); await w.api.inviteRespond(as('teach1', { inviteId: r2.id, decision: 'accept', confirmed: true }));
  const items = await ws(); assert.equal(items.length, 1); assert.equal(items[0].name, 'Star Coaching'); assert.equal(items[0].role, 'teacher'); assert.equal(items[0].scopeId, TEN);
  assert.deepEqual(await ws('teach2'), [], 'other teachers see nothing'); w.data.set('identityMemberships/teach2_x', { uid: 'teach2', scopeId: 'x', active: false, role: 'teacher' }); assert.deepEqual(await ws('teach2'), [], 'a switched-off membership is not a workspace');
});

test('wiring: callables, gateway, rate buckets, Functions-only data, screens and the old call left alone', () => {
  const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8'); const src = read('functions/index.js'); const gate = new RegExp(src.match(/const GATEWAY_NAME = \/(.*)\/;/)[1]);
  for (const n of ['institutionTeacherInvite', 'institutionInviteList', 'institutionInviteCancel', 'schoolTeacherInvite', 'schoolInviteList', 'schoolInviteCancel', 'teacherInviteList', 'teacherInviteGet', 'teacherInviteRespond', 'teacherAlertList', 'teacherWorkspaces', 'teacherDeviceRegister']) assert.ok(src.includes('exports.' + n + ' = onCall'), n);
  for (const n of ['institutionTeacherInvite', 'institutionInviteList', 'institutionInviteCancel']) assert.ok(gate.test(n), n + ' goes through the institution gateway');
  for (const n of ['schoolTeacherInvite', 'teacherInviteRespond', 'teacherWorkspaces']) assert.ok(!gate.test(n), n);
  assert.ok(src.includes('exports.acceptTeacherInvite = onCall'), 'the existing centre-teacher invitation is untouched');
  const g = read('functions/gate.js'); assert.ok(g.includes("'teacher-invite':") && g.includes("'teacher-invite-reply':"));
  const rules = read('firestore.rules'); for (const c of ['teacherInvites', 'teacherInviteLocks', 'teacherSeatLocks', 'teacherInviteAudit', 'teacherAlerts', 'teacherDevices']) assert.ok(!rules.includes('match /' + c), c + ' has no browser rule');
  assert.match(read('public/institution.mjs'), /coaching-ui\.mjs\?v=tc-\d+/); const c = read('public/coaching-ui.mjs'); assert.match(c, /institutionTeacherInvite/); assert.match(c, /institutionInviteCancel/); assert.ok(!/innerHTML/.test(c.slice(c.indexOf('const inviteForm'), c.indexOf('const batchesFull'))));
  const t = read('public/teacher-ui.mjs'); for (const n of ['teacherInviteList', 'teacherInviteGet', 'teacherInviteRespond', 'teacherWorkspaces']) assert.ok(t.includes("'" + n + "'"), n); assert.match(t, /I have read and accept these terms/); assert.ok(!/innerHTML/.test(t.slice(t.indexOf('function invitesBox'), t.indexOf('async function profile'))));
  assert.match(read('public/teacher.html'), /teacher-ui\.mjs\?v=treg-15-sw/);
});

test('a hand-added teacher record gets the AZIZ ID once the teacher accepts', async () => {
  const w = setup(); const REC = 'institutions/' + TEN + '/teachers/TC-ABC123';
  await rejects(invite(w, { teacherRecordId: 'TC-ABC123' }), 'not-found', /not in your list/); await rejects(invite(w, { teacherRecordId: '../x' }), 'invalid-argument');
  w.data.set(REC, { name: 'Anita Kumari', status: 'active' });
  const r = await invite(w, { teacherRecordId: 'TC-ABC123' }); assert.equal(w.data.get('teacherInvites/' + r.id).legacyTeacherId, 'TC-ABC123');
  assert.equal(w.data.get(REC).auid, undefined, 'nothing is attached before the teacher accepts');
  await w.api.inviteRespond(as('teach1', { inviteId: r.id, decision: 'accept', confirmed: true }));
  assert.equal(w.data.get(REC).auid, GOOD); assert.equal(w.data.get(REC).linkedUid, 'teach1'); assert.equal(w.data.get(REC).name, 'Anita Kumari', 'the rest of the record is untouched');
  w.data.set('identityMemberships/teach1_' + TEN, { active: false, status: 'ended', scopeId: TEN }); w.data.delete('teacherInviteLocks/' + TEN + '_teach1');
  await rejects(invite(w, { teacherRecordId: 'TC-ABC123' }), 'failed-precondition', /already has an AZIZ ID/);
  const plain = await invite(w, {}); assert.equal(w.data.get('teacherInvites/' + plain.id).legacyTeacherId, undefined, 'an invite without a record works as before');
});
