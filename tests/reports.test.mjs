// Mark 5, batch D (SA-127 to SA-132): reports made on the server, scope-checked, audited, and kept as a download that expires.
// Pure rules first, then the real function text run against a small stand-in database. Synthetic data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDb, HttpsError, FieldValue } from './fakedb.mjs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8').replace(/\r/g, '');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const P = new Function(pure('report rules') + '\nreturn { RP_TABS, rpAllowed, rpBuild, rpCsv, rpPdf, rpState, rpMay, rpCell };')();
const DAY = '2026-12-06';
const schools = [
  { id: 'alpha', name: 'Alpha School', archived: false, billing: { status: 'active', plan: 'standard', monthlyPrice: 1000, studentLimit: 100, storageMb: 500, storageCheckedMb: 100, startedOn: '2026-01-05', trialEnds: '' }, usage: { students: 80, staff: 5, storageMb: 90 },
    invoices: [{ status: 'paid', amount: 1000, amountPaid: 1000, period: '2026-11' }, { status: 'overdue', amount: 1000, amountPaid: 200, period: '2026-12' }] },
  { id: 'beta', name: 'Beta School', archived: false, billing: { status: 'trial', plan: 'trial', monthlyPrice: 0, storageMb: 100, storageCheckedMb: 95 }, usage: { students: 10, staff: 2, storageMb: 20 }, invoices: [] },
  { id: 'gone', name: 'Old School', archived: true, billing: null, usage: null, invoices: [] }];
const tickets = [{ schoolId: 'alpha', status: 'open', priority: 'high', dueOn: '2026-12-01', createdOn: '2026-11-20' }, { schoolId: 'alpha', status: 'open', priority: 'low', dueOn: '2027-01-01', createdOn: '2026-12-02' }, { schoolId: 'alpha', status: 'closed', priority: 'low' }, { schoolId: 'beta', status: 'open', priority: 'urgent', createdOn: '2026-12-05' }];

test('SA-132: a report is allowed for the super admin, and for staff only with the permission its tab needs', () => {
  const admin = { admin: true, perms: {} }; const fin = { admin: false, perms: { finance: true } }; const sup = { admin: false, perms: { support: true } }; const none = { admin: false, perms: {} };
  for (const t of Object.keys(P.RP_TABS)) assert.equal(P.rpAllowed(t, admin), true, t);
  assert.deepEqual(Object.keys(P.RP_TABS).filter((t) => P.rpAllowed(t, fin)), ['subscriptions', 'revenue']); assert.deepEqual(Object.keys(P.RP_TABS).filter((t) => P.rpAllowed(t, sup)), ['support']); assert.deepEqual(Object.keys(P.RP_TABS).filter((t) => P.rpAllowed(t, none)), []);
  assert.equal(P.rpAllowed('constructor', admin), false, 'an unknown name is refused, even a built-in one'); assert.equal(P.rpAllowed('schools', null), false); assert.equal(P.rpAllowed('revenue', { admin: false, perms: { finance: 'true' } }), false, 'only the real true counts');
});
test('SA-127: the school report lists every school, archived ones too, with plan, people and the larger of reported and measured storage', () => {
  const r = P.rpBuild('schools', { schools }, DAY); assert.equal(r.rows.length, 3); assert.deepEqual(r.rows[0], ['Alpha School', 'alpha', 'active', 'standard', 80, 5, 100, 100]); assert.deepEqual(r.rows[2].slice(2), ['archived', '', 0, 0, '', 0]);
  assert.deepEqual(r.stats.map((s) => s[1]), [3, 2, 90, 7]);
});
test('SA-128: the subscription report covers live schools only and totals what is owing', () => {
  const r = P.rpBuild('subscriptions', { schools }, DAY); assert.equal(r.rows.length, 2); assert.deepEqual(r.rows[0], ['Alpha School', 'standard', 'active', 1000, '2026-01-05', '', 1, 800]); assert.deepEqual(r.stats.map((s) => [s[0], s[1], s[2]]), [['Active subscriptions', 1, 'n'], ['On trial', 1, 'n'], ['Monthly recurring revenue', 1000, 'money'], ['Owing', 800, 'money']]);
});
test('SA-129: the revenue report groups invoices by period, newest first, with billed, collected, refunded and owing', () => {
  const r = P.rpBuild('revenue', { schools: [{ ...schools[0], invoices: [...schools[0].invoices, { status: 'paid', amount: 500, amountPaid: 450, refunded: 50, period: '2026-11' }] }] }, DAY);
  assert.deepEqual(r.rows, [['2026-12', 1, 1000, 200, 0, 800], ['2026-11', 2, 1500, 1450, 50, 0]]); assert.deepEqual(r.stats.map((s) => s[1]), [2500, 1650, 50, 800]);
});
test('SA-130: the storage report ranks live schools with a plan by how full they are', () => {
  const r = P.rpBuild('storage', { schools }, DAY); assert.deepEqual(r.rows.map((x) => [x[0], x[1], x[2], x[3]]), [['Beta School', 95, 100, 95], ['Alpha School', 100, 500, 20]]); assert.deepEqual(r.stats.map((s) => s[1]), [195, 1, 0]);
});
test('SA-131: the support report counts open, closed, urgent and late tickets per school, and the oldest open one', () => {
  const r = P.rpBuild('support', { schools, tickets }, DAY); assert.deepEqual(r.rows, [['Alpha School', 2, 1, 1, 1, '2026-11-20'], ['Beta School', 1, 0, 1, 0, '2026-12-05']]); assert.deepEqual(r.stats.map((s) => s[1]), [3, 1, 2, 1]);
  assert.equal(P.rpBuild('support', { schools, tickets: [{ schoolId: 'unknown', status: 'open' }] }, DAY).rows[0][0], 'unknown', 'a school that is not found is shown by its id');
});
test('SA-132: CSV quotes commas, quotes and new lines, and stops a spreadsheet from running a cell that starts like a formula', () => {
  const csv = P.rpCsv(['Name', 'Amount'], [['A, B', 5], ['say "hi"', -3], ['=SUM(A1)', 1], ['+91 99', 2], ['line\nbreak', 0], ['-note', 1], [null, undefined]]);
  assert.equal(csv, 'Name,Amount\r\n"A, B",5\r\n"say ""hi""",-3\r\n\'=SUM(A1),1\r\n\'+91 99,2\r\n"line\nbreak",0\r\n\'-note,1\r\n,\r\n'); assert.equal(P.rpCell(-3), '-3', 'a real negative number is not changed');
});
function checkPdf(buf) {
  const text = buf.toString('latin1'); assert.ok(text.startsWith('%PDF-1.4')); assert.ok(text.trimEnd().endsWith('%%EOF')); const xref = Number(/startxref\n(\d+)/.exec(text)[1]); assert.equal(text.slice(xref, xref + 4), 'xref');
  const n = Number(/xref\n0 (\d+)/.exec(text)[1]); const entries = [...text.slice(xref).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1])); assert.equal(entries.length, n - 1);
  entries.forEach((off, i) => assert.equal(text.slice(off, off + String(i + 1).length + 6), (i + 1) + ' 0 obj', 'object ' + (i + 1) + ' starts where the table says'));
  return { pages: Number(/\/Count (\d+)/.exec(text)[1]), text };
}
test('SA-132: the PDF is a valid file with a correct index, one page per 28 rows, headers on every page and numbered pages', () => {
  const rows = Array.from({ length: 60 }, (_, i) => ['School ' + i, i, 'Rs ' + (i * 1000)]); const pdf = P.rpPdf('Test report', ['School', 'Count', 'Money'], rows, 'Made by test'); const { pages, text } = checkPdf(pdf);
  assert.equal(pages, 3); assert.equal((text.match(/\/Type \/Page /g) || []).length, 3); assert.equal((text.match(/\(Money\) Tj/g) || []).length, 3, 'the header row is repeated on every page'); assert.match(text, /\(Page 3 of 3\) Tj/); assert.match(text, /\(School 59\) Tj/);
  assert.equal(checkPdf(P.rpPdf('Empty', ['A'], [], 'x')).pages, 1); assert.match(P.rpPdf('Empty', ['A'], [], 'x').toString('latin1'), /Nothing to report/);
  const odd = P.rpPdf('T (x) \\ é₹', ['A'], [['bad ) ( \\ ünï ₹5']], 'm').toString('latin1'); checkPdf(Buffer.from(odd, 'latin1')); assert.match(odd, /Rs 5/, 'the rupee sign is written as Rs'); assert.doesNotMatch(odd, /[^\x00-\x7F]/, 'only plain characters are written');
});
test('SA-127: a download is ready until its time is up, and only its maker or the super admin may open it', () => {
  assert.equal(P.rpState({ expiresMs: 2000 }, 1000), 'ready'); assert.equal(P.rpState({ expiresMs: 1000 }, 1000), 'expired'); assert.equal(P.rpState(null, 1), 'expired');
  assert.equal(P.rpMay({ createdBy: 'u1' }, { uid: 'u1', admin: false }), true); assert.equal(P.rpMay({ createdBy: 'u1' }, { uid: 'u2', admin: false }), false); assert.equal(P.rpMay({ createdBy: 'u1' }, { uid: 'u2', admin: true }), true); assert.equal(P.rpMay(null, { admin: true }), false);
});

// ---- the real function text on a stand-in database ----
const code = src.slice(src.indexOf('// Who is calling: the super admin, or an active staff member'), src.indexOf('// ---- Email setup check'));
function world({ admins = ['boss'], staff = {}, now = Date.now() } = {}) {
  const seed = {}; for (const a of admins) seed['platformAdmins/' + a] = { active: true }; for (const [k, v] of Object.entries(staff)) seed['platformStaff/' + k] = v;
  seed['schools/alpha'] = { name: 'Alpha School' }; seed['schools/alpha/billing/main'] = schools[0].billing; seed['schools/alpha/usage/main'] = schools[0].usage; seed['schools/alpha/invoices/I1'] = schools[0].invoices[0]; seed['schools/alpha/invoices/I2'] = schools[0].invoices[1];
  seed['schools/beta'] = { name: 'Beta School' }; seed['schools/beta/billing/main'] = schools[1].billing; seed['supportTickets/t1'] = tickets[0]; seed['supportTickets/t2'] = tickets[3];
  const w = makeDb(seed); const audits = []; const ex = {};
  new Function('exports', 'onCall', 'onSchedule', 'HttpsError', 'db', 'text', 'adminAudit', 'newEventId', 'mkId', 'FieldValue', 'billIstDay', 'logger', pure('report rules') + '\n' + code)(
    ex, (o, f) => f, (o, f) => f, HttpsError, w.db, (v, m) => (typeof v === 'string' ? v.trim().slice(0, m) : ''), async (uid, email, action, tenant, reason, detail) => { audits.push({ uid, action, detail }); }, (p) => p + '-' + (w.store.size + audits.length), (v, p) => (new RegExp('^' + p + '-[A-Za-z0-9_-]+$').test(String(v)) ? String(v) : ''), FieldValue, (ms) => new Date(ms + 330 * 60000).toISOString().slice(0, 10), { warn() {}, error() {} });
  return { ...w, audits, ex };
}
const as = (uid, data) => ({ auth: uid ? { uid, token: { email: uid + '@example.com' } } : undefined, data });
const code2 = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || e.message; } };

test('SA-127 to SA-131: the super admin makes each report as CSV; the file is stored for 24 hours, audited, and returned', async () => {
  const w = world(); const start = Date.now();
  for (const tab of Object.keys(P.RP_TABS)) { const r = await w.ex.adminReportMake(as('boss', { tab, format: 'csv' })); assert.equal(r.ok, true); assert.match(r.fileName, new RegExp('^aziz-' + tab + '-report-\\d{4}-\\d{2}-\\d{2}\\.csv$')); assert.ok(r.content.startsWith(P.rpCsv(P.rpBuild(tab, { schools: [], tickets: [] }, DAY).header, []).trim().split('\r\n')[0].slice(0, 5))); assert.ok(r.expiresMs - start >= 24 * 3600000 - 5000 && r.expiresMs - start <= 24 * 3600000 + 5000); assert.equal(w.store.get('platformReportFiles/' + r.id).content, r.content); }
  assert.deepEqual(w.audits.map((a) => a.action), Array(5).fill('report-export')); assert.match((await w.ex.adminReportMake(as('boss', { tab: 'revenue', format: 'csv' }))).content, /2026-12,1,1000,200,0,800/);
});
test('SA-132: the PDF made on the server is valid', async () => { const w = world(); const r = await w.ex.adminReportMake(as('boss', { tab: 'schools', format: 'pdf' })); assert.match(r.fileName, /\.pdf$/); const { pages } = checkPdf(Buffer.from(r.content, 'base64')); assert.equal(pages, 1); });
test('SA-132: staff can export only the reports their permission allows, and a refusal is written to the audit log and stores nothing', async () => {
  const w = world({ staff: { fin1: { email: 'f@x.test', status: 'active', perms: { finance: true } }, sup1: { email: 's@x.test', status: 'active', perms: { support: true } }, gone: { email: 'g@x.test', status: 'revoked', perms: { finance: true } } } });
  assert.equal((await w.ex.adminReportMake(as('fin1', { tab: 'revenue', format: 'csv' }))).ok, true); assert.equal((await w.ex.adminReportMake(as('sup1', { tab: 'support', format: 'csv' }))).ok, true);
  for (const [who, tab] of [['fin1', 'schools'], ['fin1', 'storage'], ['fin1', 'support'], ['sup1', 'revenue'], ['sup1', 'subscriptions'], ['sup1', 'schools']]) assert.equal(await code2(w.ex.adminReportMake(as(who, { tab, format: 'csv' }))), 'permission-denied', who + ' ' + tab);
  assert.equal(await code2(w.ex.adminReportMake(as('gone', { tab: 'revenue', format: 'csv' }))), 'permission-denied', 'a revoked staff member is turned away'); assert.equal(await code2(w.ex.adminReportMake(as('stranger', { tab: 'revenue', format: 'csv' }))), 'permission-denied'); assert.equal(await code2(w.ex.adminReportMake(as(null, { tab: 'revenue', format: 'csv' }))), 'unauthenticated');
  assert.equal(w.audits.filter((a) => a.action === 'report-refused').length, 6); assert.equal([...w.store.keys()].filter((k) => k.startsWith('platformReportFiles/')).length, 2, 'only the two allowed exports were stored');
  assert.equal(await code2(w.ex.adminReportMake(as('boss', { tab: 'nonsense', format: 'csv' }))), 'invalid-argument'); assert.equal(await code2(w.ex.adminReportMake(as('boss', { tab: 'schools', format: 'xls' }))), 'invalid-argument');
});
test('SA-127: opening an old download works for its maker or the super admin, is audited and counted, and refuses everyone else and anything expired', async () => {
  const w = world({ staff: { fin1: { email: 'f@x.test', status: 'active', perms: { finance: true } }, fin2: { email: 'f2@x.test', status: 'active', perms: { finance: true } } } }); const made = await w.ex.adminReportMake(as('fin1', { tab: 'revenue', format: 'csv' }));
  const got = await w.ex.adminReportGet(as('fin1', { id: made.id })); assert.equal(got.content, made.content); assert.equal(w.store.get('platformReportFiles/' + made.id).downloads, 2); assert.equal(w.audits.at(-1).action, 'report-download');
  assert.equal((await w.ex.adminReportGet(as('boss', { id: made.id }))).ok, true); assert.equal(await code2(w.ex.adminReportGet(as('fin2', { id: made.id }))), 'permission-denied', 'another staff member cannot open it'); assert.equal(await code2(w.ex.adminReportGet(as('boss', { id: 'RF-NOPE' }))), 'permission-denied');
  assert.equal(await code2(w.ex.adminReportGet(as('boss', { id: '../x' }))), 'invalid-argument'); w.store.get('platformReportFiles/' + made.id).expiresMs = Date.now() - 1; assert.equal(await code2(w.ex.adminReportGet(as('fin1', { id: made.id }))), 'failed-precondition', 'an expired download cannot be opened');
  const rev = world({ staff: { fin1: { email: 'f@x.test', status: 'active', perms: { finance: true } } } }); const m2 = await rev.ex.adminReportMake(as('fin1', { tab: 'revenue', format: 'csv' })); rev.store.get('platformStaff/fin1').perms = { finance: false }; assert.equal(await code2(rev.ex.adminReportGet(as('fin1', { id: m2.id }))), 'permission-denied', 'losing the permission also closes old downloads');
});
test('SA-127: the list shows staff only their own downloads, the super admin all of them, and marks expired ones', async () => {
  const w = world({ staff: { fin1: { email: 'f@x.test', status: 'active', perms: { finance: true } }, sup1: { email: 's@x.test', status: 'active', perms: { support: true } } } });
  const a = await w.ex.adminReportMake(as('fin1', { tab: 'revenue', format: 'csv' })); await w.ex.adminReportMake(as('sup1', { tab: 'support', format: 'csv' })); await w.ex.adminReportMake(as('boss', { tab: 'schools', format: 'csv' })); w.store.get('platformReportFiles/' + a.id).expiresMs = Date.now() - 1;
  const mine = await w.ex.adminReportList(as('fin1', {})); assert.deepEqual(mine.items.map((x) => [x.tab, x.state]), [['revenue', 'expired']]); assert.equal(mine.items[0].content, undefined, 'the list never carries the file itself'); assert.equal((await w.ex.adminReportList(as('boss', {}))).items.length, 3);
});
test('the functions never ask for a reason, keep the file size limited, remove old downloads on a schedule, and the screen no longer builds files in the browser', () => {
  assert.doesNotMatch(code, /d\.reason|data\.reason/); assert.match(code, /content\.length > RP_MAX_CHARS/); assert.match(code, /exports\.reportFileClean = onSchedule/); assert.match(code, /where\('expiresMs', '<', Date\.now\(\)\)/);
  const admin = readFileSync(new URL('../public/admin.mjs', import.meta.url), 'utf8'); const v = admin.slice(admin.indexOf('async function viewReports'), admin.indexOf('// ---- platform settings'));
  assert.match(v, /callFn\('adminReportMake'/); assert.match(v, /callFn\('adminReportGet'/); assert.match(v, /callFn\('adminReportList'/); assert.doesNotMatch(v, /exportCsv\(|printReport\(|formDialog|REASON/);
});
