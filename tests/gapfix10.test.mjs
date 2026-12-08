// Gap-fix batch 10: correction reasons (037), admit-card eligibility (049), message screening (060), risk board and reviews (153), workload (080).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { correctionReason, attendancePercent, admitEligibility, screenMessage, messagesToday, inboxFilterMatch, inboxCounts, MESSAGE_DAILY_LIMIT,
  attendanceStats, marksStats, attendanceFigures, marksPercent, weakestSubject, riskSignals, riskLevel, addDaysIso, newReview, reviewLabel, reviewDue, reviewFilterMatch,
  workloadByTeacher, busiestDay, workloadLine, HEAVY_PERIODS } from '../public/gapfix10.mjs';

test('037: a reason needs at least 3 characters, is tidied and is cut at 120', () => {
  assert.deepEqual(correctionReason('  Was   ill  '), { ok: true, reason: 'Was ill' });
  for (const bad of ['', '  ', 'ab', ' a ', null, undefined]) assert.equal(correctionReason(bad).ok, false, String(bad));
  assert.equal(correctionReason('x'.repeat(500)).reason.length, 120);
});

test('049: attendance percent counts present and late, ignores leave, and is null with nothing marked', () => {
  assert.equal(attendancePercent([]), null); assert.equal(attendancePercent(undefined), null); assert.equal(attendancePercent([{ status: 'leave' }]), null);
  assert.equal(attendancePercent([{ status: 'present' }, { status: 'late' }, { status: 'absent' }, { status: 'leave' }]), 66.7);
  assert.equal(attendancePercent([{ status: 'present' }, { status: 'present' }]), 100);
});

test('049: eligibility looks at attendance and fees, and reports every reason', () => {
  const ok = admitEligibility({ percent: 80, minPercent: 75, balance: 0, maxDues: '' });
  assert.deepEqual(ok, { eligible: true, reasons: [], notes: [] });
  const low = admitEligibility({ percent: 60, minPercent: '75', balance: 0, maxDues: '' });
  assert.equal(low.eligible, false); assert.match(low.reasons[0], /Attendance 60% is below the minimum 75%/);
  const dues = admitEligibility({ percent: 90, minPercent: 75, balance: 5000, maxDues: '1000' });
  assert.equal(dues.eligible, false); assert.match(dues.reasons[0], /Fees due Rs 5000 \(allowed up to Rs 1000\)/);
  assert.equal(admitEligibility({ percent: 50, minPercent: 75, balance: 5000, maxDues: 0 }).reasons.length, 2);
  assert.equal(admitEligibility({ percent: 90, minPercent: 75, balance: 5000, maxDues: '' }).eligible, true, 'no fee limit means fees are not checked');
  assert.equal(admitEligibility({ percent: 90, minPercent: 75, balance: 1000, maxDues: 1000 }).eligible, true, 'exactly the limit is fine');
  const none = admitEligibility({ percent: null, minPercent: 75, balance: 0, maxDues: '' });
  assert.equal(none.eligible, true); assert.match(none.notes[0], /No attendance/);
  assert.equal(admitEligibility({ percent: 10, minPercent: 'abc', balance: -5, maxDues: 'x' }).eligible, true, 'unreadable limits are switched off');
});

test('060: obvious problems are flagged, ordinary messages are not', () => {
  assert.equal(screenMessage('Fees', 'Could you tell me the last date to pay the fees?').flagged, false);
  assert.equal(screenMessage('Result', 'My son is not an idiot, please check the marks').flagged, true, 'a rude word flags it for a person to read');
  assert.equal(screenMessage('Hi', 'This teacher is STUPID and useless').why, 'rude words');
  assert.match(screenMessage('Offer', 'Visit https://example.com/win now').why, /a link/); assert.match(screenMessage('Offer', 'see www.example.com').why, /a link/);
  assert.match(screenMessage('PLEASE REPLY', 'WHY IS MY CHILD NOT GETTING ANY ATTENTION FROM THE SCHOOL').why, /capitals/);
  assert.equal(screenMessage('Hello', 'Thanks').flagged, false); assert.equal(screenMessage('OK', 'PLEASE HELP').flagged, false, 'a short shout is fine');
  assert.match(screenMessage('x', 'noooooooooooo').why, /repeated/);
  assert.equal(screenMessage('Cheating', 'My child said somebody cheated in the exam').flagged, false, 'only whole words count');
  assert.equal(screenMessage(null, undefined).flagged, false);
});

test('060: the daily limit counts only today and the filters sort the inbox', () => {
  assert.equal(MESSAGE_DAILY_LIMIT, 5);
  assert.equal(messagesToday([{ createdAt: '2026-12-08' }, { createdAt: '2026-12-08' }, { createdAt: '2026-12-07' }], '2026-12-08'), 2);
  assert.equal(messagesToday(null, '2026-12-08'), 0);
  const items = [{}, { reply: 'ok' }, { mod: 'flagged' }, { mod: 'hidden' }, { mod: 'flagged', reply: 'seen' }];
  assert.deepEqual(inboxCounts(items), { all: 5, needs: 2, flagged: 2, hidden: 1 });
  assert.equal(inboxFilterMatch({ mod: 'hidden' }, 'needs'), false, 'a hidden message does not wait for a reply');
  assert.equal(inboxFilterMatch({}, 'all'), true); assert.equal(inboxFilterMatch({}, 'unknown'), true);
});

test('153: attendance and marks are grouped per student and drafts are left out', () => {
  const att = attendanceStats([{ studentId: 'a', date: '2026-11-20', status: 'present' }, { studentId: 'a', date: '2026-12-01', status: 'absent' }, { studentId: 'b', date: '2026-12-01', status: 'late' }], '2026-11-25');
  assert.deepEqual(att.get('a'), { all: 2, here: 1, early: 1, earlyHere: 1, late: 1, lateHere: 0 });
  assert.equal(att.get('b').here, 1);
  const marks = marksStats([{ studentId: 'a', subjectId: 'm', score: 20, maxMarks: 100 }, { studentId: 'a', subjectId: 'e', score: 60, maxMarks: 100 }, { studentId: 'a', subjectId: 'm', score: 90, maxMarks: 100, draft: true }]);
  assert.equal(marks.get('a').got, 80); assert.equal(marks.get('a').max, 200);
  assert.equal(marksPercent(marks.get('a')), 40); assert.equal(marksPercent(undefined), null); assert.equal(weakestSubject(marks.get('a')), 'm'); assert.equal(weakestSubject(undefined), '');
});

test('153: figures need enough data, and each signal fires at its threshold', () => {
  assert.deepEqual(attendanceFigures(undefined), { attPct: null, trend: null });
  assert.equal(attendanceFigures({ all: 4, here: 1, early: 2, earlyHere: 1, late: 2, lateHere: 0 }).attPct, null, 'fewer than 5 marks');
  const f = attendanceFigures({ all: 10, here: 6, early: 5, earlyHere: 5, late: 5, lateHere: 1 });
  assert.equal(f.attPct, 60); assert.equal(f.trend, -80);
  const money = (n) => 'Rs ' + n;
  assert.deepEqual(riskSignals({ attPct: 74.9, trend: null, marksPct: null, overdue: 0 }, money), ['attendance below 75%']);
  assert.deepEqual(riskSignals({ attPct: 75, trend: null, marksPct: null, overdue: 0 }, money), []);
  assert.deepEqual(riskSignals({ attPct: 90, trend: -20, marksPct: null, overdue: 0 }, money), ['attendance falling']);
  assert.deepEqual(riskSignals({ attPct: 60, trend: -50, marksPct: 39.9, overdue: 500 }, money), ['attendance below 75%', 'exam average below 40%', 'fees overdue Rs 500'], 'falling is not added when attendance is already low');
  assert.equal(riskLevel([]), 'None'); assert.equal(riskLevel(['a']), 'Watch'); assert.equal(riskLevel(['a', 'b']), 'HIGH');
});

test('153: reviews need a note, set a follow-up date, and show their state', () => {
  assert.equal(addDaysIso('2026-12-25', 14), '2027-01-08'); assert.equal(addDaysIso('2026-02-20', 10), '2026-03-02');
  assert.equal(newReview({ status: 'following', note: 'ab', today: '2026-12-08', by: 'o' }), null); assert.equal(newReview({ status: 'ignored', note: 'valid note', today: '2026-12-08', by: 'o' }), null);
  const open = newReview({ status: 'following', note: ' Met  the parents ', today: '2026-12-08', by: 'owner' });
  assert.deepEqual(open, { status: 'following', note: 'Met the parents', reviewedOn: '2026-12-08', by: 'owner', followUp: '2026-12-22' });
  const done = newReview({ status: 'resolved', note: 'Back in school', today: '2026-12-30', by: 'owner' });
  assert.equal('followUp' in done, false);
  assert.equal(reviewLabel(undefined, '2026-12-08', ['x']), 'Not reviewed'); assert.equal(reviewLabel(undefined, '2026-12-08', []), '-');
  assert.equal(reviewLabel(open, '2026-12-10', ['x']), 'Following until 2026-12-22'); assert.match(reviewLabel(open, '2026-12-22', ['x']), /Follow-up due/);
  assert.match(reviewLabel(done, '2027-01-02', ['x']), /still showing/); assert.equal(reviewLabel(done, '2027-01-02', []), 'Resolved 2026-12-30');
  assert.equal(reviewDue(open, '2026-12-21'), false); assert.equal(reviewDue(open, '2026-12-22'), true); assert.equal(reviewDue(done, '2030-01-01'), false); assert.equal(reviewDue(undefined, '2030-01-01'), false);
  for (const [filter, expected] of [['all', true], ['none', false], ['following', true], ['due', true], ['resolved', false]]) assert.equal(reviewFilterMatch(open, filter, '2026-12-30'), expected, filter);
  assert.equal(reviewFilterMatch(undefined, 'none', '2026-12-30'), true); assert.equal(reviewFilterMatch(done, 'resolved', '2026-12-30'), true);
});

test('080: workload counts periods, busiest day and classes per teacher, heaviest first', () => {
  const row = (teacher, day, className) => ({ id: teacher + day + className, data: { teacher, day, className } });
  const rows = workloadByTeacher([row('Rita', 'Mon', '5'), row('Rita', 'Mon', '6'), row('Rita', 'Tue', '5'), row('Amit', 'Mon', '5'), row('  ', 'Wed', '7'), row(undefined, 'Wed', '7')]);
  assert.deepEqual(rows.map(([name, e]) => name + ':' + e.periods), ['(no teacher named):2', 'Rita:3', 'Amit:1'].sort((a, b) => Number(b.split(':')[1]) - Number(a.split(':')[1]) || a.localeCompare(b)));
  const rita = rows.find(([name]) => name === 'Rita')[1];
  assert.equal(busiestDay(rita), 2); assert.equal(rita.classes.size, 2);
  assert.equal(workloadLine('Rita', rita), 'Rita - 3 periods a week, busiest day 2 periods, 2 classes');
  assert.deepEqual(workloadByTeacher([]), []); assert.deepEqual(workloadByTeacher(null), []);
  const heavy = workloadByTeacher(Array.from({ length: HEAVY_PERIODS }, (_, i) => row('Big', 'D' + (i % 5), 'C')));
  assert.match(workloadLine(...heavy[0]), /HEAVY LOAD/); assert.equal(busiestDay({ days: new Map() }), 0);
});

test('wiring: screens, rules, backup list and version tags are in place', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const js = read('../public/sign-in.mjs'); const html = read('../public/index.html'); const rules = read('../firestore.rules'); const fn = read('../functions/index.js');
  assert.ok(js.includes("from './gapfix10.mjs?v=gf10-1'"));
  for (const id of ['cards-maxdues', 'card-eligibility-class', 'cards-eligibility-list', 'inbox-filter', 'riskboard-filter']) assert.ok(html.includes('id="' + id + '"'), id);
  assert.equal((html.match(/sign-in\.mjs\?v=batch-115/g) || []).length, 2);
  assert.ok(js.includes('correctionReason(prompt(') && js.includes("'staff-attendance-correction'") && js.includes("'admit-card-override'") && js.includes("'moderate-message'") && js.includes("'risk-review'"));
  assert.ok(js.includes('screenMessage(subject, body)') && js.includes('MESSAGE_DAILY_LIMIT') && js.includes('workloadByTeacher(timetableData)') && js.includes('drawRiskBoard();'));
  assert.ok(rules.includes('match /riskReviews/{studentId}') && rules.includes('function validRiskReview'));
  assert.ok(/'reason' in request\.resource\.data && request\.resource\.data\.reason\.size\(\) >= 3/.test(rules));
  assert.ok(/BACKUP_COLLECTIONS = \[[^\]]*"riskReviews"/.test(fn) && js.includes("'riskReviews', 'questionBank'"));
});
