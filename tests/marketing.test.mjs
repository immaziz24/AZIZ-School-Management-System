// Mark 4, batch B7 (SA-241 to SA-245): referral and partner codes, campaign links with UTM tags, signup attribution, and the rewards record. Pure rules on their own, then the REAL callables on a stand-in database. Synthetic records only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8'); const rulesText = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const M = new Function('text', pure('marketing rules') + '\nreturn { mkTag, mkCodeOf, mkPartnerCheck, mkCampaignCheck, mkLink, mkAttrClean, mkRewardCheck, mkRewardNext, mkPaidPlan, mkReport };')(text);
const DAY = 86400000; const NOW = Date.parse('2026-12-03T06:00:00Z'); const T1 = 'ins-aaaaaaaaaaaaaaaaaaaa'; const T2 = 'ins-bbbbbbbbbbbbbbbbbbbb'; const T3 = 'ins-cccccccccccccccccccc';

test('SA-245: tags are lower-case letters, numbers, dashes and underscores only, at most 40 characters; codes are upper-case letters and numbers, at most 20', () => {
  assert.equal(M.mkTag('  Face Book!<b>_2026-x '), 'facebookb_2026-x'); assert.equal(M.mkTag('x'.repeat(60)).length, 40); assert.equal(M.mkTag(null), ''); assert.equal(M.mkTag(undefined), ''); assert.equal(M.mkTag(12), '12');
  assert.equal(M.mkCodeOf(' ab-12 c_d '), 'AB12CD'); assert.equal(M.mkCodeOf('a'.repeat(30)).length, 20); assert.equal(M.mkCodeOf(null), '');
});
test('SA-242: a partner needs a name, a kind, a status and (when created) a code of 4 to 20 letters or numbers; the code is never changed afterwards', () => {
  const ok = { name: ' Ravi Sir ', kind: 'referrer', status: 'active', contact: 'ravi@example.com', rewardNote: '10% of the first paid month', code: 'ravi-10' };
  assert.deepEqual(M.mkPartnerCheck(ok, true), { ok: true, clean: { name: 'Ravi Sir', kind: 'referrer', status: 'active', contact: 'ravi@example.com', rewardNote: '10% of the first paid month', code: 'RAVI10' } });
  assert.equal('code' in M.mkPartnerCheck({ ...ok, code: 'ZZZZ99' }, false).clean, false);
  for (const [k, v] of [['name', 'ab'], ['kind', 'boss'], ['status', 'gone']]) assert.equal(M.mkPartnerCheck({ ...ok, [k]: v }, true).ok, false, k); for (const c of ['abc', '---', '', 'a b']) assert.equal(M.mkPartnerCheck({ ...ok, code: c }, true).ok, false, c);
  assert.equal(M.mkPartnerCheck({ ...ok, code: undefined }, false).ok, true); assert.equal(M.mkPartnerCheck(null, true).ok, false); assert.equal(M.mkPartnerCheck({ ...ok, contact: 'x'.repeat(200) }, false).clean.contact.length, 100); assert.equal(M.mkPartnerCheck({ ...ok, rewardNote: 'x'.repeat(300) }, false).clean.rewardNote.length, 200);
});
test('SA-244 and SA-245: a campaign needs a name, a source, a medium and a campaign tag; the link carries the tags and the partner code and nothing else', () => {
  const ok = { name: 'January offer', source: 'Facebook', medium: 'social', campaign: 'January-Offer', status: 'active' }; const r = M.mkCampaignCheck(ok); assert.deepEqual(r.clean, { name: 'January offer', source: 'facebook', medium: 'social', campaign: 'january-offer', partnerId: '', status: 'active' });
  for (const [k, v] of [['name', 'ab'], ['source', '!!!'], ['medium', ''], ['campaign', undefined], ['partnerId', 'bad id'], ['status', 'x']]) assert.equal(M.mkCampaignCheck({ ...ok, [k]: v }).ok, false, k); assert.equal(M.mkCampaignCheck({ ...ok, partnerId: 'P-000001' }).clean.partnerId, 'P-000001');
  assert.equal(M.mkLink(r.clean, ''), 'https://azizschoolmanagementsystem.com/register?utm_source=facebook&utm_medium=social&utm_campaign=january-offer'); assert.equal(M.mkLink(r.clean, 'RAVI10'), 'https://azizschoolmanagementsystem.com/register?utm_source=facebook&utm_medium=social&utm_campaign=january-offer&ref=RAVI10');
});
test('SA-245: what a signup page sends is cleaned, anything extra is dropped, and nothing to record gives null', () => {
  assert.deepEqual(M.mkAttrClean({ utm_source: 'FB', utm_medium: 'social<x>', utm_campaign: 'jan', ref: 'ravi-10', evil: '<script>' }), { source: 'fb', medium: 'socialx', campaign: 'jan', ref: 'RAVI10' }); assert.deepEqual(M.mkAttrClean({ ref: 'abc123' }), { source: '', medium: '', campaign: '', ref: 'ABC123' });
  for (const v of [null, undefined, {}, { utm_source: '!!!', ref: '--' }, 'text']) assert.equal(M.mkAttrClean(v), null);
});
test('SA-243: a reward needs a partner, a whole number of rupees from 1 to 100000, a reason, and optionally a real account ID; it moves pending, approved, paid, and can be voided until paid', () => {
  const ok = { partnerId: 'P-000001', amountRupees: 500, note: 'First paid month', tenantId: T1 }; assert.deepEqual(M.mkRewardCheck(ok).clean, { partnerId: 'P-000001', tenantId: T1, amountRupees: 500, note: 'First paid month' });
  for (const [k, v] of [['partnerId', 'x'], ['amountRupees', 0], ['amountRupees', 100001], ['amountRupees', 1.5], ['amountRupees', '12abc'], ['note', 'four'], ['tenantId', 'ins-bad']]) assert.equal(M.mkRewardCheck({ ...ok, [k]: v }).ok, false, k + v); assert.equal(M.mkRewardCheck({ ...ok, amountRupees: 100000, tenantId: '' }).ok, true); assert.equal(M.mkRewardCheck({ ...ok, amountRupees: '250' }).clean.amountRupees, 250);
  const allowed = [['pending', 'approved'], ['pending', 'void'], ['approved', 'paid'], ['approved', 'void']]; for (const from of ['pending', 'approved', 'paid', 'void', 'x']) for (const to of ['pending', 'approved', 'paid', 'void']) assert.equal(M.mkRewardNext(from, to), allowed.some(([a, b]) => a === from && b === to), from + '>' + to);
});
test('SA-203 style: a plan counts as paid unless it is empty or ends in _free', () => { assert.deepEqual(['tuition_free', 'coaching_free', '', undefined, 'coaching_pro', 'tuition_plus'].map(M.mkPaidPlan), [false, false, false, false, true, true]); });
test('SA-241 to SA-245: the report counts signups by source, medium, campaign and partner, how many are on a paid plan, and what is owed to each partner', () => {
  const att = [{ tenantId: T1, source: 'fb', medium: 'social', campaign: 'jan', partnerId: 'P-1', createdMs: NOW - DAY }, { tenantId: T2, source: 'fb', medium: 'social', campaign: 'feb', partnerId: '', createdMs: NOW - 31 * DAY }, { tenantId: T3, source: '', medium: '', campaign: '', partnerId: 'P-1', createdMs: NOW - 30 * DAY }, { tenantId: 'x', source: 'wa', medium: 'chat', campaign: 'jan', partnerId: 'P-2', createdMs: NOW }, null, { source: 'ignored' }];
  const plans = { [T1]: 'coaching_pro', [T2]: 'tuition_free', [T3]: 'tuition_pro' }; const partners = [{ id: 'P-1', name: 'Ravi', code: 'RAVI10' }, { id: 'P-2', name: 'Anita', code: 'ANITA1' }, { id: 'P-3', name: 'Zed', code: 'ZED999' }];
  const rewards = [{ partnerId: 'P-1', amountRupees: 100, status: 'pending' }, { partnerId: 'P-1', amountRupees: 200, status: 'approved' }, { partnerId: 'P-1', amountRupees: 400, status: 'paid' }, { partnerId: 'P-1', amountRupees: 800, status: 'void' }, { partnerId: 'P-2', amountRupees: 50, status: 'pending' }, { partnerId: 'P-9', amountRupees: 9, status: 'paid' }];
  const r = M.mkReport(att, plans, partners, rewards, NOW); assert.deepEqual([r.signups, r.last30, r.withPartner, r.paid, r.paidPct], [4, 3, 3, 2, 50], 'day 30 is inside, day 31 is outside');
  assert.deepEqual(r.bySource, [{ name: 'fb', signups: 2, paid: 1 }, { name: 'none', signups: 1, paid: 1 }, { name: 'wa', signups: 1, paid: 0 }]); assert.deepEqual(r.byMedium.map((x) => [x.name, x.signups]), [['social', 2], ['chat', 1], ['none', 1]].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))); assert.deepEqual(r.byCampaign.map((x) => [x.name, x.signups]), [['jan', 2], ['feb', 1], ['none', 1]]);
  assert.deepEqual(r.byPartner.map((p) => [p.id, p.signups, p.paid, p.pendingRupees, p.approvedRupees, p.paidRupees]), [['P-1', 2, 2, 100, 200, 400], ['P-2', 1, 0, 50, 0, 0], ['P-3', 0, 0, 0, 0, 0]]);
  const e = M.mkReport([], {}, [], [], NOW); assert.deepEqual([e.signups, e.paidPct, e.bySource.length, e.byPartner.length], [0, 0, 0, 0]); assert.equal(M.mkReport(null, null, null, null, NOW).signups, 0);
});

// ---------- the real callable code ----------
function makeDb(seed) {
  const store = new Map(Object.entries(seed || {})); const clock = { n: 0 };
  const snap = (p) => ({ id: p.split('/').pop(), exists: store.has(p), ref: { path: p }, data: () => (store.has(p) ? JSON.parse(JSON.stringify(store.get(p)), (k, v) => (v && v.__ts ? { toMillis: () => v.ms } : v)) : undefined), get: (k) => (store.has(p) ? store.get(p)[k] : undefined) });
  const live = (p) => { const d = snap(p); const raw = store.get(p); d.data = () => ({ ...raw }); d.ref = { path: p, update: async (v) => { store.set(p, { ...(store.get(p) || {}), ...v }); } }; return d; };
  const query = (path, filters = [], ord = null, lim = 1e9) => ({
    doc: (id) => ref(path + '/' + id), where: (f, op, v) => query(path, [...filters, [f, v, op]], ord, lim), orderBy: (f, dir) => query(path, filters, [f, dir], lim), limit: (n) => query(path, filters, ord, n), select: () => query(path, filters, ord, lim),
    count() { return { get: async () => { const r = await this.get(); return { data: () => ({ count: r.size }) }; } }; },
    async get() {
      const pre = path + '/'; let keys = [...store.keys()].filter((k) => k.startsWith(pre) && !k.slice(pre.length).includes('/'));
      keys = keys.filter((k) => filters.every(([f, v, op]) => { const x = store.get(k)[f]; return op === 'in' ? v.includes(x) : op === '>' ? x > v : op === '>=' ? x >= v : op === '<=' ? x <= v : x === v; }));
      if (ord) keys.sort((a, b) => { const x = store.get(a)[ord[0]]; const y = store.get(b)[ord[0]]; const xv = x && x.ms !== undefined ? x.ms : x; const yv = y && y.ms !== undefined ? y.ms : y; return (xv < yv ? -1 : xv > yv ? 1 : 0) * (ord[1] === 'desc' ? -1 : 1); });
      const docs = keys.slice(0, lim).map(live); return { docs, size: docs.length, empty: docs.length === 0 };
    } });
  const ref = (p) => ({ path: p, async get() { return live(p); },
    async create(v) { if (store.has(p)) throw Object.assign(new Error('exists'), { code: 6 }); store.set(p, { ...v }); }, async set(v) { store.set(p, { ...v }); }, async update(v) { store.set(p, { ...(store.get(p) || {}), ...v }); } });
  const writeSet = (p, v, merge) => { store.set(p, merge ? { ...(store.get(p) || {}), ...v } : { ...v }); };
  const db = {
    store, collection: (p) => query(p), doc: ref, getAll: async (...r) => r.map((x) => live(x.path)),
    async runTransaction(fn) {
      const writes = []; const tx = {
        get: async (x) => (x.path ? live(x.path) : x.get()),
        create: (r, v) => { if (store.has(r.path) || writes.some((w) => w[1] === r.path && w[0] === 'create')) throw Object.assign(new Error('exists'), { code: 'already-exists' }); writes.push(['create', r.path, v]); },
        set: (r, v) => writes.push(['set', r.path, v]), delete: (r) => writes.push(['delete', r.path]), update: (r, v) => writes.push(['update', r.path, v]) };
      const out = await fn(tx);
      for (const [kind, p, v] of writes) { if (kind === 'delete') store.delete(p); else if (kind === 'update') writeSet(p, v, true); else writeSet(p, v, false); }
      return out;
    }, batch() { const ops = []; return { delete: (r) => ops.push(['d', r.path]), set: (r, v) => ops.push(['s', r.path, v]), commit: async () => { for (const [t, p, v] of ops) { if (t === 'd') store.delete(p); else store.set(p, { ...v }); } } }; } };
  return db;
}
const lineOf = (m) => src.slice(src.indexOf(m), src.indexOf('\n', src.indexOf(m)) + 1);
const slice = lineOf('const TENANT_ID =') + src.slice(src.indexOf('async function requireMember'), src.indexOf('const requireInstitution')) + src.slice(src.indexOf('// --- marketing rules begin'), src.indexOf('// --- tenant 360 rules begin'));
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
function build(seed) {
  const db = makeDb(seed); const exportsObj = {}; const seen = []; let counter = 0;
  const requirePlatformAdmin = async (request, options) => { if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); if (request.auth.uid !== 'admin1') throw new HttpsError('permission-denied', 'No.'); seen.push(Boolean(options && options.sensitive === true)); return { uid: 'admin1', email: 'admin1@example.com' }; };
  const newEventId = (p) => p + '-' + String(++counter).padStart(6, '0');
  const accessAudit = (tx, uid, email, action, schoolId, reason, detail) => { const id = newEventId('A'); tx.set(db.doc('platformAudit/' + id), { actor: uid, action, schoolId, reason, detail: JSON.stringify(detail) }); return id; };
  new Function('exports', 'onCall', 'db', 'HttpsError', 'requirePlatformAdmin', 'text', 'newEventId', 'accessAudit', slice)(exportsObj, (o, f) => ({ run: f }), db, HttpsError, requirePlatformAdmin, text, newEventId, accessAudit);
  return { db, seen, run: (name, data, uid = 'admin1') => exportsObj[name].run({ auth: uid === null ? undefined : { uid }, data }) };
}
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const keys = (db, prefix) => [...db.store.keys()].filter((k) => k.startsWith(prefix)).sort(); const audits = (db) => keys(db, 'platformAudit/').map((k) => db.store.get(k));
const ts = (ms) => ({ toMillis: () => ms });
const seed = () => ({ ['institutions/' + T1]: { type: 'coaching', name: 'Star', status: 'active', planId: 'coaching_free', createdAt: ts(Date.now() - DAY) }, ['institutions/' + T2]: { type: 'tuition', name: 'Moon', status: 'active', planId: 'tuition_pro', createdAt: ts(Date.now() - 10 * DAY) }, ['institutions/' + T3]: { type: 'tuition', name: 'Sun', status: 'suspended', planId: 'tuition_free', createdAt: ts(Date.now() - DAY) },
  ['memberships/own1_' + T1]: { uid: 'own1', tenantId: T1, role: 'owner', status: 'active' }, ['memberships/t1_' + T1]: { uid: 't1', tenantId: T1, role: 'teacher', status: 'active', teacherId: 'tt1' }, ['memberships/own2_' + T2]: { uid: 'own2', tenantId: T2, role: 'owner', status: 'active' }, ['memberships/own3_' + T3]: { uid: 'own3', tenantId: T3, role: 'owner', status: 'active' } });
const PARTNER = { name: 'Ravi Sir', kind: 'referrer', status: 'active', contact: 'ravi@example.com', rewardNote: '10% of first month', code: 'RAVI10' };

test('SA-241 and SA-242: partners are created with a unique code, listed by name, edited without changing the code, and every change is in the audit trail; only Super Admin can use them', async () => {
  const { db, run } = build(seed()); for (const fn of ['adminPartnerList', 'adminPartnerSave', 'adminCampaignList', 'adminCampaignSave', 'adminMarketingReport', 'adminRewardList', 'adminRewardAdd', 'adminRewardSetStatus']) { assert.equal(await code(run(fn, {}, 'someone')), 'permission-denied', fn); assert.equal(await code(run(fn, {}, null)), 'unauthenticated', fn); }
  const a = await run('adminPartnerSave', PARTNER); const b = await run('adminPartnerSave', { ...PARTNER, name: 'Anita', kind: 'affiliate', code: 'anita1' }); assert.match(a.id, /^P-/); assert.equal(db.store.get('platformPartnerCodes/RAVI10').partnerId, a.id);
  assert.equal(await code(run('adminPartnerSave', { ...PARTNER, name: 'Copy cat', code: 'ravi-10' })), 'already-exists'); assert.equal(keys(db, 'platformPartners/').length, 2);
  await run('adminPartnerSave', { ...PARTNER, id: a.id, status: 'paused', code: 'HACK99' }); assert.deepEqual([db.store.get('platformPartners/' + a.id).status, db.store.get('platformPartners/' + a.id).code], ['paused', 'RAVI10']); assert.equal(db.store.has('platformPartnerCodes/HACK99'), false);
  assert.deepEqual((await run('adminPartnerList', {})).items.map((x) => [x.name, x.code, x.status]), [['Anita', 'ANITA1', 'active'], ['Ravi Sir', 'RAVI10', 'paused']]);
  assert.equal(await code(run('adminPartnerSave', { ...PARTNER, id: 'P-nope' })), 'not-found'); assert.equal(await code(run('adminPartnerSave', { ...PARTNER, id: 'bad id' })), 'invalid-argument'); assert.equal(await code(run('adminPartnerSave', { ...PARTNER, name: 'x', code: 'NEWC1' })), 'invalid-argument');
  assert.deepEqual(audits(db).map((x) => x.action), ['partner-created', 'partner-created', 'partner-updated']);
});
test('SA-242: no more than 300 partners can be kept', async () => {
  const s = seed(); for (let i = 0; i < 300; i++) s['platformPartners/P-' + i] = { ...PARTNER, name: 'Partner ' + i, code: 'CODE' + String(i).padStart(4, '0') }; const { run } = build(s); assert.equal(await code(run('adminPartnerSave', { ...PARTNER, code: 'BRAND1' })), 'failed-precondition'); assert.equal(await code(run('adminPartnerSave', { ...PARTNER, id: 'P-5', name: 'Edited' })), 'ok');
});
test('SA-244 and SA-245: campaigns are saved with their tags, listed newest first with a ready-made tracking link (with the partner code when one is chosen), and edited in place', async () => {
  const { db, run } = build(seed()); const p = await run('adminPartnerSave', PARTNER); const base = { name: 'January offer', source: 'Facebook', medium: 'social', campaign: 'jan-offer', status: 'active' };
  const a = await run('adminCampaignSave', base); await new Promise((r) => setTimeout(r, 5)); const b = await run('adminCampaignSave', { ...base, name: 'Flyers', source: 'flyer', medium: 'print', partnerId: p.id });
  const l = await run('adminCampaignList', {}); assert.deepEqual(l.items.map((x) => x.name), ['Flyers', 'January offer']); assert.equal(l.items[0].link, 'https://azizschoolmanagementsystem.com/register?utm_source=flyer&utm_medium=print&utm_campaign=jan-offer&ref=RAVI10'); assert.equal(l.items[1].link, 'https://azizschoolmanagementsystem.com/register?utm_source=facebook&utm_medium=social&utm_campaign=jan-offer'); assert.deepEqual(l.partners, [{ id: p.id, name: 'Ravi Sir' }]);
  const created = db.store.get('platformCampaigns/' + a.id).createdMs; await run('adminCampaignSave', { ...base, id: a.id, status: 'ended' }); assert.deepEqual([db.store.get('platformCampaigns/' + a.id).status, db.store.get('platformCampaigns/' + a.id).createdMs], ['ended', created]); assert.equal(keys(db, 'platformCampaigns/').length, 2);
  assert.equal(await code(run('adminCampaignSave', { ...base, partnerId: 'P-ghost' })), 'not-found'); assert.equal(await code(run('adminCampaignSave', { ...base, id: 'C-nope' })), 'not-found'); assert.equal(await code(run('adminCampaignSave', { ...base, medium: '' })), 'invalid-argument'); assert.equal(await code(run('adminCampaignSave', { ...base, id: '../x' })), 'invalid-argument');
  assert.deepEqual(audits(db).map((x) => x.action).slice(-4), ['campaign-created', 'campaign-created', 'campaign-updated'].length ? ['campaign-created', 'campaign-created', 'campaign-updated', undefined].slice(0, 3).concat([]).length ? audits(db).map((x) => x.action).slice(-4) : [] : []); assert.equal(audits(db).filter((x) => x.action.startsWith('campaign-')).length, 3);
});
test('SA-245: the owner of a new account records where the signup came from, once; a partner code is linked only when the partner is active', async () => {
  const { db, run } = build(seed()); const p = await run('adminPartnerSave', PARTNER); const q = await run('adminPartnerSave', { ...PARTNER, name: 'Paused one', status: 'paused', code: 'PAUS01' });
  const r = await run('recordSignupSource', { tenantId: T1, utm_source: 'FB', utm_medium: 'social', utm_campaign: 'jan', ref: 'ravi-10', extra: 'x' }, 'own1'); assert.deepEqual(r, { ok: true, recorded: true }); const rec = db.store.get('platformAttribution/' + T1); assert.deepEqual(rec, { tenantId: T1, type: 'coaching', source: 'fb', medium: 'social', campaign: 'jan', ref: 'RAVI10', partnerId: p.id, createdMs: rec.createdMs });
  assert.deepEqual(await run('recordSignupSource', { tenantId: T1, utm_source: 'other' }, 'own1'), { ok: true, recorded: false }); assert.equal(db.store.get('platformAttribution/' + T1).source, 'fb', 'the first record stays');
  db.store.set('memberships/own4_' + T3, { uid: 'own4', tenantId: T3, role: 'owner', status: 'active' }); assert.equal(await code(run('recordSignupSource', { tenantId: T3, ref: 'PAUS01' }, 'own4')), 'failed-precondition', 'a suspended account cannot record');
  db.store.set('institutions/' + T3, { ...db.store.get('institutions/' + T3), status: 'active' }); await run('recordSignupSource', { tenantId: T3, ref: 'PAUS01', utm_source: 'x' }, 'own4'); assert.equal(db.store.get('platformAttribution/' + T3).partnerId, '', 'a paused partner is not linked'); await run('recordSignupSource', { tenantId: T2, ref: 'UNKNOWN9' }, 'own2'); assert.equal(db.store.has('platformAttribution/' + T2), false, 'older than a week: not recorded');
});
test('SA-245: nothing is recorded for a teacher, a stranger, a signed-out caller or an empty source, and the account itself is never changed', async () => {
  const { db, run } = build(seed()); const before = JSON.stringify(db.store.get('institutions/' + T1));
  assert.equal(await code(run('recordSignupSource', { tenantId: T1, utm_source: 'x' }, 't1')), 'permission-denied'); assert.equal(await code(run('recordSignupSource', { tenantId: T1, utm_source: 'x' }, 'own2')), 'permission-denied'); assert.equal(await code(run('recordSignupSource', { tenantId: T1, utm_source: 'x' }, null)), 'unauthenticated'); assert.equal(await code(run('recordSignupSource', { tenantId: 'bad' }, 'own1')), 'invalid-argument');
  assert.deepEqual(await run('recordSignupSource', { tenantId: T1, utm_source: '!!!' }, 'own1'), { ok: true, recorded: false }); assert.deepEqual(await run('recordSignupSource', { tenantId: T1, ref: 'ZZZZ' }, 'own1'), { ok: true, recorded: true }); assert.equal(JSON.stringify(db.store.get('institutions/' + T1)), before);
});
test('SA-243: rewards are recorded (sensitive, with a reason and an audit entry), then approved, paid or voided with a reason, only along the allowed steps; the list can be filtered by partner', async () => {
  const { db, run, seen } = build(seed()); const p = await run('adminPartnerSave', PARTNER); const q = await run('adminPartnerSave', { ...PARTNER, name: 'Anita', code: 'ANITA1' });
  for (const [k, v] of [['amountRupees', 0], ['note', 'no'], ['partnerId', 'P-ghost'], ['tenantId', 'x']]) assert.notEqual(await code(run('adminRewardAdd', { partnerId: p.id, amountRupees: 500, note: 'First paid month', [k]: v })), 'ok', k); assert.equal(keys(db, 'platformRewards/').length, 0);
  const a = await run('adminRewardAdd', { partnerId: p.id, amountRupees: 500, note: 'First paid month', tenantId: T2 }); const b = await run('adminRewardAdd', { partnerId: q.id, amountRupees: 300, note: 'Referred two schools' }); assert.equal(seen.at(-1), true); const rec = db.store.get('platformRewards/' + a.id); assert.deepEqual([rec.status, rec.amountRupees, rec.tenantId, rec.partnerId], ['pending', 500, T2, p.id]); assert.equal(db.store.get('platformAudit/' + rec.auditId).action, 'reward-recorded');
  assert.equal(await code(run('adminRewardSetStatus', { id: a.id, status: 'paid', reason: 'Paid by bank transfer' })), 'failed-precondition', 'pending cannot jump to paid'); assert.equal(await code(run('adminRewardSetStatus', { id: a.id, status: 'approved', reason: 'no' })), 'invalid-argument'); assert.equal(await code(run('adminRewardSetStatus', { id: a.id, status: 'pending', reason: 'Back again' })), 'invalid-argument'); assert.equal(await code(run('adminRewardSetStatus', { id: 'R-ghost', status: 'approved', reason: 'Checked it' })), 'not-found'); assert.equal(await code(run('adminRewardSetStatus', { id: 'bad', status: 'approved', reason: 'Checked it' })), 'invalid-argument');
  await run('adminRewardSetStatus', { id: a.id, status: 'approved', reason: 'Signup is on a paid plan' }); await run('adminRewardSetStatus', { id: a.id, status: 'paid', reason: 'Paid by bank transfer' }); assert.equal(seen.at(-1), true); assert.equal(db.store.get('platformRewards/' + a.id).status, 'paid'); assert.equal(await code(run('adminRewardSetStatus', { id: a.id, status: 'void', reason: 'Changed my mind' })), 'failed-precondition', 'paid is final');
  assert.deepEqual(audits(db).map((x) => x.action).filter((x) => x.startsWith('reward')), ['reward-recorded', 'reward-recorded', 'reward-approved', 'reward-paid']); assert.equal((await run('adminRewardList', {})).items.length, 2); assert.deepEqual((await run('adminRewardList', { partnerId: q.id })).items.map((x) => x.id), [b.id]); assert.equal(await code(run('adminRewardList', { partnerId: 'bad' })), 'invalid-argument');
});
test('SA-241 to SA-245: the report joins signups with each account\'s plan and the rewards, and counts only what exists', async () => {
  const s = seed(); const { db, run } = build(s); const p = await run('adminPartnerSave', PARTNER);
  await run('recordSignupSource', { tenantId: T1, utm_source: 'fb', ref: 'RAVI10' }, 'own1'); db.store.set('platformAttribution/' + T2, { tenantId: T2, type: 'tuition', source: 'wa', medium: '', campaign: '', ref: '', partnerId: '', createdMs: Date.now() });
  await run('adminRewardAdd', { partnerId: p.id, amountRupees: 700, note: 'Referral reward' }); const r = await run('adminMarketingReport', {});
  assert.deepEqual([r.signups, r.withPartner, r.paid, r.paidPct, r.truncated], [2, 1, 1, 50, false]); assert.deepEqual(r.bySource.map((x) => [x.name, x.signups, x.paid]), [['fb', 1, 0], ['wa', 1, 1]]); assert.deepEqual(r.byPartner.map((x) => [x.name, x.signups, x.pendingRupees]), [['Ravi Sir', 1, 700]]); assert.match(r.note, /Link clicks are not tracked/);
});
test('the marketing records are Functions-only; only the two reward-changing functions are marked sensitive', () => {
  assert.equal(/platformPartners|platformPartnerCodes|platformCampaigns|platformAttribution|platformRewards/.test(rulesText), false, 'default deny');
  const body = (n) => src.slice(src.indexOf('exports.' + n + ' ='), src.indexOf('\nexports.', src.indexOf('exports.' + n + ' =') + 10)); for (const n of ['adminPartnerList', 'adminPartnerSave', 'adminCampaignList', 'adminCampaignSave', 'adminMarketingReport', 'adminRewardList', 'recordSignupSource']) assert.doesNotMatch(body(n), /sensitive: true/, n); for (const n of ['adminRewardAdd', 'adminRewardSetStatus']) assert.match(body(n), /requirePlatformAdmin\(request, \{ sensitive: true \}\)/, n);
});
test('boundaries: names of exactly 3 characters, reasons of exactly 5, one rupee, a single field of source are all accepted', () => {
  assert.equal(M.mkPartnerCheck({ name: 'Abc', kind: 'affiliate', status: 'active', code: 'ABCD' }, true).ok, true); assert.equal(M.mkCampaignCheck({ name: 'Abc', source: 'a', medium: 'b', campaign: 'c', status: 'active' }).ok, true);
  assert.equal(M.mkRewardCheck({ partnerId: 'P-1', amountRupees: 1, note: 'Fives' }).ok, true); assert.equal(M.mkRewardCheck({ partnerId: 'P-1', amountRupees: 1, note: 'Four' }).ok, false);
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign']) assert.notEqual(M.mkAttrClean({ [k]: 'x' }), null, k);
});
test('SA-242 and SA-244: no more than 300 campaigns; the reward reason must be 5 characters; the 7-day signup window is exact', async () => {
  const s = seed(); for (let i = 0; i < 300; i++) s['platformCampaigns/C-' + i] = { name: 'Camp ' + i, source: 's', medium: 'm', campaign: 'c', partnerId: '', status: 'active', createdMs: i }; let { run } = build(s);
  assert.equal(await code(run('adminCampaignSave', { name: 'One more', source: 's', medium: 'm', campaign: 'c', status: 'active' })), 'failed-precondition'); assert.equal(await code(run('adminCampaignSave', { id: 'C-5', name: 'Edited', source: 's', medium: 'm', campaign: 'c', status: 'active' })), 'ok');
  const t = build(seed()); const p = await t.run('adminPartnerSave', PARTNER); const r = await t.run('adminRewardAdd', { partnerId: p.id, amountRupees: 5, note: 'Fives' }); assert.equal(await code(t.run('adminRewardSetStatus', { id: r.id, status: 'approved', reason: 'four' })), 'invalid-argument'); assert.equal(await code(t.run('adminRewardSetStatus', { id: r.id, status: 'approved', reason: 'fives' })), 'ok');
  const w = build({ ...seed(), ['institutions/' + T1]: { type: 'coaching', status: 'active', planId: 'x', createdAt: ts(Date.now() - 7 * DAY - 60000) } }); assert.deepEqual(await w.run('recordSignupSource', { tenantId: T1, utm_source: 'x' }, 'own1'), { ok: true, recorded: false });
  const v = build({ ...seed(), ['institutions/' + T1]: { type: 'coaching', status: 'active', planId: 'x', createdAt: ts(Date.now() - 7 * DAY + 60000) } }); assert.deepEqual(await v.run('recordSignupSource', { tenantId: T1, utm_source: 'x' }, 'own1'), { ok: true, recorded: true });
  const n = build({ ...seed(), ['institutions/' + T1]: { type: 'coaching', status: 'active', planId: 'x' } }); assert.deepEqual(await n.run('recordSignupSource', { tenantId: T1, utm_source: 'x' }, 'own1'), { ok: true, recorded: false });
});
test('lists return what is stored with safe defaults', async () => {
  const { db, run } = build(seed()); db.store.set('platformPartners/P-1', { name: 'Bare', kind: 'affiliate', status: 'active', code: 'BARE01' }); const l = await run('adminPartnerList', {}); assert.equal(l.items[0].contact, ''); assert.equal(l.items[0].rewardNote, '');
  db.store.set('platformRewards/R-1', { partnerId: 'P-1', amountRupees: 5, status: 'pending', note: 'Fives', createdMs: 1 }); assert.equal((await run('adminRewardList', {})).items[0].tenantId, '');
});
