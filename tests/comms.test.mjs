// Mark 4, batch B6 (SA-281, SA-284): message templates and scheduled sending. Pure rules on their own, then the REAL callables and the REAL watcher on a stand-in database. Synthetic records only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8'); const rulesText = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const C = new Function('text', pure('comms rules') + '\nreturn { CS_KINDS, CS_FILL, csFillOk, csRender, csTemplateCheck, csAudienceCheck, csResolve, csLabel, csWhenCheck, csDue };')(text);
const MIN = 60000; const DAY = 86400000; const NOW = Date.parse('2026-12-03T06:00:00Z');

test('SA-281: only {schoolName} and {planName} may be used as fill-in words, and they are replaced with plain text cut to 80 characters', () => {
  assert.equal(C.csFillOk('Hello {schoolName}, your {planName} plan'), true); assert.equal(C.csFillOk('Hello {name}'), false); assert.equal(C.csFillOk('Hello {}'), false); assert.equal(C.csFillOk('no words'), true); assert.equal(C.csFillOk('{SchoolName}'), false);
  assert.equal(C.csRender('Hi {schoolName} on {planName}. {schoolName}!', { schoolName: 'Star', planName: 'Pro' }), 'Hi Star on Pro. Star!'); assert.equal(C.csRender('Hi {schoolName}', {}), 'Hi '); assert.equal(C.csRender('Hi {schoolName}', { schoolName: 'x'.repeat(100) }).length, 'Hi '.length + 80);
});
test('SA-281: a template needs a name, a known type, a title and a message, and unknown fill-in words are refused', () => {
  const ok = { name: '  Renewal notice ', kind: 'renewal', title: 'Renewal for {schoolName}', body: 'Your {planName} plan renews soon.' };
  assert.deepEqual(C.csTemplateCheck(ok), { ok: true, clean: { name: 'Renewal notice', kind: 'renewal', title: 'Renewal for {schoolName}', body: 'Your {planName} plan renews soon.' } });
  for (const [k, v] of [['name', 'ab'], ['kind', 'spam'], ['title', 'ab'], ['body', 'four'], ['title', 'Hi {oops}'], ['body', 'Hello {oops} friend']]) { const r = C.csTemplateCheck({ ...ok, [k]: v }); assert.equal(r.ok, false, k + v); assert.equal(typeof r.error, 'string'); }
  assert.equal(C.csTemplateCheck(null).ok, false); assert.equal(C.csTemplateCheck({ ...ok, title: 'x'.repeat(300) }).clean.title.length, 100); assert.equal(C.csTemplateCheck({ ...ok, body: 'x'.repeat(2000) }).clean.body.length, 1000); assert.equal(C.csTemplateCheck({ ...ok, name: 'x'.repeat(100) }).clean.name.length, 60);
});
test('SA-284: the audience must be all schools, a status, a plan or a chosen list of up to 450 valid IDs', () => {
  for (const a of ['all', 'status:trial', 'status:active', 'status:suspended', 'plan:pro_1']) assert.deepEqual(C.csAudienceCheck(a, ['ignored']), { ok: true, clean: { audience: a, ids: [] } });
  for (const a of ['status:other', 'plan:', 'plan:a b', 'ids2', '', undefined, 7, 'plan:' + 'x'.repeat(41)]) assert.equal(C.csAudienceCheck(a, []).ok, false, String(a));
  assert.deepEqual(C.csAudienceCheck('ids', [' s1 ', 's2', 's1', 'bad id', '', 5]).clean, { audience: 'ids', ids: ['s1', 's2'] }); assert.equal(C.csAudienceCheck('ids', []).ok, false); assert.equal(C.csAudienceCheck('ids', 'x').ok, false);
  assert.equal(C.csAudienceCheck('ids', Array.from({ length: 451 }, (_, i) => 's' + i)).ok, false); assert.equal(C.csAudienceCheck('ids', Array.from({ length: 450 }, (_, i) => 's' + i)).ok, true);
});
const rows = [{ schoolId: 's1', name: 'One', status: 'trial', plan: 'basic' }, { schoolId: 's2', name: 'Two', status: 'active', plan: 'pro' }, { schoolId: 's3', name: 'Three', status: 'active', plan: 'basic' }, { schoolId: 's4', name: 'Four', archived: true, status: 'active', plan: 'pro' }, { schoolId: 's5', name: 'Five', status: 'suspended', plan: '' }, { schoolId: 's6', name: 'Six', plan: 'pro' }];
test('SA-284: the audience is worked out from the live schools only; archived schools and unknown IDs are skipped; a school with no billing counts as "no plan"', () => {
  const ids = (a, i) => C.csResolve(rows, a, i).map((r) => r.schoolId);
  assert.deepEqual(ids('all'), ['s1', 's2', 's3', 's5', 's6']); assert.deepEqual(ids('status:active'), ['s2', 's3']); assert.deepEqual(ids('status:trial'), ['s1']); assert.deepEqual(ids('status:suspended'), ['s5']); assert.deepEqual(ids('plan:pro'), ['s2', 's6']); assert.deepEqual(ids('plan:basic'), ['s1', 's3']);
  assert.deepEqual(ids('ids', ['s4', 's3', 'nope', 's1']), ['s1', 's3']); assert.deepEqual(ids('weird'), []); assert.deepEqual(C.csResolve(null, 'all'), []);
  assert.equal(C.csResolve(Array.from({ length: 600 }, (_, i) => ({ schoolId: 's' + i, status: 'active' })), 'all').length, 450);
});
test('SA-284: the time must be 5 minutes to 90 days ahead; the labels read plainly', () => {
  assert.equal(C.csWhenCheck(NOW + 5 * MIN, NOW).ok, true); assert.equal(C.csWhenCheck(NOW + 5 * MIN - 1, NOW).ok, false); assert.equal(C.csWhenCheck(NOW + 90 * DAY, NOW).ok, true); assert.equal(C.csWhenCheck(NOW + 90 * DAY + 1, NOW).ok, false); assert.equal(C.csWhenCheck('abc', NOW).ok, false); assert.equal(C.csWhenCheck(undefined, NOW).ok, false); assert.equal(C.csWhenCheck(NOW + 6 * MIN + 0.4, NOW).ms, NOW + 6 * MIN);
  assert.deepEqual(['all', 'ids', 'status:trial', 'status:active', 'status:suspended', 'plan:pro'].map((a) => C.csLabel(a)), ['All schools (not archived)', 'Chosen schools', 'Schools on trial', 'Active schools', 'Suspended schools', 'Schools on the pro plan']); assert.equal(C.csLabel('plan:pro', 'Pro Plus'), 'Schools on the Pro Plus plan');
});
test('SA-284: the watcher sends the oldest due messages first, at most 3 a run, and gives up on ones that began sending over 30 minutes ago', () => {
  const r = (id, status, o = {}) => ({ id, status, sendAtMs: NOW - 1000, ...o });
  const d = C.csDue([r('S-5', 'pending', { sendAtMs: NOW - 5 }), r('S-1', 'pending', { sendAtMs: NOW - 50 }), r('S-3', 'pending', { sendAtMs: NOW - 20 }), r('S-2', 'pending', { sendAtMs: NOW - 20 }), r('S-4', 'pending', { sendAtMs: NOW - 10 }), r('S-6', 'pending', { sendAtMs: NOW + 1 }), r('S-7', 'sent'), r('S-8', 'cancelled'), r('S-9', 'failed'), null, { status: 'pending' }], NOW);
  assert.deepEqual(d.send.map((x) => x.id), ['S-1', 'S-2', 'S-3'], 'oldest first, ties by id, three at most; a future one waits'); assert.deepEqual(d.stuck, []);
  const e = C.csDue([r('S-1', 'sending', { claimedMs: NOW - 30 * MIN }), r('S-2', 'sending', { claimedMs: NOW - 30 * MIN - 1 }), r('S-3', 'sending', {}), r('S-4', 'pending', { sendAtMs: NOW })], NOW); assert.deepEqual(e.stuck.map((x) => x.id), ['S-2', 'S-3']); assert.deepEqual(e.send.map((x) => x.id), ['S-4']); assert.deepEqual(C.csDue(null, NOW), { send: [], stuck: [] });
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
// The scheduled sender also skips schools that switched an optional notice off (Mark 5, batch C3), so its helpers come first.
const slice = src.slice(src.indexOf('// --- messaging rules begin'), src.indexOf('exports.adminMessaging = onCall')) + src.slice(src.indexOf('// --- comms rules begin'), src.indexOf('// --- tenant 360 rules begin'));
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
class Timestamp { constructor(ms) { this.ms = ms; } toMillis() { return this.ms; } static fromMillis(m) { return new Timestamp(m); } }
function build(seed) {
  const db = makeDb(seed); const exportsObj = {}; const seen = []; let counter = 0;
  const requirePlatformAdmin = async (request, options) => { if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); if (request.auth.uid !== 'admin1') throw new HttpsError('permission-denied', 'No.'); seen.push(Boolean(options && options.sensitive === true)); return { uid: 'admin1', email: 'admin1@example.com' }; };
  const newEventId = (p) => p + '-' + String(++counter).padStart(6, '0');
  const accessAudit = (tx, uid, email, action, schoolId, reason, detail) => { const id = newEventId('A'); tx.set(db.doc('platformAudit/' + id), { actor: uid, action, schoolId, reason, detail: JSON.stringify(detail) }); return id; };
  const errors = []; new Function('exports', 'onSchedule', 'onCall', 'db', 'Timestamp', 'logger', 'HttpsError', 'requirePlatformAdmin', 'text', 'newEventId', 'accessAudit', slice)(exportsObj, (o, f) => ({ run: f }), (o, f) => ({ run: f }), db, Timestamp, { info() {}, warn() {}, error: (...a) => errors.push(a.join(' ')) }, HttpsError, requirePlatformAdmin, text, newEventId, accessAudit);
  return { db, seen, errors, fns: exportsObj, run: (name, data, uid = 'admin1') => exportsObj[name].run({ auth: uid === null ? undefined : { uid }, data }) };
}
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const msg = async (p) => { try { await p; return ''; } catch (e) { return String(e.message); } };
const withNow = async (ms, fn) => { const real = Date.now; Date.now = () => ms; try { return await fn(); } finally { Date.now = real; } };
const keys = (db, prefix) => [...db.store.keys()].filter((k) => k.startsWith(prefix)).sort(); const audits = (db) => keys(db, 'platformAudit/').map((k) => db.store.get(k));
const seed = () => ({ 'schools/s1': { name: 'Star School' }, 'schools/s2': { name: 'Moon School' }, 'schools/s3': { name: 'Old School', archived: true }, 'schools/s4': { name: 'Sun School' },
  'schools/s1/billing/main': { status: 'active', plan: 'pro' }, 'schools/s2/billing/main': { status: 'trial', plan: 'basic' }, 'schools/s3/billing/main': { status: 'active', plan: 'pro' }, 'plans/pro': { name: 'Pro Plan' }, 'plans/basic': { name: 'Basic' } });
const TPL = { name: 'Renewal notice', kind: 'renewal', title: 'Renewal for {schoolName}', body: 'Your {planName} plan renews soon.' };
const SOON = () => Date.now() + 10 * MIN;

test('SA-281: templates are saved, listed by name, edited in place, and every change is in the audit trail; only Super Admin can use them', async () => {
  const { db, run } = build(seed()); for (const fn of ['adminTemplateList', 'adminTemplateSave', 'adminTemplateDelete']) { assert.equal(await code(run(fn, {}, 'someone')), 'permission-denied', fn); assert.equal(await code(run(fn, {}, null)), 'unauthenticated', fn); }
  const a = await run('adminTemplateSave', TPL); const b = await run('adminTemplateSave', { ...TPL, name: 'Another', kind: 'announcement' }); assert.match(a.id, /^TPL-/);
  assert.deepEqual((await run('adminTemplateList', {})).items.map((x) => x.name), ['Another', 'Renewal notice']);
  await run('adminTemplateSave', { ...TPL, id: a.id, title: 'Changed {schoolName}' }); const l = (await run('adminTemplateList', {})).items; assert.equal(l.length, 2); assert.equal(l.find((x) => x.id === a.id).title, 'Changed {schoolName}');
  await run('adminTemplateDelete', { id: b.id }); assert.equal((await run('adminTemplateList', {})).items.length, 1); assert.deepEqual(audits(db).map((x) => x.action), ['template-created', 'template-created', 'template-updated', 'template-deleted']);
  assert.equal(await code(run('adminTemplateSave', { ...TPL, id: 'TPL-nope' })), 'not-found'); assert.equal(await code(run('adminTemplateSave', { ...TPL, id: 'bad id' })), 'invalid-argument'); assert.equal(await code(run('adminTemplateDelete', { id: 'TPL-nope' })), 'not-found'); assert.equal(await code(run('adminTemplateDelete', { id: '../x' })), 'invalid-argument');
  assert.equal(await code(run('adminTemplateSave', { ...TPL, body: 'Hi {oops}' })), 'invalid-argument'); assert.equal(keys(db, 'platformTemplates/').length, 1);
});
test('SA-281: no more than 100 templates can be kept', async () => {
  const s = seed(); for (let i = 0; i < 100; i++) s['platformTemplates/TPL-' + i] = { ...TPL, name: 'Template ' + i }; const { db, run } = build(s);
  assert.equal(await code(run('adminTemplateSave', TPL)), 'failed-precondition'); await run('adminTemplateSave', { ...TPL, id: 'TPL-5', name: 'Edited five' }); assert.equal(keys(db, 'platformTemplates/').length, 100);
});
test('SA-284: the preview shows how many schools match, their names, and the first message with its words filled in; archived schools are not counted', async () => {
  const { run } = build(seed()); const p = await run('adminSchedulePreview', { audience: 'all', title: 'Hello {schoolName}', body: 'Plan: {planName}' });
  assert.equal(p.count, 3); assert.deepEqual(p.names.sort(), ['Moon School', 'Star School', 'Sun School']); assert.equal(typeof p.sample.title, 'string'); assert.match(p.sample.body, /^Plan: /);
  assert.equal((await run('adminSchedulePreview', { audience: 'plan:pro', title: 'x', body: 'y' })).count, 1); assert.deepEqual((await run('adminSchedulePreview', { audience: 'status:trial', title: 'T {schoolName}', body: 'B {planName}' })).sample, { title: 'T Moon School', body: 'B basic' });
  assert.equal((await run('adminSchedulePreview', { audience: 'plan:none', title: 'x', body: 'y' })).sample, null); assert.equal(await code(run('adminSchedulePreview', { audience: 'nope' })), 'invalid-argument'); assert.equal(await code(run('adminSchedulePreview', { audience: 'all' }, 'someone')), 'permission-denied');
});
test('SA-284: scheduling is a sensitive action that needs a reason and a valid time and audience, is audited, and writes nothing when refused', async () => {
  const { db, run, seen } = build(seed()); const base = { ...TPL, audience: 'all', sendAtMs: SOON(), reason: 'Plan renewals this week' };
  assert.equal(await code(run('adminScheduleCreate', base, 'someone')), 'permission-denied');
  for (const [k, v, c] of [['reason', 'no', 'invalid-argument'], ['sendAtMs', Date.now() + MIN, 'invalid-argument'], ['sendAtMs', Date.now() + 91 * DAY, 'invalid-argument'], ['audience', 'nope', 'invalid-argument'], ['audience', 'plan:ghost', 'failed-precondition'], ['title', 'Hi {oops}', 'invalid-argument'], ['kind', 'spam', 'invalid-argument'], ['templateId', 'TPL-nope', 'not-found']]) assert.equal(await code(run('adminScheduleCreate', { ...base, [k]: v })), c, k + String(v));
  assert.equal(keys(db, 'platformScheduled/').length, 0); assert.equal(audits(db).length, 0);
  const r = await run('adminScheduleCreate', base); assert.equal(seen.at(-1), true, 'asks for the recent second-factor check'); const rec = db.store.get('platformScheduled/' + r.id);
  assert.deepEqual([rec.status, rec.audience, rec.title, rec.sendAtMs, rec.by, rec.reason], ['pending', 'all', TPL.title, base.sendAtMs, 'admin1', base.reason]); assert.equal(audits(db)[0].action, 'message-scheduled'); assert.equal(rec.auditId, keys(db, 'platformAudit/')[0].split('/')[1]);
});
test('SA-284: a schedule can start from a saved template; the text is copied at that moment, so later edits to the template do not change it', async () => {
  const { db, run } = build(seed()); const t = await run('adminTemplateSave', TPL); const r = await run('adminScheduleCreate', { templateId: t.id, audience: 'status:active', sendAtMs: SOON(), reason: 'Use the saved notice' });
  await run('adminTemplateSave', { ...TPL, id: t.id, title: 'Different title' }); assert.equal(db.store.get('platformScheduled/' + r.id).title, TPL.title);
});
test('SA-284: a pending message can be cancelled with a reason, once; a message already sent or cancelled cannot', async () => {
  const { db, run } = build(seed()); const r = await run('adminScheduleCreate', { ...TPL, audience: 'all', sendAtMs: SOON(), reason: 'Schedule for test' });
  assert.equal(await code(run('adminScheduleCancel', { id: r.id, reason: 'no' })), 'invalid-argument'); assert.equal(await code(run('adminScheduleCancel', { id: r.id, reason: 'Sent by mistake' }, 'someone')), 'permission-denied'); assert.equal(await code(run('adminScheduleCancel', { id: 'bad', reason: 'Sent by mistake' })), 'invalid-argument'); assert.equal(await code(run('adminScheduleCancel', { id: 'S-nope', reason: 'Sent by mistake' })), 'not-found');
  await run('adminScheduleCancel', { id: r.id, reason: 'Sent by mistake' }); assert.equal(db.store.get('platformScheduled/' + r.id).status, 'cancelled'); assert.equal(await code(run('adminScheduleCancel', { id: r.id, reason: 'Sent by mistake' })), 'failed-precondition'); assert.equal(audits(db).filter((x) => x.action === 'schedule-cancelled').length, 1);
  db.store.set('platformScheduled/S-sent', { status: 'sent' }); assert.match(await msg(run('adminScheduleCancel', { id: 'S-sent', reason: 'Too late now' })), /already sent/);
});
test('SA-284: the list shows the newest first with the plans for the audience menu', async () => {
  const { db, run } = build(seed()); db.store.set('platformScheduled/S-old', { title: 'Old', status: 'sent', createdMs: 1, schools: 3, ids: [], audience: 'all', sendAtMs: 5 }); db.store.set('platformScheduled/S-new', { title: 'New', status: 'pending', createdMs: 9, audience: 'all', sendAtMs: 10 });
  const l = await run('adminScheduleList', {}); assert.deepEqual(l.items.map((x) => x.id), ['S-new', 'S-old']); assert.deepEqual(l.plans.map((p) => p.id).sort(), ['basic', 'pro']); assert.equal(await code(run('adminScheduleList', {}, 'someone')), 'permission-denied');
});
const watch = (fns) => fns.commsSendWatch.run();
test('SA-284: when the time comes the watcher sends one master record and a message in each live school with its own name and plan filled in; a future message waits', async () => {
  const { db, run, fns } = build(seed()); const r = await run('adminScheduleCreate', { ...TPL, audience: 'all', sendAtMs: SOON(), reason: 'Plan renewals this week' }); const later = await run('adminScheduleCreate', { ...TPL, audience: 'all', sendAtMs: Date.now() + 3 * DAY, reason: 'A later one' });
  await watch(fns); assert.equal(keys(db, 'platformMessages/').length, 0, 'nothing is due yet'); assert.equal(db.store.get('platformScheduled/' + r.id).status, 'pending');
  const at = Date.now() + 11 * MIN; await withNow(at, () => watch(fns)); const rec = db.store.get('platformScheduled/' + r.id); assert.deepEqual([rec.status, rec.schools, rec.sentMs], ['sent', 3, at]); assert.equal(db.store.get('platformScheduled/' + later.id).status, 'pending');
  const m = db.store.get('platformMessages/' + rec.messageId); assert.deepEqual(Object.keys(m).sort(), ['at', 'audience', 'auditId', 'body', 'by', 'kind', 'recipients', 'title'].sort(), 'the eight fields the rules expect'); assert.deepEqual([...m.recipients].sort(), ['s1', 's2', 's4']); assert.equal(m.audience, 'All schools (not archived)'); assert.equal(m.title, TPL.title, 'the master record keeps the template text'); assert.match(m.auditId, /^A-/); assert.equal(db.store.get('platformAudit/' + m.auditId).action, 'scheduled-send');
  const inbox1 = db.store.get('schools/s1/platformInbox/' + rec.messageId); const inbox2 = db.store.get('schools/s2/platformInbox/' + rec.messageId); assert.deepEqual([inbox1.title, inbox1.body, inbox1.kind], ['Renewal for Star School', 'Your pro plan renews soon.', 'renewal']); assert.equal(inbox2.title, 'Renewal for Moon School'); assert.equal(db.store.has('schools/s3/platformInbox/' + rec.messageId), false, 'archived'); assert.equal(db.store.has('schools/s4/platformInbox/' + rec.messageId), true, 'a school with no billing is still a live school');
  assert.equal(db.store.get('platformMessages/' + rec.messageId).recipients.length, 3);
});
test('SA-284: a message is never sent twice, even if the watcher runs again', async () => {
  const { db, run, fns } = build(seed()); await run('adminScheduleCreate', { ...TPL, audience: 'status:trial', sendAtMs: SOON(), reason: 'Trial schools only' }); const at = Date.now() + 11 * MIN;
  await withNow(at, () => watch(fns)); await withNow(at + 1000, () => watch(fns)); await withNow(at + 20 * MIN, () => watch(fns)); assert.equal(keys(db, 'platformMessages/').length, 1); assert.equal(keys(db, 'schools/s2/platformInbox/').length, 1); assert.equal(audits(db).filter((x) => x.action === 'scheduled-send').length, 1);
});
test('SA-284: a message cancelled after the watcher looked at it but before it started sending is not sent', async () => {
  const { db, fns } = build(seed()); db.store.set('platformScheduled/S-x', { status: 'cancelled', sendAtMs: 1, audience: 'all', ids: [], title: 'Hello', body: 'Body text', kind: 'announcement', by: 'admin1' });
  const real = db.collection; db.collection = (p) => (p === 'platformScheduled' ? { where: () => ({ limit: () => ({ get: async () => ({ docs: [{ id: 'S-x', data: () => ({ status: 'pending', sendAtMs: 1, audience: 'all', ids: [], title: 'Hello', body: 'Body text', kind: 'announcement', by: 'admin1' }) }] }) }) }) } : real(p));
  await watch(fns); assert.equal(keys(db, 'platformMessages/').length, 0); assert.equal(db.store.get('platformScheduled/S-x').status, 'cancelled');
});
test('SA-284: a message whose audience has become empty is marked failed and sends nothing; a cancelled one is skipped; one that began sending long ago is marked failed and is not resent', async () => {
  const { db, run, fns } = build(seed()); const a = await run('adminScheduleCreate', { ...TPL, audience: 'status:trial', sendAtMs: SOON(), reason: 'Trial schools only' }); const b = await run('adminScheduleCreate', { ...TPL, audience: 'all', sendAtMs: SOON(), reason: 'Will be cancelled' }); await run('adminScheduleCancel', { id: b.id, reason: 'Changed my mind' });
  db.store.set('schools/s2/billing/main', { status: 'active', plan: 'basic' }); db.store.set('platformScheduled/S-stuck', { status: 'sending', claimedMs: Date.now() - 40 * MIN, sendAtMs: 1, audience: 'all', ids: [], title: 'Stuck', body: 'Stuck body', kind: 'announcement' });
  await withNow(Date.now() + 11 * MIN, () => watch(fns)); assert.deepEqual([db.store.get('platformScheduled/' + a.id).status, db.store.get('platformScheduled/' + a.id).error], ['failed', 'No school matched when the time came.']); assert.equal(db.store.get('platformScheduled/' + b.id).status, 'cancelled'); assert.equal(db.store.get('platformScheduled/S-stuck').status, 'failed'); assert.match(db.store.get('platformScheduled/S-stuck').error, /did not finish/); assert.equal(keys(db, 'platformMessages/').length, 0);
});
test('SA-284: a chosen list of schools is sent only to the live schools on it, and a failure while sending is recorded without a stack trace', async () => {
  const { db, run, fns, errors } = build(seed()); const r = await run('adminScheduleCreate', { ...TPL, audience: 'ids', ids: ['s1', 's3', 'ghost'], sendAtMs: SOON(), reason: 'Chosen schools' }); const at = Date.now() + 11 * MIN; await withNow(at, () => watch(fns)); assert.deepEqual(db.store.get('platformMessages/' + db.store.get('platformScheduled/' + r.id).messageId).recipients, ['s1']);
  const b = build(seed()); const x = await b.run('adminScheduleCreate', { ...TPL, audience: 'all', sendAtMs: SOON(), reason: 'Will fail to send' }); const real = b.db.runTransaction.bind(b.db); let n = 0; b.db.runTransaction = async (fn) => { if (++n === 2) throw new Error('secret internal detail'); return real(fn); }; await withNow(Date.now() + 11 * MIN, () => watch(b.fns));
  const rec = b.db.store.get('platformScheduled/' + x.id); assert.equal(rec.status, 'failed'); assert.doesNotMatch(rec.error, /secret/); assert.equal(b.errors.length, 1); assert.equal(errors.length, 0); assert.equal(keys(b.db, 'platformMessages/').length, 0);
});
test('the template and schedule records are Functions-only, and the watcher runs every 15 minutes; only scheduling is marked sensitive', () => {
  assert.equal(/platformTemplates|platformScheduled/.test(rulesText), false, 'default deny'); assert.match(src, /exports\.commsSendWatch = onSchedule\(\{ schedule: '\*\/15 \* \* \* \*'/);
  const body = (n) => src.slice(src.indexOf('exports.' + n + ' ='), src.indexOf('\nexports.', src.indexOf('exports.' + n + ' =') + 10)); for (const n of ['adminTemplateSave', 'adminTemplateDelete', 'adminTemplateList', 'adminSchedulePreview', 'adminScheduleCancel', 'adminScheduleList']) assert.doesNotMatch(body(n), /sensitive: true/, n); assert.match(body('adminScheduleCreate'), /requirePlatformAdmin\(request, \{ sensitive: true \}\)/);
});
