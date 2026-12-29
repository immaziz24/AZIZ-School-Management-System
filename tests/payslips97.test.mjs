// Batch 97: premium payslips for schools and coaching centres, automatic PDF file names, clean profile print.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inWords, fileTitle, monthLabel, schoolSlip, coachingSlip } from '../public/payslip.mjs';
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('net pay in words uses Indian numbering', () => {
  assert.equal(inWords(51215), 'Fifty One Thousand Two Hundred Fifteen Rupees Only');
  assert.equal(inWords(100000), 'One Lakh Rupees Only');
  assert.equal(inWords(12500000), 'One Crore Twenty Five Lakh Rupees Only');
  assert.equal(inWords(0), 'Zero Rupees Only');
  assert.equal(inWords(999), 'Nine Hundred Ninety Nine Rupees Only');
});

test('the PDF file name is automatic and safe for Windows', () => {
  assert.equal(monthLabel('2026-10'), 'October 2026');
  assert.equal(fileTitle({ name: 'Arjun Nair' }, [{ month: '2026-10' }]), 'Payslip - Arjun Nair - October 2026');
  assert.equal(fileTitle({ name: 'Arjun Nair' }, [{ month: '2026-11' }, { month: '2026-09' }]), 'Payslips - Arjun Nair - September 2026 to November 2026');
  assert.equal(fileTitle({ name: 'A:B/C?' }, [{ month: '2026-10' }]), 'Payslip - A B C - October 2026');
  assert.equal(fileTitle({}, [{ month: '2026-10', person: { name: 'X' } }, { month: '2026-10', person: { name: 'Y' } }], { name: 'ABCD School' }), 'Payslips - October 2026 - 2 staff - ABCD School');
});

test('school and coaching records become the same payslip shape', () => {
  const s = schoolSlip({ month: '2026-10', basic: 45500, allowances: 11375, deductions: 5660, paidOn: '2026-10-28' });
  assert.deepEqual(s.earnings, [['Basic pay', 45500], ['Allowances', 11375]]); assert.equal(s.paidOn, '2026-10-28');
  const c = coachingSlip({ cycle: '2026-10', basePaise: 2000000, bonusPaise: 50000, deductionPaise: 20000, paidPaise: 2030000, balancePaise: 0, lastPaidOn: '2026-10-30' });
  assert.equal(c.month, '2026-10'); assert.equal(c.paidOn, '2026-10-30'); assert.deepEqual(c.earnings, [['Salary', 20000], ['Bonus', 500]]);
  const d = coachingSlip({ cycle: '2026-11', basePaise: 2000000, paidPaise: 0, balancePaise: 2000000 });
  assert.equal(d.paidOn, ''); assert.equal(d.statusText, 'Not paid yet');
});

test('payslips are built with text only (no HTML from data)', () => {
  const src = rd('public/payslip.mjs');
  assert.doesNotMatch(src.replace(/doc\.write\('<!doctype[^']*'\)/, ''), /innerHTML|insertAdjacentHTML|doc\.write\(/);
});

test('every place that prints sets the file name and uses the shared payslip', () => {
  const si = rd('public/sign-in.mjs'); const ph = rd('public/people-hub.mjs'); const ac = rd('public/accounts-ui.mjs'); const ins = rd('public/institution.mjs');
  assert.match(si, /const titleBefore = document\.title; document\.title = /); assert.match(si, /document\.title = titleBefore;/);
  assert.match(si, /function openPayslips\(person, items, btn\)/); assert.match(si, /Download all my payslips/); assert.match(si, /Download all payslips for /);
  assert.match(ph, /printName = \(o\.name \|\| o\.email \|\| 'Staff'\) \+ ' - ' \+ \(o\.roleName \|\| 'Staff'\) \+ ' profile'/);
  assert.match(ph, /payrollBox\(o, p\.payroll\)/); assert.match(ph, /body\.ph-printing \.print-target input/);
  assert.match(ac, /Download all payslips/); assert.match(ac, /payslips\(\[x\]\)/);
  assert.match(ins, /coachingMySalary/); assert.match(ins, /mountMyPayslips/);
});

test('a coaching teacher reads only their own salary', () => {
  const src = rd('functions/index.js'); const i = src.indexOf('exports.coachingMySalary'); const body = src.slice(i, src.indexOf('\n});', i));
  assert.match(body, /requireCoaching\(request, request\.data \|\| \{\}, \['teacher'\]\)/);
  assert.match(body, /where\('teacherId', '==', ctx\.teacherId\)/g);
  assert.doesNotMatch(body, /data\.teacherId|request\.data\.teacherId/);
  assert.doesNotMatch(body, /reference|receiptNo|note:/);
});

test('Batch 98: Download PDF saves straight to Downloads with the name set, next to every Print', async () => {
  const { pdfName, pdfFromJpegs } = await import('../public/pdf-save.mjs');
  assert.equal(pdfName('Payslip - Arjun Nair - October 2026'), 'Payslip - Arjun Nair - October 2026.pdf');
  assert.equal(pdfName('a/b:c'), 'a b c.pdf'); assert.equal(pdfName('x.pdf'), 'x.pdf');
  const pdf = new TextDecoder().decode(pdfFromJpegs([{ jpeg: new Uint8Array([255, 216, 255, 217]), w: 10, h: 14 }]));
  assert.match(pdf, /^%PDF-1\.4/); assert.match(pdf, /\/Count 1/); assert.match(pdf, /%%EOF$/);
  const ps = rd('public/payslip.mjs'); assert.match(ps, /export async function downloadPayslips/);
  const ph = rd('public/people-hub.mjs'); assert.match(ph, /⬇ Download PDF/); assert.match(ph, /🖨 Print/); assert.match(ph, /downloadPayslips/);
  const si = rd('public/sign-in.mjs'); assert.match(si, /addPdfButton\(sel\)/); assert.match(si, /m\.downloadPayslips\(args\)/); assert.match(si, /if \(saveNotPrint\)/);
  assert.match(rd('public/accounts-ui.mjs'), /downloadPayslips/); assert.match(rd('.htaccess'), /pdf-save\\.mjs\|(coaching-teacher-profile\\.mjs\|)?html2canvas\\.min\\.js\|/);
  assert.ok(rd('public/html2canvas.min.js').startsWith('/*!\n * html2canvas 1.4.1'));
});

test('Batch 100: a coaching owner opens a teacher profile like a school owner (tabs, payslips, Download PDF and Print)', () => {
  const ui = rd('public/coaching-ui.mjs'); const p = rd('public/coaching-teacher-profile.mjs');
  assert.match(ui, /openCoachingTeacherProfile/); assert.match(ui, /'Profile'\)/);
  for (const tab of ['Overview', 'Classes and batches', 'Timetable', 'Payroll', 'Added by this centre']) assert.ok(p.includes("'" + tab + "'"), tab);
  assert.match(p, /coachingSalaryLedger/); assert.match(p, /downloadPayslips/); assert.match(p, /printPayslips/); assert.match(p, /elementToPdf\(pop, fileName/);
  assert.match(p, /' - Teacher profile'/); assert.doesNotMatch(p, /innerHTML/);
  assert.match(rd('.htaccess'), /coaching-teacher-profile\\\.mjs\|/);
});

test('Batch 100 fix: the coaching teacher payslip card stays inside the teacher-only Dashboard block (an owner page never touches it)', () => {
  const src = rd('public/institution.mjs'); const start = src.indexOf("if (!mode && isTeacher && inst.type === 'coaching' && current === 'Dashboard') {");
  assert.ok(start > 0); let depth = 0; let end = -1;
  for (let i = src.indexOf('{', start); i < src.length; i++) { const c = src[i]; if (c === '{') depth++; else if (c === '}') { depth--; if (!depth) { end = i; break; } } }
  const block = src.slice(start, end);
  assert.match(block, /const tt = h\(/); assert.match(block, /const ps = h\(/); assert.match(block, /mountMyPayslips/);
  assert.doesNotMatch(src.slice(end), /tt\.after\(ps\)/);
});

test('Batch 102: a school owner\'s Teacher profiles has the coaching Teachers tabs', () => {
  const a = rd('public/auid-card.mjs');
  for (const t of ['Teachers', 'Assign to classes', 'Class teachers', 'Find a teacher', 'Invitations', 'Team & resignations']) assert.ok(a.includes("'" + t + "'"), t);
  assert.match(a, /mountTeacherTabs\(\{ sec: peopleTile, fn, schoolId, find \}\)/);
  assert.match(a, /borrow\('Teacher Assignment'/); assert.match(a, /borrow\('class-teachers'/);
  assert.match(a, /schoolEmploymentSet/); assert.match(a, /schoolSeparationRespond/); assert.match(a, /schoolInviteList/); assert.match(a, /schoolTeacherWorkload/);
  assert.match(a, /new MutationObserver\(\(\) => \{ if \(!sec\.classList\.contains\('mod-open'\)\) giveBack\(\); \}\)/);
  assert.doesNotMatch(a.slice(a.indexOf('Batch 102: the school')), /innerHTML/);
});

test('Batch 103: the school Teachers tab has Add teacher (by AZIZ ID or by email, through the existing invite form)', () => {
  const a = rd('public/auid-card.mjs');
  assert.match(a, /btn\('＋ Add teacher', \(\) => show\('add'\), 'gold'\)/); assert.match(a, /const addTeacher = \(\) =>/);
  assert.match(a, /getElementById\('invite-form'\)/); assert.match(a, /namedItem\('role'\)\.value = 'teacher'/); assert.match(a, /form\.requestSubmit\(\)/);
  assert.match(a, /schoolTeacherInvite/);
});

test('Batch 104: school Assign to classes is the coaching timetable planner on schoolSchedule, with the old screen in Quick access', () => {
  const a = rd('public/auid-card.mjs');
  assert.match(a, /mountSchedulePlanner\(\{ box: holder, title: 'Assign to classes', api: async \(action, data\) => \(await fn\('schoolSchedule'\)\(\{ schoolId, action/);
  assert.match(a, /quick: \(hb\) =>/); assert.match(a, /borrow\('Teacher Assignment', 'Teacher Assignment is not available for this account\.', hb\)/);
});

test('Batch 105: the school Teachers tab is kept in the address and the open planner tab is clearly marked', () => {
  const a = rd('public/auid-card.mjs');
  assert.match(a, /&tt=' \+ key/); assert.match(a, /show\(fromAddress\(\)\)/); assert.match(a, /#people-teachers \.sp \.tabs2 button\.on,#people-teachers \.sp \.sp-quick\.on\{background/);
  assert.match(rd('public/ui.mjs'), /\(\?:\^\|\[#&\]\)m=\(\[\^&\]\+\)/); // ui.mjs reads m= even with &tt= after it
});

test('Batch 107: period setup shows total teaching time, a clock for shifts with an automatic end, and clock times for breaks', () => {
  const s = rd('public/schedule-ui.mjs');
  assert.match(s, /const teachMin = \(\) =>/); assert.match(s, /const breakMin = \(\) =>/); assert.match(s, /' teaching \(' \+ c\.periodCount/);
  assert.match(s, /class: 'sp-tclock'/); assert.match(s, /'AM' : 'PM'/); assert.match(s, /const autoEnd = \(s\) => toHHMM\(\(toMin\(s\.start\) \|\| 0\) \+ teachMin\(\) \+ breakMin\(\)\)/);
  assert.match(s, /'↺ Auto end '/); assert.match(s, /const blockTimes = \(\) =>/); assert.match(s, /'🕒 ' \+ ampm/);
});

test('Batch 108: the shift clock is the first period; assembly before P1 starts the day earlier', () => {
  const s = rd('public/schedule-ui.mjs');
  assert.match(s, /time\(p1Of\(s\), \{ 'aria-label': 'First period start'/); assert.match(s, /s\.start = toHHMM\(toMin\(e\.target\.value\) - beforeMin\(\)\)/);
  assert.match(s, /'Day starts ' \+ ampm\(s\.start\) \+ ' with '/);
});
