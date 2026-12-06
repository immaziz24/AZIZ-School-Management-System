// Mark 5, batch D (SA-145, SA-146): renewal reminders and failed-payment follow-ups wait for review; SA-147 to SA-150: signals and ticket sorting with a review workflow.
// Pure rules first, then the real function text run on a stand-in database. Synthetic data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDb, HttpsError, FieldValue, Timestamp } from './fakedb.mjs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8').replace(/\r/g, '');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const A = new Function(pure('automation rules') + '\nreturn { aqMode, aqDays, aqRenewalsOn, aqFollowUp, aqRenewal, aqStale, aqDecide };')();
const S = new Function(pure('signal rules') + '\nreturn { sgSchool, sgAccount, sgReview, sgRank, sgSummary, sgTriageCheck, sgAccuracy, sgLevel };')();
const DAY = 86400000; const NOW = Date.parse('2026-12-06T10:00:00Z');

test('SA-146: a failed payment on an unpaid invoice gets a notice, then every 3 days, at most 3 times, never when paid or when the failure is over 14 days old', () => {
  const inv = { amount: 1000, amountPaid: 200, dueOn: '2026-12-10' }; const f = (o) => A.aqFollowUp({ invoice: inv, latestFailedMs: NOW - DAY, seen: { n: 0, last: 0 }, nowMs: NOW, invoiceId: 'INV-1', ...o });
  const first = f({}); assert.deepEqual([first.kind, first.n, first.balance, first.id, first.noticeKind], ['followup', 1, 800, 'FU_INV-1_1', 'payment']); assert.match(first.title, /did not go through/); assert.match(first.body, /Rs 800 \(due 2026-12-10\)/);
  assert.match(f({ seen: { n: 2, last: NOW - 4 * DAY } }).title, /^Final reminder/); assert.equal(f({ seen: { n: 3, last: 0 } }), null, 'at most three'); assert.equal(f({ seen: { n: 1, last: NOW - 2 * DAY } }), null, 'not before 3 days have passed'); assert.equal(f({ seen: { n: 1, last: NOW - 3 * DAY } }).n, 2);
  assert.equal(f({ latestFailedMs: NOW - 15 * DAY }), null); assert.equal(f({ latestFailedMs: 0 }), null); assert.equal(f({ invoice: { amount: 500, amountPaid: 500 } }), null, 'paid in full');
});
test('SA-145: a school that renews by hand is reminded when its renewal is within the chosen days; schools on automatic billing, trials and bad dates are not', () => {
  const b = { status: 'active', renewsOn: '2026-12-10', monthlyPrice: 1500 }; const r = (o, days = 7) => A.aqRenewal({ billing: { ...b, ...o }, day: '2026-12-06', daysAhead: days });
  const x = r({}); assert.deepEqual([x.kind, x.left, x.id, x.balance, x.noticeKind], ['renewal', 4, 'RN_2026-12-10', 1500, 'renewal']); assert.match(x.body, /in 4 days.*Rs 1500/); assert.match(r({ renewsOn: '2026-12-06' }).body, /\(today\)/); assert.match(r({ renewsOn: '2026-12-07' }).body, /in 1 day\b/);
  assert.equal(r({ autoBilling: true }), null, 'its invoice is made automatically'); assert.equal(r({ status: 'trial' }), null); assert.equal(r({ status: 'suspended' }), null); assert.equal(r({ renewsOn: '2026-12-05' }), null, 'already past'); assert.equal(r({ renewsOn: '2026-12-14' }), null, 'more than 7 days away'); assert.equal(r({ renewsOn: '2026-12-14' }, 10).left, 8);
  assert.equal(r({ renewsOn: 'soon' }), null); assert.equal(r({ renewsOn: undefined }), null); assert.equal(A.aqRenewal({ billing: null, day: '2026-12-06', daysAhead: 7 }), null);
});
test('SA-146: review first is the default, the reminder days stay between 1 and 30, and a notice can be decided once only', () => {
  assert.equal(A.aqMode({}), 'review'); assert.equal(A.aqMode(null), 'review'); assert.equal(A.aqMode({ followUpMode: 'auto' }), 'auto'); assert.equal(A.aqMode({ followUpMode: 'whatever' }), 'review');
  assert.deepEqual([A.aqDays({}), A.aqDays({ renewalDays: 0 }), A.aqDays({ renewalDays: 31 }), A.aqDays({ renewalDays: 10 })], [7, 7, 7, 10]); assert.equal(A.aqRenewalsOn({}), true); assert.equal(A.aqRenewalsOn({ renewals: false }), false);
  assert.equal(A.aqDecide({ state: 'pending' }, 'send').ok, true); assert.equal(A.aqDecide({ state: 'sent' }, 'send').ok, false); assert.equal(A.aqDecide({ state: 'pending' }, 'delete').ok, false); assert.equal(A.aqDecide(null, 'send').ok, false);
  assert.equal(A.aqStale({ state: 'pending', kind: 'renewal', renewsOn: '2026-12-05', createdMs: NOW }, '2026-12-06', NOW), true); assert.equal(A.aqStale({ state: 'pending', kind: 'followup', createdMs: NOW - 15 * DAY }, '2026-12-06', NOW), true); assert.equal(A.aqStale({ state: 'pending', kind: 'followup', createdMs: NOW - DAY }, '2026-12-06', NOW), false); assert.equal(A.aqStale({ state: 'sent', kind: 'renewal', renewsOn: '2020-01-01', createdMs: 0 }, '2026-12-06', NOW), false);
});

// ---- the real function text on a stand-in database ----
const LOG = { warn: (...a) => console.error('WARN', ...a), error: (...a) => console.error('ERR', ...a) };
const rpPool = src.slice(src.indexOf('async function rpPool'), src.indexOf('async function rpRead'));
const autoCode = src.slice(src.indexOf('// ---- Automatic notices with a review step'), src.indexOf('// ---- Signals with a review workflow')).replace(/\/\/ --- automation rules begin[\s\S]*?\/\/ --- automation rules end ---/, '');
const at = (ms) => ({ toMillis: () => ms });
function autoWorld() {
  const seed = { 'platformAdmins/boss': { active: true }, 'platformStaff/staff-sup1': { status: 'active', perms: { support: true } },
    'schools/s1': { name: 'Alpha' }, 'schools/s1/billing/main': { status: 'active', renewsOn: '2026-12-10', monthlyPrice: 1000 }, 'schools/s2': { name: 'Beta' }, 'schools/s2/billing/main': { status: 'active', renewsOn: '2026-12-10', autoBilling: true, monthlyPrice: 500 },
    'schools/s3': { name: 'Gamma' }, 'schools/s3/billing/main': { status: 'active', renewsOn: '2027-03-01', monthlyPrice: 800 }, 'schools/s3/invoices/INV1': { status: 'overdue', amount: 1000, amountPaid: 0, dueOn: '2026-11-30' }, 'schools/s3/invoices/INV1/payments/p1': { status: 'failed', at: at(NOW - DAY) },
    'invites/i1': { schoolId: 's3', role: 'owner', email: 'owner@gamma.test' } };
  const w = makeDb(seed); const audits = []; const emails = []; const ex = {}; let clock = NOW;
  const run = new Function('exports', 'onCall', 'HttpsError', 'db', 'text', 'adminAudit', 'Timestamp', 'FieldValue', 'billIstDay', 'logger', 'requirePlatformAdmin', 'sendEmail', 'rpPool', 'rpMs', 'newEventId', pure('automation rules') + autoCode + '\nreturn { followUpRun, aqRun, aqCollect, exports };');
  const requirePlatformAdmin = async (request) => { if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); if (!(await w.db.doc('platformAdmins/' + request.auth.uid).get()).exists) throw new HttpsError('permission-denied', 'Only a platform administrator.'); return { uid: request.auth.uid, email: request.auth.uid + '@example.com' }; };
  const api = run(ex, (o, f) => f, HttpsError, w.db, (v, m) => (typeof v === 'string' ? v.trim().slice(0, m) : ''), async (uid, email, action, tenant, reason, detail) => { audits.push({ action, detail }); }, Timestamp, FieldValue, () => '2026-12-06', LOG, requirePlatformAdmin,
    async (m) => { emails.push(m); return { ok: true }; }, new Function('logger', rpPool + '\nreturn rpPool;')(LOG), null, (p) => p);
  return { ...w, audits, emails, ex, api };
}
const as = (uid, data) => ({ auth: uid ? { uid } : undefined, data });
const code2 = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || e.message; } };
const queue = (w) => [...w.store.entries()].filter(([k]) => k.startsWith('platformAutomationQueue/')).map(([k, v]) => ({ id: k.split('/')[1], ...v }));
const real = Date.now();

test('SA-146: the morning run with the default "review first" only fills the queue: nothing is sent to any school, and a second run adds nothing', async () => {
  const w = autoWorld(); const r = await w.api.followUpRun(); assert.deepEqual([r.mode, r.queued, r.sent], ['review', 2, 0]); const q = queue(w); assert.deepEqual(q.map((x) => x.kind).sort(), ['followup', 'renewal']); assert.ok(q.every((x) => x.state === 'pending'));
  assert.equal([...w.store.keys()].filter((k) => k.startsWith('platformMessages/') || k.includes('/platformInbox/')).length, 0, 'nothing reached a school'); assert.equal(w.emails.length, 0);
  const ren = q.find((x) => x.kind === 'renewal'); assert.deepEqual([ren.schoolId, ren.renewsOn, ren.id], ['s1', '2026-12-10', 'RN_2026-12-10_s1']); assert.equal(q.find((x) => x.kind === 'followup').id, 'FU_INV1_1_s3');
  const again = await w.api.followUpRun(); assert.equal(again.queued, 0); assert.equal(queue(w).length, 2); assert.equal(w.store.get('platformJobs/followupsRun').queued, 0);
});
test('SA-146: a dry run shows what would be made without writing anything, and marks what is already waiting', async () => {
  const w = autoWorld(); const d = await w.ex.adminAutomation(as('boss', { preview: true })); assert.equal(d.preview.length, 2); assert.ok(d.preview.every((p) => p.alreadyQueued === false)); assert.equal(queue(w).length, 0, 'a dry run writes nothing');
  await w.api.followUpRun(); const d2 = await w.ex.adminAutomation(as('boss', { preview: true })); assert.ok(d2.preview.every((p) => p.alreadyQueued === true)); assert.equal(d2.pending, 2); assert.equal(d2.mode, 'review'); assert.equal(d2.lastRun.queued, 2);
});
test('SA-145, SA-146: sending a waiting notice puts it in the school inbox, emails the owner, marks it sent once, and a repeat does nothing', async () => {
  const w = autoWorld(); await w.api.followUpRun(); const q = queue(w); const fu = q.find((x) => x.kind === 'followup'); const rn = q.find((x) => x.kind === 'renewal');
  const r = await w.ex.adminAutomationSet(as('boss', { kind: 'decide', ids: [fu.id, rn.id], decision: 'send' })); assert.deepEqual([r.sent, r.emailed, r.skipped, r.expired, r.failed], [2, 1, 0, 0, 0], 'only the school with an owner invite is emailed');
  const msgs = [...w.store.entries()].filter(([k]) => k.startsWith('platformMessages/')).map(([, v]) => v); assert.deepEqual(msgs.map((m) => [m.kind, m.recipients[0]]).sort(), [['payment', 's3'], ['renewal', 's1']]); assert.equal([...w.store.keys()].filter((k) => k.includes('/platformInbox/')).length, 2);
  assert.deepEqual(w.emails.map((e) => e.to), ['owner@gamma.test']); assert.equal(w.store.get('platformAutomationQueue/' + fu.id).state, 'sent'); assert.equal(w.store.get('platformAutomationQueue/' + fu.id).decidedByEmail, 'boss@example.com'); assert.deepEqual(w.store.get('platformJobs/followups').items.s3_INV1.n, 1);
  const again = await w.ex.adminAutomationSet(as('boss', { kind: 'decide', ids: [fu.id], decision: 'send' })); assert.deepEqual([again.sent, again.failed], [0, 1]); assert.equal([...w.store.keys()].filter((k) => k.startsWith('platformMessages/')).length, 2, 'no second message');
  assert.equal(w.audits.at(-1).action, 'automation-notices-sent'); const next = await w.api.followUpRun(); assert.equal(next.queued, 0, 'the next follow-up waits for the 3-day gap');
});
test('SA-146: skipping sends nothing but counts as handled, so the next follow-up is proposed only after the gap', async () => {
  const w = autoWorld(); await w.api.followUpRun(); const fu = queue(w).find((x) => x.kind === 'followup'); const r = await w.ex.adminAutomationSet(as('boss', { kind: 'decide', ids: [fu.id], decision: 'skip' })); assert.deepEqual([r.skipped, r.sent], [1, 0]);
  assert.equal([...w.store.keys()].filter((k) => k.startsWith('platformMessages/')).length, 0); assert.equal(w.store.get('platformAutomationQueue/' + fu.id).state, 'skipped'); assert.equal(w.store.get('platformJobs/followups').items.s3_INV1.n, 1); assert.equal((await w.api.followUpRun()).queued, 0); assert.equal(w.audits.at(-1).action, 'automation-notices-skipped');
});
test('SA-146: a notice that is no longer needed is not sent: the invoice was paid, the renewal date passed, or it waited too long', async () => {
  const w = autoWorld(); await w.api.followUpRun(); const q = queue(w); const fu = q.find((x) => x.kind === 'followup'); const rn = q.find((x) => x.kind === 'renewal'); w.store.set('schools/s3/invoices/INV1', { status: 'paid', amount: 1000, amountPaid: 1000 });
  let r = await w.ex.adminAutomationSet(as('boss', { kind: 'decide', ids: [fu.id], decision: 'send' })); assert.deepEqual([r.sent, r.expired], [0, 1]); assert.equal(w.store.get('platformAutomationQueue/' + fu.id).state, 'expired');
  w.store.get('schools/s1/billing/main').autoBilling = true; r = await w.ex.adminAutomationSet(as('boss', { kind: 'decide', ids: [rn.id], decision: 'send' })); assert.deepEqual([r.sent, r.expired], [0, 1], 'it moved to automatic billing meanwhile');
  const old = autoWorld(); await old.api.followUpRun(); const o = queue(old).find((x) => x.kind === 'renewal'); old.store.get('platformAutomationQueue/' + o.id).renewsOn = '2026-12-01'; r = await old.ex.adminAutomationSet(as('boss', { kind: 'decide', ids: [o.id], decision: 'send' })); assert.equal(r.expired, 1); assert.equal([...old.store.keys()].filter((k) => k.startsWith('platformMessages/')).length, 0);
  const late = autoWorld(); await late.api.followUpRun(); const l = queue(late).find((x) => x.kind === 'followup'); late.store.get('platformAutomationQueue/' + l.id).createdMs = real - 20 * DAY; await late.api.followUpRun(); assert.equal(late.store.get('platformAutomationQueue/' + l.id).state, 'expired', 'the morning run clears old waiting notices');
});
test('SA-146: with "send automatically" the morning run sends at once and records every notice as sent automatically; the settings are checked and audited', async () => {
  const w = autoWorld(); assert.equal(await code2(w.ex.adminAutomationSet(as('boss', { kind: 'settings', followUpMode: 'sometimes', renewalDays: 7 }))), 'invalid-argument'); assert.equal(await code2(w.ex.adminAutomationSet(as('boss', { kind: 'settings', followUpMode: 'auto', renewalDays: 99 }))), 'invalid-argument');
  await w.ex.adminAutomationSet(as('boss', { kind: 'settings', followUpMode: 'auto', renewals: false, renewalDays: 5 })); assert.equal(w.audits.at(-1).action, 'automation-settings'); assert.deepEqual([w.store.get('platformConfig/automation').followUpMode, w.store.get('platformConfig/automation').renewals], ['auto', false]);
  const r = await w.api.followUpRun(); assert.deepEqual([r.mode, r.sent, r.queued], ['auto', 1, 0], 'renewal reminders are switched off, so only the follow-up goes'); const q = queue(w); assert.equal(q.length, 1); assert.deepEqual([q[0].state, q[0].autoSent, q[0].decidedByEmail, q[0].emailed], ['sent', true, 'automatic', true]);
  const w2 = autoWorld(); w2.store.set('platformConfig/automation', { followUpMode: 'auto' }); const forced = await w2.ex.adminAutomationSet(as('boss', { kind: 'runNow', queueOnly: true })); assert.deepEqual([forced.sent, forced.queued], [0, 2], '"Look for notices now" only ever queues');
});
test('SA-145, SA-146: only the super admin reaches the automation functions, and none of them takes a reason box', async () => {
  const w = autoWorld(); for (const [f, d] of [['adminAutomation', {}], ['adminAutomationSet', { kind: 'runNow' }]]) { assert.equal(await code2(w.ex[f](as('staff-sup1', d))), 'permission-denied', f); assert.equal(await code2(w.ex[f](as(null, d))), 'unauthenticated', f); }
  assert.equal(await code2(w.ex.adminAutomationSet(as('boss', { kind: 'nonsense' }))), 'invalid-argument'); assert.equal(await code2(w.ex.adminAutomationSet(as('boss', { kind: 'decide', ids: [], decision: 'send' }))), 'invalid-argument'); assert.doesNotMatch(autoCode, /d\.reason|data\.reason/);
  assert.match(src, /exports\.paymentFollowUp = onSchedule\(\{ schedule: '0 10 \* \* \*'[^\n]*await followUpRun\(\)/); assert.match(src, /exports\.runFollowUpNow = onCall\([^\n]*requireAdmin\(request\); return followUpRun\(\)/);
});

// ---- signals and ticket sorting ----
test('SA-148: usage anomalies on a school: the limit, storage, a mismatch, no students and a stale usage record, each with its level', () => {
  const base = { id: 'a', name: 'A', status: 'active', plan: 'standard', studentLimit: 100, storageMb: 500, storageCheckedMb: 100, students: 50, studentsKnown: true, reportedMb: 100, usageUpdatedMs: NOW - DAY, overdue: 0, openTickets: 0 }; const an = (o) => S.sgSchool({ ...base, ...o }, NOW).filter((s) => s.kind === 'anomaly').map((s) => s.rule + ':' + s.level);
  assert.deepEqual(an({}), []); assert.deepEqual(an({ students: 100 }), ['student-limit:bad']); assert.deepEqual(an({ students: 90 }), ['student-limit:warn']); assert.deepEqual(an({ reportedMb: 500, storageCheckedMb: 500 }), ['storage-limit:bad']); assert.deepEqual(an({ reportedMb: 460, storageCheckedMb: 460 }), ['storage-limit:warn']);
  assert.deepEqual(an({ reportedMb: 100, storageCheckedMb: 150 }), ['storage-mismatch:warn']); assert.deepEqual(an({ students: 0 }), ['no-students:warn']); assert.deepEqual(an({ students: 0, plan: 'trial' }), []); assert.deepEqual(an({ usageUpdatedMs: NOW - 20 * DAY }), ['usage-stale:warn']); assert.deepEqual(an({ usageUpdatedMs: 0 }), []);
});
test('SA-149: churn risk on a school adds up: suspended, overdue, trial ending, quiet and many open tickets, and the level follows the score', () => {
  const base = { id: 'a', name: 'A', status: 'active', plan: 'standard', students: 5, studentsKnown: true, usageUpdatedMs: NOW - DAY, overdue: 0, openTickets: 0 }; const pts = (o) => S.sgSchool({ ...base, ...o }, NOW).filter((s) => s.kind === 'risk').map((s) => s.rule + ':' + s.points);
  assert.deepEqual(pts({}), []); assert.deepEqual(pts({ status: 'suspended' }), ['suspended:3']); assert.deepEqual(pts({ overdue: 2 }), ['overdue:2']); assert.deepEqual(pts({ status: 'trial', plan: 'trial', trialEndsMs: NOW - 3 * DAY }), ['trial:3']); assert.deepEqual(pts({ status: 'trial', plan: 'trial', trialEndsMs: NOW + 3 * DAY }), ['trial:2']); assert.deepEqual(pts({ status: 'trial', plan: 'trial', trialEndsMs: NOW + 30 * DAY }), []);
  assert.deepEqual(pts({ usageUpdatedMs: NOW - 20 * DAY }), ['quiet:2']); assert.deepEqual(pts({ openTickets: 3 }), ['tickets:1']); assert.deepEqual([S.sgLevel(0), S.sgLevel(1), S.sgLevel(3), S.sgLevel(5)], ['None', 'Low', 'Medium', 'High']);
});
test('SA-148, SA-149: tuition and coaching accounts are judged from their insight row: limits, waiting fee receipts, no attendance, quiet or never signed in, and a stalled setup', () => {
  const base = { status: 'active', students: 12, studentLimit: 50, studentsLevel: 'ok', paymentsPending30: 0, usesAttendance: true, retention: 'active', stage: 4, stageLabel: 'Recorded a fee payment', createdMs: NOW - 40 * DAY }; const f = (o) => S.sgAccount({ ...base, ...o }, NOW).map((s) => s.kind[0] + ':' + s.rule + ':' + (s.level || s.points));
  assert.deepEqual(f({}), []); assert.deepEqual(f({ studentsLevel: 'full', students: 50 }), ['a:student-limit:bad']); assert.deepEqual(f({ studentsLevel: 'near', students: 45 }), ['a:student-limit:warn']); assert.deepEqual(f({ paymentsPending30: 12 }), ['a:fees-pending:warn']); assert.deepEqual(f({ usesAttendance: false }), ['a:no-attendance:warn']); assert.deepEqual(f({ usesAttendance: false, createdMs: NOW - 5 * DAY }), []);
  assert.deepEqual(f({ retention: 'quiet30' }), ['r:quiet:1']); assert.deepEqual(f({ retention: 'quiet60' }), ['r:quiet:2']); assert.deepEqual(f({ retention: 'quiet90' }), ['r:quiet:3']); assert.deepEqual(f({ retention: 'never' }), ['r:quiet:2']); assert.deepEqual(f({ retention: 'never', createdMs: NOW - 2 * DAY }), []); assert.deepEqual(f({ stage: 1, stageLabel: 'Created a batch' }), ['r:setup:2']); assert.deepEqual(f({ status: 'suspended' }), ['r:suspended:3']);
});
test('SA-149, SA-150: a dismissed signal is hidden and not counted for 30 days, then returns; reviewed and acted-on signals stay visible; accounts are ranked by what is not hidden', () => {
  assert.deepEqual(S.sgReview(null, NOW), { status: 'open', note: '', hidden: false }); assert.equal(S.sgReview({ status: 'dismissed', note: 'known', atMs: NOW - 29 * DAY, byEmail: 'a@x' }, NOW).hidden, true); assert.equal(S.sgReview({ status: 'dismissed', atMs: NOW - 31 * DAY }, NOW).hidden, false); assert.equal(S.sgReview({ status: 'acknowledged', atMs: NOW }, NOW).hidden, false); assert.equal(S.sgReview({ status: 'junk' }, NOW).status, 'open');
  const accounts = [{ tenantId: 'a', name: 'Alpha', family: 'school', signals: [{ kind: 'risk', rule: 'overdue', level: '', points: 2, text: 'o' }, { kind: 'risk', rule: 'quiet', level: '', points: 2, text: 'q' }] }, { tenantId: 'b', name: 'Beta', family: 'tuition', signals: [{ kind: 'risk', rule: 'suspended', level: '', points: 3, text: 's' }] }, { tenantId: 'c', name: 'Gamma', family: 'coaching', signals: [{ kind: 'anomaly', rule: 'student-limit', level: 'bad', points: 0, text: 'l' }] }];
  let rows = S.sgRank(accounts, {}, NOW); assert.deepEqual(rows.map((r) => [r.name, r.score, r.level]), [['Alpha', 4, 'Medium'], ['Beta', 3, 'Medium'], ['Gamma', 0, 'None']]); assert.equal(rows[0].risks[0].key, 'a__overdue');
  rows = S.sgRank(accounts, { a__overdue: { status: 'dismissed', atMs: NOW - DAY } }, NOW); assert.deepEqual(rows.map((r) => [r.name, r.score]), [['Beta', 3], ['Alpha', 2], ['Gamma', 0]], 'the dismissed overdue no longer counts'); assert.equal(rows[1].risks[0].review.hidden, true);
});
test('SA-150: the health summary says how many accounts were checked, who is most at risk, one anomaly, money owing, and how many signals nobody has reviewed', () => {
  const accounts = [{ tenantId: 'a', name: 'Alpha', family: 'school', signals: [{ kind: 'risk', rule: 'overdue', level: '', points: 3, text: 'o' }, { kind: 'anomaly', rule: 'student-limit', level: 'bad', points: 0, text: 'At the student limit (100 of 100)' }] }, { tenantId: 'b', name: 'Beta', family: 'tuition', signals: [] }];
  const lines = S.sgSummary(S.sgRank(accounts, { a__overdue: { status: 'acknowledged', atMs: NOW } }, NOW), { active: 2, trial: 0, inactive: 0, owing: 800 }); assert.equal(lines[0], '2 accounts were checked: 2 active.'); assert.equal(lines[1], '1 account(s) show churn signals; the most at risk are Alpha (Medium).'); assert.equal(lines[2], '1 account(s) have a usage anomaly, for example Alpha: At the student limit (100 of 100).'); assert.equal(lines[3], 'Money owing across schools: Rs 800.'); assert.equal(lines[4], '1 signal(s) have not been reviewed yet.');
  assert.deepEqual(S.sgSummary([], {}), ['0 accounts were checked: 0 active.', 'No account shows a churn signal today.', 'No usage anomalies found.', 'Every signal has been reviewed.']);
});
test('SA-147: a ticket sorting answer needs a known category and priority, and the accuracy is the share of checked suggestions confirmed unchanged', () => {
  assert.deepEqual(S.sgTriageCheck({ category: 'billing', priority: 'high', note: ' x ' }), { ok: true, clean: { category: 'billing', priority: 'high', note: 'x' } }); assert.equal(S.sgTriageCheck({ category: 'cooking', priority: 'high' }).ok, false); assert.equal(S.sgTriageCheck({ category: 'billing', priority: 'extreme' }).ok, false);
  const r = (sc, sp, fc, fp) => ({ suggested: { category: sc, priority: sp }, final: { category: fc, priority: fp } }); assert.deepEqual(S.sgAccuracy([r('billing', 'high', 'billing', 'high'), r('billing', 'high', 'data', 'high'), r('other', 'low', 'other', 'low'), { suggested: null, final: { category: 'other', priority: 'low' } }]), { reviewed: 3, agreed: 2, pct: 67 }); assert.deepEqual(S.sgAccuracy([]), { reviewed: 0, agreed: 0, pct: null });
});

const insightCode = pure('insight rules'); const instRow = src.slice(src.indexOf('const instRow ='), src.indexOf('// --- directory rules begin')); const insCounts = src.slice(src.indexOf('async function insightCounts'), src.indexOf('exports.adminInstitutionInsights'));
const sigCode = src.slice(src.indexOf('async function sgBuild'), src.indexOf('// --- invoice pdf begin'));
function sigWorld() {
  const ts = (ms) => ({ toMillis: () => ms }); const seed = { 'platformAdmins/boss': { active: true },
    'schools/s1': { name: 'Alpha School' }, 'schools/s1/billing/main': { status: 'active', plan: 'standard', studentLimit: 100, storageMb: 500 }, 'schools/s1/usage/main': { students: 100, storageMb: 100, updatedAt: ts(NOW - 2 * DAY) }, 'schools/s1/invoices/I1': { status: 'overdue', amount: 1000, amountPaid: 200 },
    'schools/old': { name: 'Archived', archived: true }, 'supportTickets/tick-001': { schoolId: 's1', status: 'open', subject: 'Printer', priority: 'high' }, 'supportTickets/tick-002': { schoolId: 's1', status: 'closed' },
    'institutions/i1': { name: 'Quiet Tuition', type: 'tuition', status: 'active', planId: 'free', createdAt: ts(NOW - 100 * DAY), lastSeenAt: ts(NOW - 95 * DAY), usage: { activeStudents: 3 }, limits: { activeStudents: 50 } },
    'institutions/i2': { name: 'Busy Coaching', type: 'coaching', status: 'active', planId: 'free', createdAt: ts(NOW - 100 * DAY), lastSeenAt: ts(NOW - DAY), usage: { activeStudents: 48 }, limits: { activeStudents: 50 } }, 'institutions/i2/students/S1': { status: 'active' }, 'institutions/i2/batches/B1': { status: 'active' } };
  const w = makeDb(seed); const audits = []; const ex = {};
  const requirePlatformAdmin = async (request) => { if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); if (!(await w.db.doc('platformAdmins/' + request.auth.uid).get()).exists) throw new HttpsError('permission-denied', 'x'); return { uid: request.auth.uid, email: request.auth.uid + '@example.com' }; };
  const secret = { v: null };
  const api = new Function('exports', 'onCall', 'HttpsError', 'db', 'text', 'adminAudit', 'logger', 'requirePlatformAdmin', 'rpPool', 'rpMs', 'rpOwing', 'rpN', 'billIstDay', 'getSecret', insightCode + '\n' + instRow + '\n' + insCounts + '\n' + pure('signal rules') + '\n' + sigCode + '\nreturn exports;')(
    ex, (o, f) => f, HttpsError, w.db, (v, m) => (typeof v === 'string' ? v.trim().slice(0, m) : ''), async (uid, email, action, tenant, reason, detail) => { audits.push({ action, tenant, detail }); }, LOG, requirePlatformAdmin, new Function('logger', rpPool + '\nreturn rpPool;')(LOG), (v) => (v && v.toMillis ? v.toMillis() : 0),
    (i) => (i.status === 'paid' ? 0 : Math.max(0, (Number(i.amount) || 0) - (Number(i.amountPaid) || 0))), (v) => (Number.isFinite(Number(v)) ? Number(v) : 0), () => '2026-12-06', async () => secret.v);
  return { ...w, audits, ex: api, secret };
}
test('SA-148 to SA-150: the signals are worked out on the server for schools and for tuition and coaching accounts, ranked, summarised, and reviews change what counts', async () => {
  const realNow = Date.now; Date.now = () => NOW; try {
    const w = sigWorld(); const d = await w.ex.adminSignals(as('boss', {})); const by = Object.fromEntries(d.rows.map((r) => [r.name, r]));
    assert.deepEqual(d.rows.map((r) => r.name).sort(), ['Alpha School', 'Busy Coaching', 'Quiet Tuition'], 'archived schools are left out'); assert.ok(by['Alpha School'].anomalies.some((s) => s.rule === 'student-limit' && s.level === 'bad')); assert.ok(by['Alpha School'].risks.some((s) => s.rule === 'overdue')); assert.ok(by['Quiet Tuition'].risks.some((s) => s.rule === 'quiet' && s.points === 3));
    assert.ok(by['Busy Coaching'].anomalies.some((s) => s.rule === 'student-limit' && s.level === 'warn')); assert.equal(by['Quiet Tuition'].family, 'tuition'); assert.equal(d.rows[0].name, 'Quiet Tuition', 'the highest risk is first'); assert.ok(d.summary.length >= 4); assert.equal(d.summary[0].startsWith('3 accounts were checked'), true); assert.equal(d.truncated, false);
    const key = 'i1__quiet'; assert.deepEqual(await w.ex.adminSignalReview(as('boss', { key, status: 'dismissed', note: 'On holiday' })), { ok: true, status: 'dismissed', atMs: NOW }); assert.equal(w.audits.at(-1).action, 'signal-reviewed'); assert.equal(w.store.get('platformSignalReviews/' + key).note, 'On holiday');
    const d2 = await w.ex.adminSignals(as('boss', {})); const q = d2.rows.find((r) => r.name === 'Quiet Tuition'); assert.equal(q.score, 2, 'the dismissed quiet risk (3) no longer counts; the stalled setup (2) still does'); assert.equal(q.risks[0].review.status, 'dismissed'); assert.equal(q.risks[0].review.note, 'On holiday');
    await w.ex.adminSignalReview(as('boss', { key, status: 'open' })); assert.equal((await w.ex.adminSignals(as('boss', {}))).rows[0].name, 'Quiet Tuition');
    for (const bad of [{ key: 'nope', status: 'dismissed' }, { key: 'i1__quiet', status: 'deleted' }, { key: '../x__quiet', status: 'open' }]) assert.equal(await code2(w.ex.adminSignalReview(as('boss', bad))), 'invalid-argument', JSON.stringify(bad));
    for (const f of ['adminSignals', 'adminSignalReview', 'adminTriageList', 'adminTriageReview']) assert.equal(await code2(w.ex[f](as('nobody', { key: 'i1__quiet', status: 'open' }))), 'permission-denied', f);
  } finally { Date.now = realNow; }
});
test('SA-147: the ticket list shows each suggestion with how it was made, your confirmation or correction is saved without changing the ticket, and the accuracy follows', async () => {
  const w = sigWorld(); w.store.set('platformJobs/triage', { items: { 'tick-001': { category: 'technical', priority: 'high', by: 'rules' } } });
  let d = await w.ex.adminTriageList(as('boss', {})); assert.deepEqual(d.items.map((t) => [t.id, t.suggested && t.suggested.category, t.review]), [['tick-001', 'technical', null]]); assert.equal(d.aiConfigured, false); assert.deepEqual(d.accuracy, { reviewed: 0, agreed: 0, pct: null });
  await w.ex.adminTriageReview(as('boss', { ticketId: 'tick-001', category: 'technical', priority: 'high' })); assert.equal(w.audits.at(-1).detail.agreed, true); d = await w.ex.adminTriageList(as('boss', {})); assert.equal(d.items[0].review.byEmail, 'boss@example.com'); assert.deepEqual(d.accuracy, { reviewed: 1, agreed: 1, pct: 100 });
  await w.ex.adminTriageReview(as('boss', { ticketId: 'tick-001', category: 'data', priority: 'low', note: 'Actually a data fix' })); assert.equal(w.audits.at(-1).detail.agreed, false); assert.deepEqual((await w.ex.adminTriageList(as('boss', {}))).accuracy, { reviewed: 1, agreed: 0, pct: 0 }); assert.equal(w.store.get('supportTickets/tick-001').subject, 'Printer', 'the ticket itself is never changed'); assert.equal(w.store.get('supportTickets/tick-001').priority, 'high');
  w.secret.v = 'a-key'; assert.equal((await w.ex.adminTriageList(as('boss', {}))).aiConfigured, true); assert.doesNotMatch(JSON.stringify(await w.ex.adminTriageList(as('boss', {}))), /a-key/);
  for (const bad of [{ ticketId: 'zz', category: 'data', priority: 'low' }, { ticketId: 'tick-001', category: 'x', priority: 'low' }, { ticketId: 'missing1', category: 'data', priority: 'low' }]) assert.ok(['invalid-argument', 'not-found'].includes(await code2(w.ex.adminTriageReview(as('boss', bad)))), JSON.stringify(bad));
});
test('the signal functions are read-only apart from reviews, never take a reason box, never read student or family records, and every one checks who is calling', () => {
  assert.doesNotMatch(sigCode, /d\.reason|data\.reason/); const b = sigCode.slice(sigCode.indexOf('async function sgBuild'), sigCode.indexOf('exports.adminSignals = ')); assert.doesNotMatch(b, /\.(update|delete|add|create)\(|\)\.set\(/); assert.doesNotMatch(b, /\/students|\/members|healthRecords/);
  assert.equal((sigCode.match(/requirePlatformAdmin\(request\)/g) || []).length, 4, 'adminSignals, adminSignalReview, adminTriageList and adminTriageReview each check the caller'); assert.match(src, /classifyTicket|triageOpenTickets/);
});
