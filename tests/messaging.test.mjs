// Mark 5, batch C3 (SA-286 to SA-290): messaging bills, retry queue, notice choices and consent, delivery figures. Pure rules first, then checks on the server functions. Synthetic data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const Q = new Function(pure('messaging rules') + '\nreturn { mqCostCheck, mqCostSummary, mqPrefCheck, mqSkip, mqRetryQueue, mqAnalytics };')();
const H = 3600000; const NOW = Date.UTC(2026, 11, 6, 12, 0);

test('SA-286: a bill needs a kind, a sender, a real past date, whole rupees and how many messages it covers', () => {
  const ok = { channel: 'sms', provider: 'ExampleSMS', date: '2026-12-01', amount: '500', messages: '1000', note: 'pack' };
  assert.deepEqual(Q.mqCostCheck(ok, '2026-12-06'), { ok: true, clean: { channel: 'sms', provider: 'ExampleSMS', date: '2026-12-01', month: '2026-12', amount: 500, messages: 1000, note: 'pack' } });
  for (const bad of [{ channel: 'pigeon' }, { provider: 'x' }, { date: '2026-02-30' }, { date: '2026-12-07' }, { amount: 0 }, { amount: 1.5 }, { messages: 0 }, { messages: '' }]) assert.equal(Q.mqCostCheck({ ...ok, ...bad }, '2026-12-06').ok, false);
});
test('SA-286: spend and cost per message are worked out per kind, voided bills are left out, and in-app messages are counted by month', () => {
  const costs = [{ channel: 'sms', amount: 500, messages: 1000, month: '2026-12' }, { channel: 'sms', amount: 300, messages: 500, month: '2026-11' }, { channel: 'email', amount: 100, messages: 400, month: '2026-12' }, { channel: 'sms', amount: 9999, messages: 1, month: '2026-12', voided: true }];
  const s = Q.mqCostSummary(costs, ['2026-11', '2026-12'], { '2026-12': 7 });
  assert.equal(s.total, 900); assert.equal(s.bills, 3); assert.equal(s.channels.find((c) => c.key === 'sms').perMessage, 0.53); assert.equal(s.channels.find((c) => c.key === 'whatsapp').perMessage, null);
  assert.deepEqual(s.months, [{ month: '2026-11', spend: 300, inApp: 0 }, { month: '2026-12', spend: 600, inApp: 7 }]);
});
test('SA-288 and SA-289: only announcements and targeted notices can be switched off, essential notices never can, and the school and how it asked are required', () => {
  const ok = { schoolId: 'abcd', kind: 'announcement', optOut: true, how: 'phone', note: 'asked' };
  assert.equal(Q.mqPrefCheck(ok).ok, true);
  for (const k of ['renewal', 'payment', 'maintenance', 'storage']) assert.match(Q.mqPrefCheck({ ...ok, kind: k }).error, /essential/);
  for (const bad of [{ schoolId: '' }, { schoolId: 'a b' }, { kind: 'x' }, { optOut: 'yes' }, { how: 'pigeon' }]) assert.equal(Q.mqPrefCheck({ ...ok, ...bad }).ok, false);
});
test('SA-289: a switched-off school is skipped for that notice only, and essential notices go to everyone whatever is saved', () => {
  const picked = [{ schoolId: 'a' }, { schoolId: 'b' }, { schoolId: 'c' }]; const prefs = { a: ['announcement'], b: ['targeted'], c: ['announcement', 'targeted', 'renewal', 'payment'] };
  assert.deepEqual(Q.mqSkip('announcement', prefs, picked).send.map((r) => r.schoolId), ['b']); assert.deepEqual(Q.mqSkip('announcement', prefs, picked).skipped.map((r) => r.schoolId), ['a', 'c']);
  assert.deepEqual(Q.mqSkip('targeted', prefs, picked).send.map((r) => r.schoolId), ['a']);
  for (const k of ['renewal', 'payment', 'maintenance', 'storage']) assert.equal(Q.mqSkip(k, prefs, picked).send.length, 3);
  assert.equal(Q.mqSkip('announcement', {}, picked).send.length, 3); assert.equal(Q.mqSkip('announcement', null, picked).send.length, 3);
});
test('SA-287: a failure that delivered nothing is retried up to 3 times with a growing wait; part-way, empty and used-up cases wait for the owner', () => {
  const T = 'Something went wrong while sending. Nothing was marked as delivered.';
  const q = Q.mqRetryQueue([
    { id: 'S-1', status: 'failed', error: T, attempts: 0, lastTryMs: 0 }, { id: 'S-2', status: 'failed', error: T, attempts: 1, lastTryMs: NOW - 10 * 60000 }, { id: 'S-3', status: 'failed', error: T, attempts: 1, lastTryMs: NOW - 31 * 60000 },
    { id: 'S-4', status: 'failed', error: T, attempts: 3, lastTryMs: 0 }, { id: 'S-5', status: 'failed', error: 'It started sending but did not finish. Check the delivery report before sending again.', attempts: 0 },
    { id: 'S-6', status: 'failed', error: 'No school matched when the time came.', attempts: 0 }, { id: 'S-7', status: 'sent' }, { id: 'S-8', status: 'pending' }], NOW);
  const by = Object.fromEntries(q.map((x) => [x.id, x])); assert.equal(q.length, 6);
  assert.equal(by['S-1'].state, 'ready'); assert.equal(by['S-2'].state, 'waiting'); assert.equal(by['S-2'].nextMs, NOW - 10 * 60000 + 30 * 60000); assert.equal(by['S-3'].state, 'ready');
  assert.equal(by['S-4'].state, 'manual'); assert.equal(by['S-5'].state, 'manual'); assert.equal(by['S-5'].stuck, true); assert.equal(by['S-6'].state, 'manual'); assert.equal(by['S-6'].stuck, false);
});
test('SA-290: delivery and reading are counted per kind and per week, with the typical time to read, and a message nobody opened counts as delivered but not read', () => {
  const sent = [{ id: 'M1', kind: 'announcement', atMs: NOW - 2 * 86400000, recipients: ['a', 'b', 'c', 'd'] }, { id: 'M2', kind: 'payment', atMs: NOW - 9 * 86400000, recipients: ['a'] }];
  const inbox = { 'M1|a': NOW - 2 * 86400000 + 2 * H, 'M1|b': NOW - 2 * 86400000 + 4 * H, 'M1|c': 0, 'M2|a': 0 };
  const r = Q.mqAnalytics(sent, inbox, NOW);
  assert.deepEqual(r.total, { messages: 2, checked: 5, delivered: 4, read: 2, deliveredPct: 80, readPct: 50, medianHoursToRead: 3 });
  const ann = r.byKind.find((k) => k.kind === 'announcement'); assert.deepEqual([ann.delivered, ann.read, ann.deliveredPct, ann.readPct, ann.medianHoursToRead], [3, 2, 75, 67, 3]); assert.equal(r.byKind.find((k) => k.kind === 'payment').readPct, 0);
  assert.deepEqual(r.weeks, [{ weeksAgo: 1, messages: 1, delivered: 1, read: 0 }, { weeksAgo: 0, messages: 1, delivered: 3, read: 2 }]);
  const none = Q.mqAnalytics([], {}, NOW); assert.equal(none.total.deliveredPct, null); assert.equal(none.total.medianHoursToRead, null);
});

test('SA-286 to SA-290: the owner functions check the owner, never take a reason box, audit every change, and keep new code before the invoice block', () => {
  const at = src.indexOf('exports.adminMessaging = onCall'); const end = src.indexOf('// --- behaviour rules begin'); assert.ok(at > 0 && end > at);
  const code = src.slice(at, end); assert.equal((code.match(/requirePlatformAdmin\(request\)/g) || []).length, 2); assert.doesNotMatch(code, /d\.reason|data\.reason/);
  for (const a of ['messaging-cost-added', 'messaging-cost-voided', 'messaging-retry']) assert.match(code, new RegExp("adminAudit\\(uid, email, '" + a + "'")); assert.match(code, /'messaging-opt-out' : 'messaging-opt-in'/);
  assert.doesNotMatch(code, /\.delete\(\)/);
});
test('SA-289: the scheduled sender leaves out schools that switched the notice off, records how many it skipped in the audit entry, and stops cleanly when nobody is left', () => {
  const d = src.slice(src.indexOf('async function csDeliver'), src.indexOf('exports.commsSendWatch')); assert.match(d, /mqSkip\(s\.kind, await mqLoadPrefs\(/); assert.match(d, /switchedOff: split\.skipped\.length/); assert.match(d, /Every matching school has switched off/);
  assert.match(d, /for \(const r of sendTo\) tx\.set\(db\.doc\('schools\/' \+ r\.schoolId \+ '\/platformInbox\/'/);
});
test('SA-287: the retry job runs every 30 minutes, only touches failed scheduled messages, and counts the try', () => {
  const j = src.slice(src.indexOf('exports.msgRetryRun')); assert.match(j.slice(0, 120), /\*\/30 \* \* \* \*/); assert.match(j, /where\('status', '==', 'failed'\)/); assert.match(j, /state === 'ready'/); assert.match(j, /attempts: mqN\(s\.data\(\)\.attempts\) \+ 1/);
  const m = src.slice(src.indexOf("d.kind === 'retryNow'"), src.indexOf("d.kind === 'prefSet'")); assert.match(m, /d\.confirmStuck !== true/); assert.match(m, /x\.status !== 'failed'/);
});
