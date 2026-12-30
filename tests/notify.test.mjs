// Mark 4, batch B4 (SA-116 to SA-120): automatic renewal and payment reminders with a policy and a cooldown, delivery and read tracking. Delivery is inside the app only.
// Pure rules on their own, then the REAL callables on a stand-in database. Synthetic records only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8').replace(/\r/g, ''); const rulesText = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const N = new Function(pure('notify rules') + '\nreturn { nfPolicy, nfPolicyCheck, nfReasons, nfMessage, nfPlan, nfStats };')();
const DAY = 86400000; const NOW = Date.parse('2026-12-03T06:00:00Z'); const ts = (ms) => ({ toMillis: () => ms });
const dayText = (n) => new Date(NOW + n * DAY).toISOString().slice(0, 10);

test('SA-116: the policy defaults to everything off, 7 days notice and 7 days between reminders, and ignores values out of range', () => {
  assert.deepEqual(N.nfPolicy(null), { autoRenewal: false, autoPayment: false, renewalDays: 7, cooldownDays: 7 }); assert.deepEqual(N.nfPolicy({ autoRenewal: 'yes', autoPayment: true, renewalDays: 31, cooldownDays: 0 }), { autoRenewal: false, autoPayment: true, renewalDays: 7, cooldownDays: 7 });
  assert.deepEqual(N.nfPolicy({ autoRenewal: true, renewalDays: 30, cooldownDays: 60 }), { autoRenewal: true, autoPayment: false, renewalDays: 30, cooldownDays: 60 }); assert.equal(N.nfPolicy({ renewalDays: 1 }).renewalDays, 1); assert.equal(N.nfPolicy({ cooldownDays: 1.5 }).cooldownDays, 7); assert.equal(N.nfPolicy({ cooldownDays: 61 }).cooldownDays, 7); assert.equal(N.nfPolicy({ cooldownDays: 60 }).cooldownDays, 60);
  assert.equal(N.nfPolicyCheck({ autoRenewal: true, autoPayment: false, renewalDays: 14, cooldownDays: 5 }).ok, true); for (const bad of [{ autoRenewal: 1 }, { autoPayment: 'on' }, { renewalDays: 0 }, { renewalDays: 31 }, { renewalDays: 2.5 }, { cooldownDays: 61 }, { cooldownDays: undefined }]) assert.equal(N.nfPolicyCheck({ autoRenewal: true, autoPayment: false, renewalDays: 14, cooldownDays: 5, ...bad }).ok, false, JSON.stringify(bad));
});
test('SA-116 and SA-117: a trial or plan is due when it ends within the notice period (or ended up to 14 days ago); an overdue invoice is always due; nothing else is', () => {
  const R = (b, o, d = 7) => N.nfReasons(b, o, NOW, d).map((x) => [x.kind, x.reason, x.daysLeft]);
  assert.deepEqual(R({ status: 'trial', trialEnds: ts(NOW + 3 * DAY) }, 0), [['renewal', 'trial-ending', 3]]); assert.deepEqual(R({ status: 'trial', trialEnds: ts(NOW + 8 * DAY) }, 0), []); assert.deepEqual(R({ status: 'trial', trialEnds: ts(NOW + 7 * DAY) }, 0), [['renewal', 'trial-ending', 7]]);
  assert.deepEqual(R({ status: 'trial', trialEnds: ts(NOW - 2 * DAY) }, 0), [['renewal', 'trial-ended', -2]]); assert.deepEqual(R({ status: 'trial', trialEnds: ts(NOW - 15 * DAY) }, 0), []); assert.deepEqual(R({ status: 'active', trialEnds: ts(NOW + DAY) }, 0), [], 'a paid plan ignores the old trial date');
  assert.deepEqual(R({ status: 'active', renewsOn: dayText(5) }, 0), [['renewal', 'plan-renewal', 5]]); assert.deepEqual(R({ status: 'active', renewsOn: dayText(9) }, 0), []); assert.deepEqual(R({ status: 'active', renewsOn: dayText(9) }, 0, 10), [['renewal', 'plan-renewal', 9]]); assert.deepEqual(R({ status: 'active', renewsOn: dayText(-20) }, 0), []); assert.deepEqual(R({ status: 'active', renewsOn: 'soon' }, 0), []); assert.deepEqual(R({ status: 'active', renewsOn: 'Dec 6, 2026' }, 0), []); assert.deepEqual(R({ status: 'suspended', renewsOn: dayText(1) }, 0), []);
  assert.deepEqual(R({ status: 'active', renewsOn: dayText(40) }, 2), [['payment', 'invoice-overdue', null]]); assert.equal(N.nfReasons({}, 3, NOW, 7)[0].count, 3); assert.deepEqual(R(null, 0), []); assert.deepEqual(R({ status: 'active', renewsOn: dayText(2) }, 1).map((x) => x[0]), ['renewal', 'payment']);
});
test('SA-116 to SA-118: message text names the days left, the plan wording and the number of overdue invoices, and never promises payment by email or phone', () => {
  assert.equal(N.nfMessage('trial-ending', 3).title, 'Your trial ends in 3 days'); assert.equal(N.nfMessage('trial-ending', 1).title, 'Your trial ends in 1 day'); assert.equal(N.nfMessage('trial-ending', 0).title, 'Your trial ends today'); assert.equal(N.nfMessage('trial-ended', -2).title, 'Your trial has ended');
  assert.equal(N.nfMessage('plan-renewal', 0).title, 'Your plan renews today'); assert.equal(N.nfMessage('plan-renewal', -3).title, 'Your plan renewal date has passed'); assert.equal(N.nfMessage('plan-renewal', 4).title, 'Your plan renews in 4 days'); assert.match(N.nfMessage('invoice-overdue', null, 1).body, /an overdue AZIZ invoice/); assert.match(N.nfMessage('invoice-overdue', null, 3).body, /3 overdue AZIZ invoices/);
  for (const r of ['trial-ending', 'trial-ended', 'plan-renewal', 'invoice-overdue']) { const m = N.nfMessage(r, 2, 2); assert.ok(m.title.length >= 3 && m.title.length <= 100 && m.body.length >= 1 && m.body.length <= 1000); assert.doesNotMatch(m.body, /sms|whatsapp|email you|call you/i); }
});
test('SA-116 and SA-117: the plan lists what is due, marks it sendable only after the wait since the last reminder of that kind, and puts sendable ones first', () => {
  const rows = [{ schoolId: 'b-school', name: 'Bee', billing: { status: 'trial', trialEnds: ts(NOW + 2 * DAY) }, overdue: 0 }, { schoolId: 'a-school', name: 'Ay', billing: { status: 'active', renewsOn: dayText(3) }, overdue: 2 }, { schoolId: 'c-school', name: 'Cee', billing: { status: 'active', renewsOn: dayText(60) }, overdue: 0 }];
  const ledger = { 'a-school_renewal': NOW - 3 * DAY, 'b-school_renewal': NOW - 7 * DAY, 'a-school_payment': NOW - 1 * DAY - 1 };
  const p = N.nfPlan(rows, ledger, N.nfPolicy({ cooldownDays: 7 }), NOW); assert.deepEqual(p.map((x) => [x.schoolId, x.kind, x.sendable]), [['b-school', 'renewal', true], ['a-school', 'payment', false], ['a-school', 'renewal', false]].sort((a, b) => Number(b[2]) - Number(a[2])).map((x) => x)); assert.equal(p.find((x) => x.schoolId === 'a-school' && x.kind === 'payment').count, 2);
  assert.equal(N.nfPlan(rows, { 'b-school_renewal': NOW - 7 * DAY + 1 }, N.nfPolicy({ cooldownDays: 7 }), NOW).find((x) => x.schoolId === 'b-school').sendable, false, 'one millisecond short of the wait'); assert.equal(N.nfPlan(rows, {}, N.nfPolicy({}), NOW).every((x) => x.sendable), true); assert.deepEqual(N.nfPlan(null, {}, N.nfPolicy({}), NOW), []);
  assert.equal(N.nfPlan(rows, { 'b-school_payment': NOW }, N.nfPolicy({}), NOW).find((x) => x.schoolId === 'b-school').sendable, true, 'a payment reminder does not hold back a renewal reminder');
});
test('SA-120: delivery and reading are counted per message from the inbox copies, and schools that opened nothing sent over a week ago are listed', () => {
  const sent = [{ id: 'M-1', kind: 'payment', title: 'T1', atMs: NOW - 10 * DAY, recipients: ['a', 'b', 'c'] }, { id: 'M-2', kind: 'renewal', title: 'T2', atMs: NOW - DAY, recipients: ['a', 'b', 'd'] }];
  const inbox = { 'M-1|a': NOW - 9 * DAY, 'M-1|b': 0, 'M-2|a': 0, 'M-2|b': 0, 'M-2|d': 0 }; const r = N.nfStats(sent, inbox, NOW);
  assert.deepEqual(r.rows.map((x) => [x.id, x.recipients, x.delivered, x.read, x.readPct]), [['M-1', 3, 2, 1, 50], ['M-2', 3, 3, 0, 0]]); assert.deepEqual(r.silent, ['b'], 'b was sent something old and read nothing; a read one; d only has a recent message');
  assert.deepEqual(N.nfStats([{ id: 'M-3', kind: 'x', title: 't', atMs: NOW, recipients: ['a'] }], {}, NOW).rows[0].readPct, null); assert.deepEqual(N.nfStats(null, {}, NOW), { rows: [], silent: [] });
  const many = N.nfStats([{ id: 'M-9', kind: 'x', title: 't', atMs: NOW, recipients: Array.from({ length: 150 }, (_, i) => 's' + i) }], {}, NOW).rows[0]; assert.deepEqual([many.recipients, many.checked], [150, 100]);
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
        set: (r, v) => writes.push(['set', r.path, v]), update: (r, v) => writes.push(['update', r.path, v]) };
      const out = await fn(tx);
      for (const [kind, p, v] of writes) { if (kind === 'update') writeSet(p, v, true); else writeSet(p, v, false); }
      return out;
    }, batch() { const ops = []; return { delete: (r) => ops.push(['d', r.path]), set: (r, v) => ops.push(['s', r.path, v]), commit: async () => { for (const [t, p, v] of ops) { if (t === 'd') store.delete(p); else store.set(p, { ...v }); } } }; } };
  return db;
}





const lineOf = (m) => src.slice(src.indexOf(m), src.indexOf('\n', src.indexOf(m)) + 1);
const slice = lineOf('const checkReason =') + src.slice(src.indexOf('const securityNewId'), src.indexOf('async function scanAuditTrail')) + src.slice(src.indexOf('// --- notify rules begin'), src.indexOf('// --- tenant 360 rules begin'));
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
class Timestamp { constructor(ms) { this.ms = ms; } toDate() { return new Date(this.ms); } toMillis() { return this.ms; } valueOf() { return this.ms; } static now() { return new Timestamp(Date.now()); } static fromDate(d) { return new Timestamp(d.getTime()); } static fromMillis(m) { return new Timestamp(m); } }
function build(seed, files = new Map()) {
  const db = makeDb(seed); const exportsObj = {}; const seen = []; let counter = 0; let rb = 0; const nodeCrypto = { randomBytes: () => Buffer.from([0, ++rb]) };
  const requirePlatformAdmin = async (request, options) => { if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); if (request.auth.uid !== 'admin1') throw new HttpsError('permission-denied', 'No.'); seen.push(Boolean(options && options.sensitive === true)); return { uid: 'admin1', email: 'admin1@example.com' }; };
  const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : ''); const newEventId = (p) => p + '-' + String(++counter).padStart(6, '0');
  const accessAudit = (tx, uid, email, action, schoolId, reason, detail) => { const id = newEventId('A'); tx.set(db.doc('platformAudit/' + id), { actor: uid, action, schoolId, reason, detail: JSON.stringify(detail) }); return id; };
  const bucket = { file: (name) => ({ async download() { return [Buffer.from(files.get(name))]; }, async exists() { return [files.has(name)]; }, async save(b) { files.set(name, String(b)); }, async delete() { files.delete(name); } }), async getFiles({ prefix, maxResults }) { return [[...files.keys()].filter((n) => n.startsWith(prefix)).slice(0, maxResults || 1e9).map((n) => ({ name: n, metadata: { size: String(files.get(n).length) } }))]; } };
  new Function('exports', 'onSchedule', 'onCall', 'onDocumentCreated', 'db', 'getStorage', 'getMessaging', 'Timestamp', 'logger', 'HttpsError', 'requirePlatformAdmin', 'text', 'newEventId', 'accessAudit', 'nodeCrypto', slice)(exportsObj, (o, f) => ({ run: f }), (o, f) => ({ run: f }), (o, f) => ({ run: f }), db, () => ({ bucket: () => bucket }), () => ({}), Timestamp, { info() {}, error() {}, warn() {} }, HttpsError, requirePlatformAdmin, text, newEventId, accessAudit, nodeCrypto);
  return { db, files, seen, fns: exportsObj, run: (name, data, uid = 'admin1') => exportsObj[name].run({ auth: uid === null ? undefined : { uid }, data }) };
}
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const msg = async (p) => { try { await p; return ''; } catch (e) { return String(e.message); } };
const snapshot = (db) => JSON.stringify([...db.store.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
const audits = (db) => [...db.store.entries()].filter(([k]) => k.startsWith('platformAudit/')).map(([, v]) => v);
const bodyOf = (n) => src.slice(src.indexOf('exports.' + n + ' =')).split('\n});\n')[0];
const withNow = async (ms, fn) => { const real = Date.now; Date.now = () => ms; try { return await fn(); } finally { Date.now = real; } };
const seed = (extra) => ({ 'platformAdmins/admin1': { email: 'admin1@example.com' },
  'schools/trial-school': { name: 'Trial School' }, 'schools/trial-school/billing/main': { plan: 'trial', status: 'trial', trialEnds: new Timestamp(NOW + 3 * DAY) },
  'schools/plan-school': { name: 'Plan School' }, 'schools/plan-school/billing/main': { plan: 'basic', status: 'active', renewsOn: dayText(3) }, 'schools/plan-school/invoices/i1': { status: 'overdue' }, 'schools/plan-school/invoices/i2': { status: 'overdue' }, 'schools/plan-school/invoices/i3': { status: 'paid' },
  'schools/calm-school': { name: 'Calm School' }, 'schools/calm-school/billing/main': { plan: 'basic', status: 'active', renewsOn: dayText(60) },
  'schools/gone-school': { name: 'Gone', archived: true }, 'schools/gone-school/billing/main': { plan: 'trial', status: 'trial', trialEnds: new Timestamp(NOW + DAY) }, ...(extra || {}) });
const messages = (db) => [...db.store.entries()].filter(([k]) => k.startsWith('platformMessages/')).map(([k, v]) => ({ id: k.split('/')[1], ...v }));
const inboxOf = (db, s) => [...db.store.entries()].filter(([k]) => k.startsWith('schools/' + s + '/platformInbox/')).map(([k, v]) => ({ id: k.split('/').pop(), ...v }));

test('SA-116 and SA-117: the preview lists what is due for live schools only, shows the policy, and writes nothing', async () => {
  await withNow(NOW, async () => {
    const b = build(seed()); const before = snapshot(b.db); const r = await b.run('adminNotifyPreview', {}); assert.equal(snapshot(b.db), before);
    assert.deepEqual(r.due.map((x) => [x.schoolId, x.kind, x.reason, x.daysLeft, x.count]).sort(), [['plan-school', 'payment', 'invoice-overdue', null, 2], ['plan-school', 'renewal', 'plan-renewal', 3, 0], ['trial-school', 'renewal', 'trial-ending', 3, 0]].sort()); assert.equal(r.sendable, 3); assert.deepEqual(r.policy, { autoRenewal: false, autoPayment: false, renewalDays: 7, cooldownDays: 7 });
    assert.equal(r.due.some((x) => x.schoolId === 'gone-school' || x.schoolId === 'calm-school'), false);
  });
});
test('SA-116, SA-117 and SA-119: sending reminders now writes one inbox copy per school and one log entry per message text, audits it, and does not send the same reminder again inside the wait', async () => {
  await withNow(NOW, async () => {
    const b = build(seed()); const r = await b.run('adminNotifyRun', { kind: 'renewal' }); assert.deepEqual(r, { sent: 2, schools: 2 }); const m = messages(b.db); assert.equal(m.length, 2);
    const trial = m.find((x) => x.recipients.includes('trial-school')); assert.deepEqual([trial.kind, trial.title, trial.audience, trial.by, trial.recipients, trial.at.toMillis()], ['renewal', 'Your trial ends in 3 days', 'Reminder sent by admin1@example.com', 'admin1', ['trial-school'], NOW]); assert.match(trial.auditId, /^A-/); assert.deepEqual(Object.keys(trial).sort(), ['at', 'audience', 'auditId', 'body', 'by', 'id', 'kind', 'recipients', 'title']);
    const inbox = inboxOf(b.db, 'trial-school'); assert.deepEqual([inbox.length, inbox[0].id, inbox[0].title, inbox[0].kind, 'readAt' in inbox[0]], [1, trial.id, 'Your trial ends in 3 days', 'renewal', false]); assert.equal(inboxOf(b.db, 'plan-school').length, 1); assert.equal(inboxOf(b.db, 'calm-school').length, 0); assert.equal(inboxOf(b.db, 'gone-school').length, 0);
    assert.deepEqual(b.db.store.get('platformJobs/notify').items, { 'trial-school_renewal': NOW, 'plan-school_renewal': NOW }); assert.deepEqual(await b.run('adminNotifyRun', { kind: 'renewal' }), { sent: 0, schools: 0 }); assert.equal(messages(b.db).length, 2, 'nothing sent twice');
    const p = await b.run('adminNotifyRun', { kind: 'payment' }); assert.deepEqual(p, { sent: 1, schools: 1 }); assert.match(messages(b.db).find((x) => x.kind === 'payment').body, /2 overdue AZIZ invoices/); assert.deepEqual(b.db.store.get('platformJobs/notify').items['plan-school_payment'], NOW);
    assert.deepEqual(audits(b.db).map((a) => [a.action, JSON.parse(a.detail).kinds]), [['notify-send', ['renewal']], ['notify-send', ['payment']]]);
    await withNow(NOW + 8 * DAY, async () => { assert.equal((await b.run('adminNotifyRun', { kind: 'payment' })).schools, 1, 'after the wait it can go again'); });
    assert.equal(await code(b.run('adminNotifyRun', { kind: 'sms' })), 'invalid-argument'); assert.equal(await code(b.run('adminNotifyRun', {})), 'invalid-argument');
  });
});
test('SA-116: at most 100 schools are reminded in one run, and the rest wait for the next', async () => {
  await withNow(NOW, async () => {
    const many = {}; for (let i = 0; i < 105; i++) { const id = 'bulk-' + String(i).padStart(3, '0'); many['schools/' + id] = { name: 'Bulk ' + i }; many['schools/' + id + '/billing/main'] = { plan: 'trial', status: 'trial', trialEnds: new Timestamp(NOW + DAY) }; }
    const b = build({ ...seed(), ...many }); const r = await b.run('adminNotifyRun', { kind: 'renewal' }); assert.equal(r.schools, 100); assert.equal(Object.keys(b.db.store.get('platformJobs/notify').items).length, 100); assert.ok((await b.run('adminNotifyRun', { kind: 'renewal' })).schools >= 1, 'the rest go next time');
  });
});
test('SA-116: the policy is saved with a reason in the allowed ranges only, and the old values go to the audit entry', async () => {
  const b = build(seed({ 'platformConfig/notifyPolicy': { autoRenewal: false, autoPayment: false, renewalDays: 7, cooldownDays: 7 } })); const p = { autoRenewal: true, autoPayment: false, renewalDays: 14, cooldownDays: 3 };
  assert.deepEqual((await b.run('adminNotifyPolicySet', { ...p, extra: 1, reason: 'Owner wants reminders' })).policy, p); assert.deepEqual(b.db.store.get('platformConfig/notifyPolicy'), p); const a = audits(b.db)[0]; assert.deepEqual([a.action, a.reason, JSON.parse(a.detail).before.renewalDays, JSON.parse(a.detail).after.renewalDays], ['notify-policy-set', 'Owner wants reminders', 7, 14]);
  const snap = snapshot(b.db); for (const bad of [{ renewalDays: 99 }, { cooldownDays: 0 }, { autoRenewal: 'yes' }, { reason: '' }]) assert.equal(await code(b.run('adminNotifyPolicySet', { ...p, reason: 'Valid reason', ...bad })), 'invalid-argument', JSON.stringify(bad)); assert.equal(snapshot(b.db), snap);
});
test('SA-116 and SA-117: the morning watch does nothing while both automatic reminders are off, then sends only the kinds switched on, as the system, and never twice', async () => {
  await withNow(NOW, async () => {
    const b = build(seed()); await b.fns.notifyWatch.run(); assert.equal(messages(b.db).length, 0); assert.equal(b.db.store.has('platformJobs/notify'), false);
    await b.run('adminNotifyPolicySet', { autoRenewal: true, autoPayment: false, renewalDays: 7, cooldownDays: 7, reason: 'Switch on renewals' }); await b.fns.notifyWatch.run(); const m = messages(b.db); assert.deepEqual(m.map((x) => [x.kind, x.by, x.audience, 'auditId' in x]).sort(), [['renewal', 'system', 'Automatic reminder', false], ['renewal', 'system', 'Automatic reminder', false]]); assert.equal(m.some((x) => x.kind === 'payment'), false);
    await b.fns.notifyWatch.run(); assert.equal(messages(b.db).length, 2, 'no repeat'); await b.run('adminNotifyPolicySet', { autoRenewal: false, autoPayment: true, renewalDays: 7, cooldownDays: 7, reason: 'Payments only now' }); await b.fns.notifyWatch.run(); assert.deepEqual(messages(b.db).map((x) => x.kind).sort(), ['payment', 'renewal', 'renewal']);
    assert.equal(audits(b.db).filter((a) => a.action === 'notify-send').length, 0, 'automatic sends are not signed by a person');
  });
});
test('SA-120: message stats show delivered and read counts from the real inbox copies and the schools that read nothing sent over a week ago; they write nothing', async () => {
  await withNow(NOW, async () => {
    const old = NOW - 10 * DAY; const s = seed({ 'platformMessages/M-OLD1': { kind: 'announcement', title: 'Old news', body: 'x', audience: 'All', recipients: ['trial-school', 'plan-school', 'calm-school'], by: 'admin1', at: new Timestamp(old) }, 'platformMessages/M-NEW1': { kind: 'renewal', title: 'New one', body: 'x', audience: 'x', recipients: ['trial-school', 'calm-school'], by: 'system', at: new Timestamp(NOW - DAY) },
      'schools/trial-school/platformInbox/M-OLD1': { kind: 'announcement', title: 'Old news', body: 'x', at: new Timestamp(old), readAt: new Timestamp(old + DAY) }, 'schools/plan-school/platformInbox/M-OLD1': { kind: 'announcement', title: 'Old news', body: 'x', at: new Timestamp(old) }, 'schools/trial-school/platformInbox/M-NEW1': { kind: 'renewal', title: 'New one', body: 'x', at: new Timestamp(NOW - DAY) } });
    const b = build(s); const before = snapshot(b.db); const r = await b.run('adminMessageStats', {}); assert.equal(snapshot(b.db), before);
    assert.deepEqual(r.messages.map((m) => [m.id, m.recipients, m.delivered, m.read, m.readPct]), [['M-NEW1', 2, 1, 0, 0], ['M-OLD1', 3, 2, 1, 50]]); assert.deepEqual(r.silent, [{ schoolId: 'plan-school', name: 'Plan School' }]);
  });
});
test('SA-116 to SA-120: only a platform administrator may call these; sending and the policy ask for the recent-MFA check; the preview and stats cannot write; nothing is sent by email or phone', async () => {
  const b = build(seed()); const all = ['adminNotifyPreview', 'adminNotifyRun', 'adminNotifyPolicySet', 'adminMessageStats']; for (const n of all) { assert.equal(await code(b.run(n, {}, null)), 'unauthenticated', n); assert.equal(await code(b.run(n, {}, 'teacher')), 'permission-denied', n); }
  for (const n of ['adminNotifyRun', 'adminNotifyPolicySet']) assert.match(bodyOf(n), /requirePlatformAdmin\(request, \{ sensitive: true \}\)/, n); for (const n of ['adminNotifyPreview', 'adminMessageStats']) assert.doesNotMatch(bodyOf(n), /sensitive: true|\.set\(|\.update\(|\.delete\(|\.create\(|batch\(|nfSend/, n);
  const q = src.slice(src.indexOf('// --- notify rules begin'), src.indexOf('// --- tenant 360 rules begin')); assert.doesNotMatch(q, /sendEmail|getMessaging|fetch\(|\.delete\(\)/, 'delivery is inside the app only, and nothing is deleted');
});
