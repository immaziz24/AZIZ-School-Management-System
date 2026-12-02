// Mark 3, batch B1 (SA-231 to SA-240): the sales CRM rules (pure) and the REAL callable code run against an in-memory stand-in database. Synthetic records only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const C = new Function(pure('crm rules') + '\nreturn { cleanLead, crmStageChange, pipelineSummary, conversionStats, followUps, upcomingDemos, cleanTarget, targetProgress, cleanQuote, CRM_NEXT, CRM_STAGES };')();
const DAY = 86400000; const TODAY = '2026-12-02';
const add = (n) => new Date(Date.parse(TODAY) + n * DAY).toISOString().slice(0, 10);
const good = { name: 'Star Public School', contactName: 'Rahim', phone: '+91 98765 43210', email: 'Rahim@Star.in', type: 'school', city: 'Kolkata', source: 'referral', value: 5000, notes: 'Met at expo' };

test('SA-231: a lead needs a name, a type and a source; contact details are checked; follow-up cannot be in the past', () => {
  const r = C.cleanLead({ ...good, nextFollowUp: add(3) }, TODAY, false); assert.equal(r.ok, true); assert.equal(r.fields.email, 'rahim@star.in'); assert.equal(r.fields.nextFollowUp, add(3));
  for (const bad of [{ name: 'A' }, { type: 'college' }, { source: 'tv' }, { phone: 'abc' }, { email: 'no-at' }, { value: -1 }, { value: 1.5 }, { value: 99999999 }, { nextFollowUp: add(-1) }, { nextFollowUp: '2026-02-30' }, { nextFollowUp: add(400) }]) assert.equal(C.cleanLead({ ...good, ...bad }, TODAY, false).ok, false, JSON.stringify(bad));
  assert.deepEqual(C.cleanLead({ city: 'Dhaka' }, TODAY, true), { ok: true, fields: { city: 'Dhaka' } }); assert.equal(C.cleanLead({ source: 'tv' }, TODAY, true).ok, false); assert.equal(C.cleanLead({ nextFollowUp: '' }, TODAY, true).fields.nextFollowUp, '');
});
test('SA-232: a lead moves only along the allowed steps; won is final and a lost lead can be reopened to contacted', () => {
  const to = (from, next, data) => C.crmStageChange({ lead: { stage: from }, to: next, data, today: TODAY });
  assert.equal(to('new', 'contacted').ok, true); assert.equal(to('new', 'won').ok, false); assert.equal(to('new', 'proposal').ok, false); assert.equal(to('proposal', 'won').ok, true); assert.equal(to('won', 'lost', { lostReason: 'price' }).ok, false); assert.equal(to('won', 'contacted').ok, false);
  assert.equal(to('lost', 'contacted').ok, true); assert.equal(to('lost', 'won').ok, false); assert.equal(to('new', 'bogus').ok, false);
  for (const s of C.CRM_STAGES) for (const n of C.CRM_NEXT[s]) assert.ok(C.CRM_STAGES.includes(n), s + ' to ' + n);
  assert.equal(to('proposal', 'won').fields.wonOn, TODAY);
});
test('SA-233: a demo needs a date from today to 180 days ahead and an optional valid time', () => {
  const d = (data) => C.crmStageChange({ lead: { stage: 'contacted' }, to: 'demo-scheduled', data, today: TODAY });
  assert.deepEqual([d({ demoOn: add(2), demoTime: '15:30' }).fields.demoOn, d({ demoOn: add(2), demoTime: '15:30' }).fields.demoTime], [add(2), '15:30']); assert.equal(d({ demoOn: TODAY }).ok, true);
  for (const bad of [{}, { demoOn: add(-1) }, { demoOn: add(181) }, { demoOn: 'soon' }, { demoOn: add(2), demoTime: '25:00' }, { demoOn: add(2), demoTime: '9:5' }]) assert.equal(d(bad).ok, false, JSON.stringify(bad));
  const back = C.crmStageChange({ lead: { stage: 'demo-scheduled', demoOn: add(2) }, to: 'contacted', data: {}, today: TODAY }); assert.equal(back.fields.demoOn, '');
});
test('SA-239: a lost deal needs a listed reason, which is cleared when the lead is reopened', () => {
  const l = (data) => C.crmStageChange({ lead: { stage: 'proposal' }, to: 'lost', data, today: TODAY }); assert.equal(l({}).ok, false); assert.equal(l({ lostReason: 'fun' }).ok, false); const ok = l({ lostReason: 'price' }); assert.deepEqual([ok.ok, ok.fields.lostReason, ok.fields.nextFollowUp], [true, 'price', '']);
  assert.equal(C.crmStageChange({ lead: { stage: 'lost', lostReason: 'price' }, to: 'contacted', data: {}, today: TODAY }).fields.lostReason, '');
});
const L = (o) => ({ id: 'L-' + Math.random().toString(36).slice(2, 8), name: 'N' + Math.random(), stage: 'new', value: 0, source: 'website', type: 'school', owner: '', createdDay: add(-30), ...o });
const sample = () => [L({ stage: 'won', value: 5000, wonOn: add(-5), createdDay: add(-15), source: 'referral', owner: 'a@x.in' }), L({ stage: 'won', value: 3000, wonOn: add(-1), createdDay: add(-11), source: 'website', owner: 'b@x.in', type: 'tuition' }), L({ stage: 'lost', lostReason: 'price', source: 'website', owner: 'a@x.in' }), L({ stage: 'lost', lostReason: 'price', source: 'referral' }), L({ stage: 'lost', lostReason: 'competitor', source: 'social' }), L({ stage: 'new', value: 1000, nextFollowUp: add(-2), name: 'Old' }), L({ stage: 'contacted', value: 2000, nextFollowUp: TODAY }), L({ stage: 'proposal', value: 4000, nextFollowUp: add(5) }), L({ stage: 'demo-scheduled', demoOn: add(1), demoTime: '10:00', name: 'D1' }), L({ stage: 'demo-scheduled', demoOn: add(-1), name: 'Past' })];
test('SA-232: the pipeline counts leads and money by stage and adds up what is still open', () => {
  const p = C.pipelineSummary(sample()); const by = Object.fromEntries(p.stages.map((s) => [s.stage, s])); assert.deepEqual([by.won.count, by.won.value, by.lost.count, by.new.value, by.proposal.value], [2, 8000, 3, 1000, 4000]); assert.deepEqual([p.open, p.openValue], [5, 7000]);
});
test('SA-237, SA-238, SA-239: conversion is won over won plus lost, by source, owner and type, with days to win, six months and lost reasons', () => {
  const c = C.conversionStats(sample(), TODAY); assert.deepEqual([c.leads, c.won, c.lost, c.rate, c.avgDaysToWin], [10, 2, 3, 40, 10]);
  assert.deepEqual(c.bySource.find((s) => s.key === 'website'), { key: 'website', leads: 7, won: 1, lost: 1, rate: 50 }); assert.equal(c.bySource.find((s) => s.key === 'social').rate, 0); assert.equal(c.bySource.some((s) => s.key === 'event'), false, 'sources with no leads are left out');
  assert.deepEqual(c.byOwner.find((o) => o.key === 'a@x.in'), { key: 'a@x.in', leads: 2, won: 1, lost: 1, rate: 50 }); assert.equal(c.byType.find((t) => t.key === 'tuition').won, 1);
  assert.equal(c.months.length, 6); assert.deepEqual(c.months.slice(-2), [{ month: '2026-11', won: 1, value: 5000 }, { month: '2026-12', won: 1, value: 3000 }]); assert.deepEqual(c.lostReasons, [{ reason: 'price', count: 2 }, { reason: 'competitor', count: 1 }]);
  assert.deepEqual([C.conversionStats([], TODAY).rate, C.conversionStats([], TODAY).avgDaysToWin], [null, null]);
});
test('SA-234: follow-ups are split into overdue, today and the next seven days, and closed leads are left out', () => {
  const f = C.followUps([...sample(), L({ stage: 'won', nextFollowUp: add(-3) })], TODAY); assert.deepEqual([f.overdue.length, f.today.length, f.soon.length, f.none], [1, 1, 1, 2]); assert.equal(f.overdue[0].name, 'Old');
});
test('SA-233: upcoming demos are today onwards in date and time order', () => { assert.deepEqual(C.upcomingDemos(sample(), TODAY).map((d) => d.name), ['D1']); });
test('SA-240: a target needs a month, a person or all, and at least one goal; progress counts only deals won that month for that person', () => {
  assert.equal(C.cleanTarget({ month: '2026-12', rep: 'ALL', wonCount: 3 }).target.rep, 'all'); for (const bad of [{ month: '2026-13', rep: 'all', wonCount: 1 }, { month: '2026-12', rep: 'bob', wonCount: 1 }, { month: '2026-12', rep: 'all' }, { month: '2026-12', rep: 'all', wonCount: -1 }, { month: '2026-12', rep: 'all', wonValue: 1.5 }]) assert.equal(C.cleanTarget(bad).ok, false, JSON.stringify(bad));
  const p = C.targetProgress({ month: '2026-11', rep: 'a@x.in', wonCount: 2, wonValue: 10000 }, sample()); assert.deepEqual([p.wonActual, p.valueActual, p.countPct, p.valuePct], [1, 5000, 50, 50]); assert.equal(C.targetProgress({ month: '2026-12', rep: 'all', wonCount: 0, wonValue: 4000 }, sample()).countPct, null);
  assert.equal(C.targetProgress({ month: '2026-10', rep: 'all', wonCount: 1, wonValue: 0 }, sample()).wonActual, 0); assert.equal(C.targetProgress({ month: '2026-12', rep: 'a@x.in', wonCount: 1, wonValue: 0 }, sample()).wonActual, 0, 'a deal won in another month or by another person is not counted');
});
test('SA-236: a quotation needs a name, a price, 1, 3 or 12 months, a discount and a valid-until date; the total is worked out', () => {
  const q = { label: 'Pro yearly', monthlyPrice: 1000, months: 12, discountPct: 10, validUntil: add(30) }; assert.equal(C.cleanQuote(q, TODAY).quote.total, 10800); assert.equal(C.cleanQuote({ ...q, months: 3, discountPct: 0 }, TODAY).quote.total, 3000);
  for (const bad of [{ label: 'x' }, { monthlyPrice: 0 }, { months: 6 }, { discountPct: 101 }, { discountPct: 2.5 }, { validUntil: add(-1) }, { validUntil: add(121) }, { monthlyPrice: 99.5 }]) assert.equal(C.cleanQuote({ ...q, ...bad }, TODAY).ok, false, JSON.stringify(bad));
});

// ---------- the real callable code on a stand-in database ----------
function makeDb(seed) {
  const store = new Map(Object.entries(seed || {})); const clock = { n: 0 };
  const snap = (p) => ({ id: p.split('/').pop(), exists: store.has(p), ref: { path: p }, data: () => (store.has(p) ? JSON.parse(JSON.stringify(store.get(p)), (k, v) => (v && v.__ts ? { toMillis: () => v.ms } : v)) : undefined), get: (k) => (store.has(p) ? store.get(p)[k] : undefined) });
  const live = (p) => { const d = snap(p); const raw = store.get(p); d.data = () => ({ ...raw }); d.ref = { path: p, update: async (v) => { store.set(p, { ...(store.get(p) || {}), ...v }); } }; return d; };
  const query = (path, filters = [], ord = null, lim = 1e9) => ({
    doc: (id) => ref(path + '/' + id), where: (f, op, v) => query(path, [...filters, [f, v, op]], ord, lim), orderBy: (f, dir) => query(path, filters, [f, dir], lim), limit: (n) => query(path, filters, ord, n), select: () => query(path, filters, ord, lim),
    count() { return { get: async () => { const r = await this.get(); return { data: () => ({ count: r.size }) }; } }; },
    async get() {
      const pre = path + '/'; let keys = [...store.keys()].filter((k) => k.startsWith(pre) && !k.slice(pre.length).includes('/'));
      keys = keys.filter((k) => filters.every(([f, v, op]) => { const x = store.get(k)[f]; return op === 'in' ? v.includes(x) : op === '>=' ? x >= v : op === '<=' ? x <= v : x === v; }));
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
    } };
  return db;
}

const slice = src.slice(src.indexOf('const billIstDay ='), src.indexOf('const billIstDay =') + 120).split('\n')[0] + '\n' + src.slice(src.indexOf('// --- schedule rules begin'), src.indexOf('// --- tenant 360 rules begin'));
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
function build(seed) {
  const db = makeDb(seed); const exportsObj = {}; const seen = []; let counter = 0;
  const requirePlatformAdmin = async (request, options) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); if (request.auth.uid !== 'admin1') throw new HttpsError('permission-denied', 'No.');
    seen.push(options && options.sensitive === true); return { uid: 'admin1', email: 'admin1@example.com' };
  };
  const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const newEventId = (p) => p + '-' + String(++counter).padStart(6, '0');
  const accessAudit = (tx, uid, email, action, schoolId, reason, detail) => { const id = newEventId('A'); tx.set(db.doc('platformAudit/' + id), { actor: uid, actorEmail: email, action, schoolId, reason, detail: JSON.stringify(detail) }); return id; };
  const mkTs = (ms) => ({ ms, toMillis: () => ms }); const Timestamp = { now: () => mkTs(Date.now()), fromMillis: mkTs };
  const onCall = (o, f) => ({ run: f }); const onSchedule = (o, f) => ({ run: f }); const logger = { warn() {}, error() {} };
  new Function('exports', 'onCall', 'onSchedule', 'db', 'requirePlatformAdmin', 'text', 'NEW_SCHOOL_ID', 'TENANT_ID', 'HttpsError', 'newEventId', 'accessAudit', 'Timestamp', 'logger', slice)(exportsObj, onCall, onSchedule, db, requirePlatformAdmin, text, /^[a-z0-9][a-z0-9-]{2,38}$/, /^ins-[0-9a-f]{20}$/, HttpsError, newEventId, accessAudit, Timestamp, logger);
  const run = (name, data, uid = 'admin1') => exportsObj[name].run({ auth: uid === null ? undefined : { uid }, data });
  return { db, run, seen, fns: exportsObj };
}
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const d = (n) => new Date(Date.now() + 330 * 60000 + n * DAY).toISOString().slice(0, 10);
const seed = () => ({ 'platformStaff/s1': { email: 'asha@aziz.in', status: 'active' }, 'platformStaff/s2': { email: 'gone@aziz.in', status: 'revoked' }, 'platformAdmins/admin1': { email: 'admin1@example.com', ok: true } });
const lead = (o = {}) => ({ name: 'Star Public School', contactName: 'Rahim', phone: '+91 98765 43210', email: 'r@star.in', type: 'school', city: 'Kolkata', source: 'referral', value: 5000, ...o });

test('every B3-B1 function needs a platform administrator; only targets and quotations ask for the recent sign-in check', async () => {
  const { run, seen } = build(seed()); const all = [['adminLeadSave', lead(), false], ['adminLeadStage', { leadId: 'L-AAAA1', to: 'contacted' }, false], ['adminLeadList', {}, false], ['adminSalesOverview', {}, false], ['adminTargetSet', { month: '2026-12', rep: 'all', wonCount: 1, reason: 'Monthly goal' }, true], ['adminQuoteSave', { leadId: 'L-AAAA1' }, true], ['adminQuoteList', { leadId: 'L-AAAA1' }, false]];
  for (const [n, x] of all) { assert.equal(await code(run(n, x, null)), 'unauthenticated', n); assert.equal(await code(run(n, x, 'stranger')), 'permission-denied', n); }
  seen.length = 0; for (const [n, x] of all) await code(run(n, x)); assert.deepEqual(seen.map(Boolean), all.map((a) => a[2]));
});
test('SA-231: a lead is saved with its source, starts as new, is audited, and shows in the directory with filters', async () => {
  const { run, db } = build(seed()); const a = await run('adminLeadSave', lead()); const b = await run('adminLeadSave', lead({ name: 'Moon Coaching', type: 'coaching', source: 'website', city: 'Dhaka' })); assert.match(a.id, /^L-/);
  const rec = db.store.get('platformLeads/' + a.id); assert.deepEqual([rec.stage, rec.source, rec.createdDay, rec.owner, rec.email], ['new', 'referral', today(), '', 'r@star.in']); assert.equal(rec.history[0].text, 'Lead added');
  assert.equal([...db.store.values()].filter((v) => v.action === 'lead-create').length, 2);
  assert.equal((await run('adminLeadList', {})).items.length, 2); assert.deepEqual((await run('adminLeadList', { source: 'website' })).items.map((x) => x.id), [b.id]); assert.deepEqual((await run('adminLeadList', { q: 'dhaka' })).items.map((x) => x.id), [b.id]); assert.equal((await run('adminLeadList', { owner: 'none' })).items.length, 2);
  assert.equal(await code(run('adminLeadList', { stage: 'bogus' })), 'invalid-argument'); assert.equal(await code(run('adminLeadSave', lead({ source: 'tv' }))), 'invalid-argument');
  const u = await run('adminLeadSave', { leadId: a.id, city: 'Howrah', value: 6000 }); assert.equal(u.ok, true); const after = db.store.get('platformLeads/' + a.id); assert.deepEqual([after.city, after.value, after.name], ['Howrah', 6000, 'Star Public School']); assert.equal(after.history.length, 2);
  assert.equal(await code(run('adminLeadSave', { leadId: 'L-NOPE1', city: 'x' })), 'not-found'); assert.equal(await code(run('adminLeadSave', { leadId: 'bad', city: 'x' })), 'invalid-argument');
});
test('SA-235: a lead can only be assigned to an active team member, and unassigned again', async () => {
  const { run, db } = build(seed()); const a = await run('adminLeadSave', lead());
  assert.equal((await run('adminLeadSave', { leadId: a.id, owner: 'asha@aziz.in' })).ok, true); assert.equal(db.store.get('platformLeads/' + a.id).owner, 'asha@aziz.in'); assert.equal(db.store.get('platformLeads/' + a.id).history.at(-1).text, 'Assigned to asha@aziz.in');
  assert.equal(await code(run('adminLeadSave', { leadId: a.id, owner: 'gone@aziz.in' })), 'failed-precondition'); assert.equal(await code(run('adminLeadSave', { leadId: a.id, owner: 'stranger@x.in' })), 'failed-precondition');
  assert.equal((await run('adminLeadSave', { leadId: a.id, owner: 'admin1@example.com' })).ok, true, 'an administrator can own a lead'); assert.equal((await run('adminLeadSave', { leadId: a.id, owner: '' })).ok, true); assert.equal(db.store.get('platformLeads/' + a.id).owner, '');
  assert.equal((await run('adminLeadList', { owner: 'admin1@example.com' })).items.length, 0); assert.equal([...db.store.values()].some((v) => v.action === 'lead-assign'), true);
  assert.equal(await code(run('adminLeadSave', lead({ owner: 'stranger@x.in' }))), 'failed-precondition', 'also on create');
});
test('SA-232, 233, 239: the real stage function follows the rules, records history and audit, and keeps closed leads closed', async () => {
  const { run, db } = build(seed()); const a = (await run('adminLeadSave', lead({ nextFollowUp: d(3) }))).id; const g = (x) => db.store.get('platformLeads/' + a)[x];
  assert.equal(await code(run('adminLeadStage', { leadId: a, to: 'won' })), 'failed-precondition'); await run('adminLeadStage', { leadId: a, to: 'contacted', note: 'Phone call' }); assert.equal(g('stage'), 'contacted'); assert.equal(g('history').at(-1).text, 'Moved to contacted: Phone call');
  assert.equal(await code(run('adminLeadStage', { leadId: a, to: 'demo-scheduled' })), 'failed-precondition', 'needs a date'); await run('adminLeadStage', { leadId: a, to: 'demo-scheduled', demoOn: d(2), demoTime: '11:00' }); assert.deepEqual([g('demoOn'), g('demoTime')], [d(2), '11:00']);
  assert.equal((await run('adminSalesOverview', {})).demos[0].on, d(2)); await run('adminLeadStage', { leadId: a, to: 'demo-done' }); await run('adminLeadStage', { leadId: a, to: 'proposal' }); await run('adminLeadStage', { leadId: a, to: 'won' }); assert.deepEqual([g('stage'), g('wonOn'), g('nextFollowUp')], ['won', today(), '']);
  assert.equal(await code(run('adminLeadStage', { leadId: a, to: 'lost', lostReason: 'price' })), 'failed-precondition'); assert.equal(await code(run('adminLeadSave', { leadId: a, nextFollowUp: d(2) })), 'failed-precondition', 'a closed lead has no follow-up');
  assert.equal([...db.store.values()].filter((v) => v.action === 'lead-stage').length, 5);
  const b = (await run('adminLeadSave', lead({ name: 'Lost One' }))).id; await run('adminLeadStage', { leadId: b, to: 'contacted' }); assert.equal(await code(run('adminLeadStage', { leadId: b, to: 'lost' })), 'failed-precondition', 'needs a reason'); await run('adminLeadStage', { leadId: b, to: 'lost', lostReason: 'competitor' }); await run('adminLeadStage', { leadId: b, to: 'contacted' }); assert.equal(db.store.get('platformLeads/' + b).lostReason, '');
});
test('SA-232, 234, 237, 238, 239, 240: the overview adds up pipeline, conversion, follow-ups and this month\'s targets from the real records', async () => {
  const { run } = build(seed()); const mk = async (o, steps) => { const id = (await run('adminLeadSave', lead(o))).id; for (const s of steps) await run('adminLeadStage', { leadId: id, ...s }); return id; };
  await mk({ name: 'W1', value: 4000, owner: 'asha@aziz.in' }, [{ to: 'contacted' }, { to: 'proposal' }, { to: 'won' }]); await mk({ name: 'W2', value: 1000, source: 'website' }, [{ to: 'contacted' }, { to: 'proposal' }, { to: 'won' }]); await mk({ name: 'L1', source: 'website' }, [{ to: 'lost', lostReason: 'price' }]); await mk({ name: 'Open', value: 2500, nextFollowUp: d(2) }, [{ to: 'contacted' }]);
  await run('adminTargetSet', { month: today().slice(0, 7), rep: 'all', wonCount: 4, wonValue: 10000, reason: 'Goal for the month' }); await run('adminTargetSet', { month: today().slice(0, 7), rep: 'asha@aziz.in', wonCount: 1, reason: 'Goal for Asha' });
  const o = await run('adminSalesOverview', {}); assert.deepEqual([o.pipeline.open, o.pipeline.openValue, o.conversion.won, o.conversion.lost, o.conversion.rate], [1, 2500, 2, 1, 67]); assert.deepEqual(o.conversion.lostReasons, [{ reason: 'price', count: 1 }]); assert.equal(o.followUps.soon.length, 1);
  assert.deepEqual(o.targets.map((t) => [t.rep, t.wonActual, t.countPct, t.valuePct]), [['all', 2, 50, 50], ['asha@aziz.in', 1, 100, null]]);
  assert.equal(await code(run('adminTargetSet', { month: today().slice(0, 7), rep: 'nobody@x.in', wonCount: 1, reason: 'Goal for nobody' })), 'failed-precondition'); assert.equal(await code(run('adminTargetSet', { month: today().slice(0, 7), rep: 'all', wonCount: 1, reason: 'no' })), 'invalid-argument');
  await run('adminTargetSet', { month: today().slice(0, 7), rep: 'all', wonCount: 5, reason: 'Raised the goal' }); assert.equal((await run('adminSalesOverview', {})).targets.length, 2, 'setting a target again replaces it');
});
test('SA-236: a quotation is saved against a lead with the total worked out, moves draft to sent to accepted, and never goes back', async () => {
  const { run, db } = build(seed()); const a = (await run('adminLeadSave', lead())).id; const q = { leadId: a, label: 'Pro yearly', monthlyPrice: 1000, months: 12, discountPct: 10, validUntil: d(30) };
  const r = await run('adminQuoteSave', q); assert.equal(r.total, 10800); assert.equal(await code(run('adminQuoteSave', { ...q, leadId: 'L-NOPE1' })), 'not-found'); assert.equal(await code(run('adminQuoteSave', { ...q, months: 5 })), 'invalid-argument');
  assert.equal((await run('adminQuoteList', { leadId: a })).items[0].status, 'draft'); assert.equal((await run('adminQuoteSave', { leadId: a, quoteId: r.id, status: 'sent' })).unchanged, false); assert.equal((await run('adminQuoteSave', { leadId: a, quoteId: r.id, status: 'sent' })).unchanged, true);
  assert.equal(await code(run('adminQuoteSave', { leadId: a, quoteId: r.id, status: 'draft' })), 'failed-precondition'); await run('adminQuoteSave', { leadId: a, quoteId: r.id, status: 'accepted' }); assert.equal(await code(run('adminQuoteSave', { leadId: a, quoteId: r.id, status: 'rejected' })), 'failed-precondition');
  assert.equal(await code(run('adminQuoteSave', { leadId: 'L-OTHER1', quoteId: r.id, status: 'sent' })), 'not-found', 'a quotation of another lead is not found'); assert.equal([...db.store.values()].filter((v) => String(v.action).startsWith('quote')).length, 3);
});
test('the sales collections have no database rule, so only the server can reach them, and nothing here creates a school or an invoice', () => {
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'); for (const c of ['platformLeads', 'platformQuotes', 'platformTargets']) assert.equal(rules.includes(c), false, c);
  const body = src.slice(src.indexOf('// --- crm rules begin'), src.indexOf('// --- account money rules begin')); assert.equal(/schools\/|invoices|billing\/main|sendMail|emailOutbox/.test(body), false);
});
