'use strict';
const crypto = require('crypto');
// Financial Intelligence Centre, Batch 1 (schools): real bills, a canonical ledger, overview, student, class and fee-structure screens.
// Money is whole paise inside (school amounts are whole rupees, so every figure is a multiple of 100). Only the server writes these records:
//   schools/{id}/finSettings/main       on/off switch, late fee rule, extra categories
//   schools/{id}/finStructures/{yearId}_{classId}   the fee structure of one class in one year (heads, version)
//   schools/{id}/finStructureLog/{auto}             every saved version (revision history, D010)
//   schools/{id}/finBills/{billId}      one bill line: student, year, head, due date, gross amount, then the computed concession/allocation/balance
//   schools/{id}/finAdjust/{auto}       individual adjustments (signed paise against one bill, with a reason)
//   schools/{id}/finStudents/{yearId}_{studentId}   the student's totals for the year (what the overview and class screens add up)
//   schools/{id}/finBackups/{stamp}     what the switch-on found and the old-way totals it was checked against
//   finSchools/{schoolId}               registry of schools with the ledger on (for the daily late-fee run)
// The old records (feeStructures, payments, concessions) are never changed. Payments stay the receipt register; the ledger allocates them.
// Allocation is recomputed from scratch for one student and year every time something changes, so a repeated event never changes a total.

const CATEGORIES = ['tuition', 'admission', 'exam', 'transport', 'library', 'lab', 'computer', 'sports', 'hostel', 'uniform', 'books', 'development', 'excursion', 'events', 'canteen', 'other'];
const CATEGORY_NAMES = { tuition: 'Tuition', admission: 'Admission', exam: 'Examination', transport: 'Transport', library: 'Library', lab: 'Laboratory', computer: 'Computer', sports: 'Sports', hostel: 'Hostel',
  uniform: 'Uniform', books: 'Books', development: 'Development', excursion: 'Excursion', events: 'Events', canteen: 'Canteen', other: 'Other', late: 'Late fee', adjustment: 'Extra charge' };
const FREQ = ['once', 'monthly', 'quarterly', 'annual', 'installments'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const KEY = /^[a-z0-9-]{1,20}$/;
const ID = /^[a-z0-9-]{1,20}$/;
const MAX_PAISE = 100000000 * 100; // Rs 10 crore
const rupeeToPaise = (v) => { const n = Number(v); return Number.isInteger(n) && n >= 0 && n * 100 <= MAX_PAISE ? n * 100 : null; };
const paiseOf = (rupees) => Math.round((Number(rupees) || 0) * 100);
const keyOf = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20).replace(/-+$/g, '');
const dayNum = (d) => Math.floor(Date.parse(d + 'T00:00:00Z') / 86400000);
const addDays = (d, n) => new Date((dayNum(d) + n) * 86400000).toISOString().slice(0, 10);
const monthsBetween = (start, end) => { const out = []; let y = Number(start.slice(0, 4)); let m = Number(start.slice(5, 7)); const ey = Number(end.slice(0, 4)); const em = Number(end.slice(5, 7));
  while (y < ey || (y === ey && m <= em)) { out.push(y + '-' + String(m).padStart(2, '0')); m += 1; if (m > 12) { m = 1; y += 1; } if (out.length > 36) break; } return out; };
const sum = (list, f) => list.reduce((s, x) => s + (f ? f(x) : x), 0);

function guessCategory(name) {
  const n = String(name || '').toLowerCase();
  const rules = [['tuition', /tuition|monthly fee|school fee/], ['admission', /admission|registration|enrol/], ['exam', /exam|test|assessment/], ['transport', /transport|bus|van/], ['library', /library/],
    ['lab', /lab/], ['computer', /computer|it fee|smart class/], ['sports', /sport|games/], ['hostel', /hostel|boarding/], ['uniform', /uniform|dress/], ['books', /book|stationery/],
    ['development', /development|building|annual charge|annual/], ['excursion', /excursion|trip|tour/], ['events', /event|activity|function|cultural/], ['canteen', /canteen|meal|lunch|food/]];
  const hit = rules.find(([, re]) => re.test(n)); return hit ? hit[0] : 'other';
}

// Checks one fee head as the owner sends it. Returns the clean head or { error }.
function normalizeHead(raw, year, extraCategories = []) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const name = String(r.name || '').trim().slice(0, 60); const key = KEY.test(String(r.key || '')) ? String(r.key) : keyOf(name);
  if (!name || !key) return { error: 'Give every fee a name using letters or numbers.' };
  const category = CATEGORIES.includes(r.category) || extraCategories.includes(r.category) ? r.category : guessCategory(name);
  const frequency = FREQ.includes(r.frequency) ? r.frequency : 'once';
  const head = { key, name, category, frequency, optional: r.optional === true, newOnly: r.newOnly === true };
  if (head.optional) head.studentIds = [...new Set((Array.isArray(r.studentIds) ? r.studentIds : []).map(String).filter((s) => ID.test(s)))].slice(0, 500);
  if (frequency === 'installments') {
    const parts = (Array.isArray(r.installments) ? r.installments : []).slice(0, 24).map((x) => ({ dueOn: String((x || {}).dueOn || ''), amountPaise: rupeeToPaise((x || {}).amount) }));
    if (!parts.length) return { error: name + ': add at least one installment.' };
    if (parts.some((x) => !DATE.test(x.dueOn) || x.amountPaise === null || x.amountPaise === 0)) return { error: name + ': every installment needs a date and an amount in whole rupees.' };
    if (year && parts.some((x) => x.dueOn < addDays(year.startDate, -90) || x.dueOn > year.endDate)) return { error: name + ': installment dates must fall in the academic year.' };
    head.installments = parts.sort((a, b) => (a.dueOn < b.dueOn ? -1 : 1)); head.amountPaise = sum(parts, (x) => x.amountPaise);
    return head;
  }
  const amountPaise = rupeeToPaise(r.amount); if (amountPaise === null) return { error: name + ': enter the amount in whole rupees.' };
  head.amountPaise = amountPaise;
  if (frequency === 'monthly' || frequency === 'quarterly') {
    const dueDay = Number(r.dueDay || 10); if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 28) return { error: name + ': the due day must be from 1 to 28.' };
    head.dueDay = dueDay;
  } else {
    const dueOn = String(r.dueOn || (year ? year.startDate : ''));
    if (!DATE.test(dueOn)) return { error: name + ': choose a due date.' };
    head.dueOn = dueOn;
  }
  return head;
}
function normalizeHeads(list, year, extraCategories) {
  if (!Array.isArray(list) || list.length > 40) return { error: 'A class can have up to 40 fees.' };
  const heads = []; const seen = new Set();
  for (const raw of list) { const h = normalizeHead(raw, year, extraCategories); if (h.error) return h; if (seen.has(h.key)) return { error: 'Two fees have the same name: ' + h.name + '.' }; seen.add(h.key); heads.push(h); }
  return { heads };
}

// The bills one student gets from one class structure. Ids are fixed, so issuing twice never makes a second bill.
function billsFor({ yearId, year, classId, sectionId, studentId, heads, isNew, version }) {
  const out = [];
  const add = (h, suffix, dueOn, grossPaise, label) => out.push({ id: yearId + '_' + studentId + '_' + h.key + '_' + suffix, studentId, yearId, classId, sectionId: sectionId || '', headKey: h.key,
    name: label || h.name, category: h.category, dueOn, grossPaise, source: 'structure', version: version || 1 });
  for (const h of heads || []) {
    if (h.optional && !(h.studentIds || []).includes(studentId)) continue;
    if (h.newOnly && !isNew) continue;
    if (h.frequency === 'installments') { h.installments.forEach((x, i) => add(h, 'i' + (i + 1), x.dueOn, x.amountPaise, h.name + ' (installment ' + (i + 1) + ' of ' + h.installments.length + ')')); continue; }
    if (h.frequency === 'monthly' || h.frequency === 'quarterly') {
      const months = monthsBetween(year.startDate, year.endDate); const step = h.frequency === 'monthly' ? 1 : 3;
      for (let i = 0; i < months.length; i += step) { const c = months[i]; add(h, c, c + '-' + String(h.dueDay || 10).padStart(2, '0'), h.amountPaise, h.name + ' - ' + monthLabel(c) + (step === 3 ? ' quarter' : '')); }
      continue;
    }
    add(h, 'once', h.dueOn || year.startDate, h.amountPaise);
  }
  return out;
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (c) => MON[Number(c.slice(5, 7)) - 1] + ' ' + c.slice(0, 4);
function transportBillFor({ yearId, year, classId, sectionId, studentId, monthlyRupees, months }) {
  const gross = paiseOf(monthlyRupees) * (Number(months) || 0);
  if (!(gross > 0)) return null;
  return { id: yearId + '_' + studentId + '_transport_once', studentId, yearId, classId, sectionId: sectionId || '', headKey: 'transport', name: 'Transport (' + months + ' month' + (months > 1 ? 's' : '') + ')',
    category: 'transport', dueOn: year.startDate, grossPaise: gross, source: 'transport', version: 1 };
}

// The ledger for one student and one year. Pure: same records in, same numbers out.
//   net = gross + adjustments - concessions;  outstanding = net - write-offs - allocated payments;  extra money is an advance credit.
//   Concessions come off the latest bills first; payments pay the earliest due bills first; failed / voided payments never count.
function computeLedger({ bills, concessions = [], adjustments = [], writeOffs = [], payments = [], refunds = [], today }) {
  const live = (bills || []).filter((b) => b.status !== 'cancelled').map((b) => ({ ...b }));
  for (const b of live) {
    const adj = sum(adjustments.filter((a) => a.billId === b.id), (a) => Math.trunc(Number(a.paise) || 0));
    b.adjustPaise = Math.max(-b.grossPaise, adj); b.concessionPaise = 0; b.writtenOffPaise = 0; b.paidPaise = 0;
  }
  const byDueDesc = [...live].sort((a, b) => (a.dueOn < b.dueOn ? 1 : a.dueOn > b.dueOn ? -1 : a.id < b.id ? 1 : -1));
  let concLeft = Math.max(0, sum(concessions, (c) => Math.max(0, Math.trunc(Number(c.amountPaise) || 0))));
  const concGiven = concLeft;
  for (const b of byDueDesc) { if (concLeft <= 0) break; const room = b.grossPaise + b.adjustPaise; const take = Math.min(room, concLeft); b.concessionPaise = take; concLeft -= take; }
  for (const b of live) {
    b.netPaise = b.grossPaise + b.adjustPaise - b.concessionPaise;
    const wo = sum(writeOffs.filter((w) => w.billId === b.id), (w) => Math.max(0, Math.trunc(Number(w.paise) || 0)));
    b.writtenOffPaise = Math.min(b.netPaise, wo);
  }
  // Payments count in date order; each one pays the earliest open bills. A refund comes off its own payment (or the latest payments when none is named).
  const good = payments.filter((p) => p.voided !== true && !NOT_COLLECTED.includes(p.status)).map((p) => ({ ...p, eff: Math.max(0, Math.trunc(Number(p.amountPaise) || 0)) }))
    .sort((a, b) => (String(a.date) < String(b.date) ? -1 : String(a.date) > String(b.date) ? 1 : String(a.id || a.receiptNo) < String(b.id || b.receiptNo) ? -1 : 1));
  const grossPaid = sum(good, (p) => p.eff);
  let refundLeft = 0;
  for (const r of refunds) { const paise = Math.max(0, Math.trunc(Number(r.paise) || 0)); const p = r.paymentId ? good.find((x) => x.id === r.paymentId || x.receiptNo === r.paymentId) : null;
    if (p) { const take = Math.min(p.eff, paise); p.eff -= take; refundLeft += paise - take; } else refundLeft += paise; }
  for (const p of [...good].reverse()) { if (refundLeft <= 0) break; const take = Math.min(p.eff, refundLeft); p.eff -= take; refundLeft -= take; }
  const refunded = grossPaid - sum(good, (p) => p.eff);
  const byDue = [...live].sort((a, b) => (a.dueOn < b.dueOn ? -1 : a.dueOn > b.dueOn ? 1 : a.id < b.id ? -1 : 1));
  const allocations = {}; let left = 0;
  for (const p of good) {
    let money = p.eff; const items = [];
    for (const b of byDue) { if (money <= 0) break; const room = b.netPaise - b.writtenOffPaise - b.paidPaise; if (room <= 0) continue; const take = Math.min(room, money); b.paidPaise += take; money -= take; items.push({ billId: b.id, paise: take }); }
    allocations[p.id || p.receiptNo] = { items, advancePaise: money }; left += money;
  }
  for (const b of live) {
    b.balancePaise = b.netPaise - b.writtenOffPaise - b.paidPaise;
    b.state = b.balancePaise === 0 ? (b.netPaise === 0 ? 'waived' : 'paid') : b.paidPaise > 0 ? 'part' : 'unpaid';
    b.overduePaise = today && b.dueOn < today ? b.balancePaise : 0;
  }
  const totals = { grossPaise: sum(live, (b) => b.grossPaise), adjustPaise: sum(live, (b) => b.adjustPaise), concessionPaise: sum(live, (b) => b.concessionPaise), netPaise: sum(live, (b) => b.netPaise),
    writtenOffPaise: sum(live, (b) => b.writtenOffPaise), paidPaise: sum(live, (b) => b.paidPaise), balancePaise: sum(live, (b) => b.balancePaise), overduePaise: sum(live, (b) => b.overduePaise),
    advancePaise: left, receivedPaise: grossPaid, refundedPaise: refunded, unusedConcessionPaise: concLeft, concessionGivenPaise: concGiven, bills: live.length };
  totals.status = totals.netPaise === 0 ? 'none' : totals.balancePaise === 0 ? 'full' : totals.paidPaise > 0 ? 'partial' : 'unpaid';
  const next = byDue.find((b) => b.balancePaise > 0 && (!today || b.dueOn >= today)); totals.nextDueOn = next ? next.dueOn : '';
  const oldest = byDue.find((b) => b.overduePaise > 0); totals.oldestOverdueOn = oldest ? oldest.dueOn : '';
  return { bills: byDue, totals, allocations };
}
const NOT_COLLECTED = ['failed', 'pending', 'bounced'];

// The late fee one overdue bill has earned today (0 when none). Flat amount once grace is over, plus an optional amount per day, up to a cap.
function lateFeeFor(bill, rule, today) {
  if (!rule || rule.on !== true || !bill || bill.category === 'late' || !(bill.balancePaise > 0)) return 0;
  const grace = Math.max(0, Number(rule.graceDays) || 0); const days = dayNum(today) - dayNum(bill.dueOn) - grace;
  if (days <= 0) return 0;
  const raw = (Number(rule.flatPaise) || 0) + (Number(rule.perDayPaise) || 0) * days; const cap = Number(rule.capPaise) || 0;
  return Math.max(0, cap > 0 ? Math.min(cap, raw) : raw);
}
function normalizeLateRule(r) {
  const x = r && typeof r === 'object' ? r : {};
  const p = (v) => { const n = rupeeToPaise(v ?? 0); return n === null ? null : n; };
  const out = { on: x.on === true, graceDays: Number(x.graceDays ?? 0), flatPaise: p(x.flat), perDayPaise: p(x.perDay), capPaise: p(x.cap) };
  if (!Number.isInteger(out.graceDays) || out.graceDays < 0 || out.graceDays > 90) return { error: 'Grace days must be 0 to 90.' };
  if (out.flatPaise === null || out.perDayPaise === null || out.capPaise === null) return { error: 'Enter late fee amounts in whole rupees.' };
  if (out.on && !out.flatPaise && !out.perDayPaise) return { error: 'Enter a flat late fee, a late fee per day, or both.' };
  return out;
}

// Monday-first week and IST calendar ranges for the overview cards.
function ranges(today) {
  const wd = (new Date(dayNum(today) * 86400000).getUTCDay() + 6) % 7;
  return { today: [today, today], yesterday: [addDays(today, -1), addDays(today, -1)], week: [addDays(today, -wd), today], month: [today.slice(0, 8) + '01', today] };
}
const inRange = (d, [a, b]) => d >= a && d <= b;
const ONLINE = ['online'];

// The overview (A001 to A015) and the charts behind it. students: finStudents rows for the year; payments: receipt records (rupees) of the school.
function overviewOf({ students, payments, refunds = [], today, year, from, to, classNames = {} }) {
  const r = ranges(today); const good = payments.filter((p) => p.voided !== true && !NOT_COLLECTED.includes(p.status)).map((p) => ({ ...p, paise: paiseOf(p.amount) }));
  const between = (rg) => sum(good.filter((p) => inRange(p.date, rg)), (p) => p.paise);
  const rangeSel = [from || year.startDate, to || today];
  const sel = good.filter((p) => inRange(p.date, rangeSel));
  const t = { billedPaise: sum(students, (s) => s.netPaise), grossPaise: sum(students, (s) => s.grossPaise), concessionPaise: sum(students, (s) => s.concessionPaise), collectedPaise: sum(students, (s) => s.paidPaise),
    outstandingPaise: sum(students, (s) => s.balancePaise), overduePaise: sum(students, (s) => s.overduePaise), advancePaise: sum(students, (s) => s.advancePaise), writtenOffPaise: sum(students, (s) => s.writtenOffPaise || 0) };
  const kpi = {
    A001: t.billedPaise, A002: t.collectedPaise, A003: t.outstandingPaise, A004: between(r.today), A005: between(r.week), A006: between(r.month), A007: between([year.startDate, year.endDate < today ? year.endDate : today]),
    A008: sum(sel.filter((p) => ONLINE.includes(p.method)), (p) => p.paise), A009: sum(sel.filter((p) => !ONLINE.includes(p.method)), (p) => p.paise), A010: t.overduePaise,
    A011: t.billedPaise > 0 ? Math.round((t.collectedPaise / t.billedPaise) * 1000) / 10 : null,
    A012: students.filter((s) => s.status === 'full').length, A013: students.filter((s) => s.status === 'partial').length, A014: students.filter((s) => s.status === 'unpaid').length,
    A015: sum(refunds.filter((x) => inRange(String(x.date || ''), rangeSel)), (x) => Math.max(0, Number(x.paise) || 0)),
    overdueStudents: students.filter((s) => s.overduePaise > 0).length, students: students.length, yesterday: between(r.yesterday) };
  const methods = {}; for (const p of sel) methods[p.method] = (methods[p.method] || 0) + p.paise;
  const months = monthsBetween(year.startDate, year.endDate).map((c) => ({ month: c, paise: sum(good.filter((p) => String(p.date).slice(0, 7) === c), (p) => p.paise) }));
  const byClass = {};
  for (const s of students) { const c = byClass[s.classId] || (byClass[s.classId] = { classId: s.classId, name: classNames[s.classId] || s.classId, billedPaise: 0, collectedPaise: 0, outstandingPaise: 0, students: 0 });
    c.billedPaise += s.netPaise; c.collectedPaise += s.paidPaise; c.outstandingPaise += s.balancePaise; c.students += 1; }
  const recent = [...good].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : String(a.receiptNo) < String(b.receiptNo) ? 1 : -1)).slice(0, 10)
    .map((p) => ({ receiptNo: p.finReceiptNo || p.receiptNo, date: p.date, studentId: p.studentId, method: p.method, paise: p.paise }));
  return { totals: t, kpi, methods, months, classes: Object.values(byClass).sort((a, b) => String(a.name).localeCompare(String(b.name), 'en', { numeric: true })), recent, range: rangeSel,
    status: { full: kpi.A012, partial: kpi.A013, unpaid: kpi.A014, none: students.filter((s) => s.status === 'none').length } };
}

// Class and section finance (C001 to C010). paymentsByStudent: payments of the year's students; students: finStudents rows.
function classesOf({ students, payments, year, classNames = {}, sectionNames = {} }) {
  const byStu = new Map(students.map((s) => [s.studentId, s]));
  const months = monthsBetween(year.startDate, year.endDate);
  const make = (id, name) => ({ id, name, billedPaise: 0, collectedPaise: 0, outstandingPaise: 0, overduePaise: 0, students: 0, full: 0, partial: 0, unpaid: 0, months: Object.fromEntries(months.map((m) => [m, 0])), revenuePaise: 0, sections: {} });
  const classes = {};
  for (const s of students) {
    const c = classes[s.classId] || (classes[s.classId] = make(s.classId, classNames[s.classId] || s.classId));
    const secId = s.sectionId || '-'; const sec = c.sections[secId] || (c.sections[secId] = make(secId, sectionNames[secId] || (secId === '-' ? 'No section' : secId)));
    for (const x of [c, sec]) { x.billedPaise += s.netPaise; x.collectedPaise += s.paidPaise; x.outstandingPaise += s.balancePaise; x.overduePaise += s.overduePaise; x.students += 1; if (s.status === 'full') x.full += 1; else if (s.status === 'partial') x.partial += 1; else if (s.status === 'unpaid') x.unpaid += 1; }
  }
  for (const p of payments) {
    if (p.voided === true || NOT_COLLECTED.includes(p.status) || p.yearId !== year.id) continue; const s = byStu.get(p.studentId); if (!s) continue; const c = classes[s.classId]; const sec = c.sections[s.sectionId || '-'];
    const m = String(p.date).slice(0, 7); const paise = paiseOf(p.amount);
    for (const x of [c, sec]) { if (m in x.months) x.months[m] += paise; x.revenuePaise += paise; }
  }
  const done = (x) => ({ ...x, efficiency: x.billedPaise > 0 ? Math.round((x.collectedPaise / x.billedPaise) * 1000) / 10 : null, months: months.map((m) => ({ month: m, paise: x.months[m] })) });
  return Object.values(classes).map((c) => ({ ...done(c), sections: Object.values(c.sections).map(done).sort((a, b) => String(a.name).localeCompare(String(b.name), 'en', { numeric: true })) }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'en', { numeric: true }));
}

// The old way's numbers for one student and year (what the Fees page showed before), used to check the switch-on.
function oldWayBalance({ heads, transportRupees, concessionRupees, paidRupees }) {
  const gross = sum(heads, (h) => Number(h.amount) || 0) + (Number(transportRupees) || 0);
  const due = Math.max(0, gross - (Number(concessionRupees) || 0));
  return { duePaise: due * 100, paidPaise: (Number(paidRupees) || 0) * 100, balancePaise: (due - (Number(paidRupees) || 0)) * 100 };
}

function makeSchoolFinance(deps) {
  const { db, HttpsError, Timestamp, todayIST, logger, schoolIdPattern } = deps;
  const fail = (code, msg) => new HttpsError(code, msg);
  const S = (schoolId, path) => db.doc('schools/' + schoolId + '/' + path);
  const C = (schoolId, name) => db.collection('schools/' + schoolId + '/' + name);
  const READ_ROLES = ['owner', 'principal', 'accountant'];

  async function member(request, write) {
    if (!request.auth) throw fail('unauthenticated', 'Sign in first.');
    const schoolId = String((request.data || {}).schoolId || '');
    if (!schoolIdPattern.test(schoolId)) throw fail('invalid-argument', 'Unknown school.');
    const m = await S(schoolId, 'members/' + request.auth.uid).get();
    const role = m.exists && m.data().active === true ? m.data().role : '';
    if (!READ_ROLES.includes(role)) throw fail('permission-denied', 'Only the owner, principal or fee office can open the finance centre.');
    if (role === 'principal') { const pa = await S(schoolId, 'settings/principalAccess').get(); if (pa.exists && pa.data().fees === false) throw fail('permission-denied', 'The owner has not given the principal access to fees.'); }
    if (write && role !== 'owner') throw fail('permission-denied', 'Only the school owner can change fees.');
    if (write) { const b = await S(schoolId, 'billing/main').get(); if (b.exists && ['suspended', 'cancelled'].includes(b.data().status)) throw fail('failed-precondition', 'This school is read-only.'); }
    return { schoolId, uid: request.auth.uid, role, email: String(request.auth.token && request.auth.token.email || '') };
  }
  async function audit(schoolId, uid, what, detail) {
    try { await C(schoolId, 'auditLog').add({ actor: uid, action: 'save', target: 'finance', docId: String(what).slice(0, 60), at: new Date().toISOString(), detail: JSON.stringify(detail || {}).slice(0, 400) }); }
    catch (error) { logger.warn('Finance audit not written', { schoolId }); }
  }
  async function settingsOf(schoolId) { const s = await S(schoolId, 'finSettings/main').get(); return s.exists ? s.data() : { enabled: false }; }
  const enabledOf = async (schoolId) => (await settingsOf(schoolId)).enabled === true;
  async function yearsOf(schoolId) { const y = await C(schoolId, 'academicYears').get(); return y.docs.map((d) => ({ id: d.id, ...d.data() })); }
  const yearForDate = (years, date) => years.find((y) => date >= y.startDate && date <= y.endDate) || null;
  const activeYear = (years) => years.find((y) => y.status === 'active') || [...years].sort((a, b) => (a.startDate < b.startDate ? 1 : -1))[0] || null;

  // Everything one student-year needs for its ledger.
  async function studentRecords(schoolId, studentId, yearId, tx) {
    const get = (q) => (tx ? tx.get(q) : q.get());
    const [bills, pays, concs, adjs, wos, refs, years, enr] = await Promise.all([
      get(C(schoolId, 'finBills').where('studentId', '==', studentId)), get(C(schoolId, 'payments').where('studentId', '==', studentId)), get(C(schoolId, 'concessions').where('studentId', '==', studentId)),
      get(C(schoolId, 'finAdjust').where('studentId', '==', studentId)), get(C(schoolId, 'finWriteoffs').where('studentId', '==', studentId)), get(C(schoolId, 'finRefunds').where('studentId', '==', studentId)),
      get(C(schoolId, 'academicYears')), get(S(schoolId, 'enrollments/' + yearId + '_' + studentId))]);
    const yearList = years.docs.map((d) => ({ id: d.id, ...d.data() })); const year = yearList.find((y) => y.id === yearId);
    const concessions = concs.docs.map((d) => ({ id: d.id, ...d.data() })).filter((c) => year && (c.yearId ? c.yearId === yearId : (yearForDate(yearList, String(c.givenOn || '')) || activeYear(yearList) || {}).id === yearId))
      .map((c) => ({ id: c.id, amountPaise: paiseOf(c.amount), givenOn: c.givenOn, kind: c.kind || '' }));
    return { year, years: yearList, enrollment: enr.exists ? enr.data() : null,
      bills: bills.docs.map((d) => ({ id: d.id, ...d.data() })).filter((b) => b.yearId === yearId), billDocs: bills.docs.filter((d) => d.data().yearId === yearId),
      payments: pays.docs.map((d) => ({ id: d.id, ...d.data(), amountPaise: paiseOf(d.data().amount) })).filter((p) => p.yearId === yearId),
      concessions, adjustments: adjs.docs.map((d) => ({ id: d.id, ...d.data() })).filter((a) => a.yearId === yearId),
      writeOffs: wos.docs.map((d) => d.data()).filter((w) => w.yearId === yearId), refunds: refs.docs.map((d) => d.data()).filter((r) => r.yearId === yearId && r.status === 'done') };
  }
  const COMPUTED = ['adjustPaise', 'concessionPaise', 'netPaise', 'writtenOffPaise', 'paidPaise', 'balancePaise', 'state', 'overduePaise'];
  function summaryDoc({ studentId, yearId, enrollment, totals, today }) {
    return { studentId, yearId, classId: (enrollment || {}).classId || '', sectionId: (enrollment || {}).sectionId || '', ...totals, asOf: today, updatedAt: Timestamp.now() };
  }
  // Recomputes one student-year inside a transaction and stores the computed fields. Safe to run any number of times.
  async function recompute(schoolId, studentId, yearId) {
    const today = todayIST();
    return db.runTransaction(async (tx) => {
      const r = await studentRecords(schoolId, studentId, yearId, tx);
      if (!r.year) return null;
      const out = computeLedger({ bills: r.bills, concessions: r.concessions, adjustments: r.adjustments, writeOffs: r.writeOffs, payments: r.payments, refunds: r.refunds, today });
      const byId = new Map(out.bills.map((b) => [b.id, b]));
      for (const d of r.billDocs) { const b = byId.get(d.id); if (!b) continue; const now = d.data(); if (COMPUTED.some((k) => now[k] !== b[k])) tx.update(d.ref, Object.fromEntries(COMPUTED.map((k) => [k, b[k]]))); }
      const summaryRef = S(schoolId, 'finStudents/' + yearId + '_' + studentId);
      if (r.bills.length || r.payments.length || r.enrollment) tx.set(summaryRef, summaryDoc({ studentId, yearId, enrollment: r.enrollment, totals: out.totals, today }));
      return out.totals;
    });
  }

  // Bills from the structure for one placed student (creates the missing ones). With updateUnpaid, bills nobody has paid follow a changed structure; paid bills never change.
  async function issueStudent(schoolId, yearId, studentId, { updateUnpaid = false, years, structures, uid } = {}) {
    const yearList = years || (await yearsOf(schoolId)); const year = yearList.find((y) => y.id === yearId); if (!year) return { created: 0, updated: 0, cancelled: 0 };
    const [enr, others, existing] = await Promise.all([S(schoolId, 'enrollments/' + yearId + '_' + studentId).get(), C(schoolId, 'enrollments').where('studentId', '==', studentId).get(),
      C(schoolId, 'finBills').where('studentId', '==', studentId).get()]);
    if (!enr.exists) return { created: 0, updated: 0, cancelled: 0 };
    const e = enr.data();
    const st = structures ? structures.get(yearId + '_' + e.classId) : (await S(schoolId, 'finStructures/' + yearId + '_' + e.classId).get()).data();
    const isNew = !others.docs.some((d) => d.data().yearId !== yearId && d.data().yearId < yearId);
    const want = billsFor({ yearId, year, classId: e.classId, sectionId: e.sectionId, studentId, heads: (st || {}).heads || [], isNew, version: (st || {}).version || 1 });
    if (activeYear(yearList) && activeYear(yearList).id === yearId) {
      const rider = await S(schoolId, 'transportRiders/' + studentId).get();
      if (rider.exists && rider.data().months) { const route = await S(schoolId, 'routes/' + rider.data().routeId).get();
        const tb = transportBillFor({ yearId, year, classId: e.classId, sectionId: e.sectionId, studentId, monthlyRupees: route.exists ? route.data().monthlyFee : 0, months: rider.data().months }); if (tb) want.push(tb); }
    }
    const have = new Map(existing.docs.filter((d) => d.data().yearId === yearId).map((d) => [d.id, d]));
    const batch = db.batch(); let created = 0; let updated = 0; let cancelled = 0;
    for (const b of want) {
      const d = have.get(b.id);
      if (!d) { batch.create(S(schoolId, 'finBills/' + b.id), { ...b, status: 'issued', issuedAt: Timestamp.now(), paidPaise: 0, balancePaise: b.grossPaise, netPaise: b.grossPaise }); created += 1; continue; }
      const now = d.data(); const untouched = !(now.paidPaise > 0) && !(now.writtenOffPaise > 0);
      const changed = now.grossPaise !== b.grossPaise || now.dueOn !== b.dueOn || now.name !== b.name || now.status === 'cancelled' || now.classId !== b.classId || now.sectionId !== b.sectionId;
      if (changed && (updateUnpaid || now.status === 'cancelled') && untouched) { batch.update(d.ref, { grossPaise: b.grossPaise, dueOn: b.dueOn, name: b.name, category: b.category, classId: b.classId, sectionId: b.sectionId, version: b.version, status: 'issued', revisedAt: Timestamp.now(), revisedBy: uid || 'system' }); updated += 1; }
      else if (now.classId !== b.classId || now.sectionId !== b.sectionId) batch.update(d.ref, { classId: b.classId, sectionId: b.sectionId });
    }
    if (updateUnpaid) {
      const wanted = new Set(want.map((b) => b.id));
      for (const [id, d] of have) { const now = d.data(); if (!wanted.has(id) && ['structure', 'transport'].includes(now.source) && now.status !== 'cancelled' && !(now.paidPaise > 0) && !(now.writtenOffPaise > 0)) { batch.update(d.ref, { status: 'cancelled', cancelledAt: Timestamp.now(), cancelledBy: uid || 'system' }); cancelled += 1; } }
    }
    if (created || updated || cancelled) await batch.commit();
    return { created, updated, cancelled };
  }

  // ---------- switch-on: preview, enable, disable ----------
  async function schoolSnapshot(schoolId) {
    const names = ['academicYears', 'feeStructures', 'enrollments', 'payments', 'concessions', 'transportRiders', 'routes', 'students', 'classes', 'sections'];
    const snaps = await Promise.all(names.map((n) => C(schoolId, n).get().catch(() => ({ docs: [] }))));
    const out = {}; names.forEach((n, i) => { out[n] = snaps[i].docs.map((d) => ({ id: d.id, ...d.data() })); }); return out;
  }
  // Builds structures and bills from the old records, computes every ledger, and checks the result against the old way, without writing.
  function planFrom(snap, today) {
    const years = snap.academicYears; const act = activeYear(years);
    const structures = new Map();
    for (const f of snap.feeStructures) {
      const year = years.find((y) => y.id === f.yearId); if (!year) continue;
      const k = f.yearId + '_' + f.classId; const st = structures.get(k) || { yearId: f.yearId, classId: f.classId, heads: [], version: 1 };
      st.heads.push({ key: KEY.test(String(f.head || '')) ? f.head : keyOf(f.name), name: String(f.name || f.head), category: guessCategory(f.name), frequency: 'once', amountPaise: paiseOf(f.amount), dueOn: DATE.test(String(f.dueOn || '')) ? f.dueOn : year.startDate, optional: false, newOnly: false });
      structures.set(k, st);
    }
    const routeFee = new Map(snap.routes.map((r) => [r.id, Number(r.monthlyFee) || 0]));
    const riders = new Map(snap.transportRiders.map((r) => [r.id, r]));
    const enrollByStudent = new Map(); for (const e of snap.enrollments) { const l = enrollByStudent.get(e.studentId) || []; l.push(e); enrollByStudent.set(e.studentId, l); }
    const bills = []; const ledgers = []; const mismatches = [];
    for (const e of snap.enrollments) {
      const year = years.find((y) => y.id === e.yearId); if (!year) continue;
      const st = structures.get(e.yearId + '_' + e.classId);
      const isNew = !(enrollByStudent.get(e.studentId) || []).some((x) => x.yearId !== e.yearId && x.yearId < e.yearId);
      const mine = billsFor({ yearId: e.yearId, year, classId: e.classId, sectionId: e.sectionId, studentId: e.studentId, heads: (st || {}).heads || [], isNew, version: 1 });
      let transportRupees = 0;
      if (act && act.id === e.yearId) { const r = riders.get(e.studentId); if (r && r.months) { const tb = transportBillFor({ yearId: e.yearId, year, classId: e.classId, sectionId: e.sectionId, studentId: e.studentId, monthlyRupees: routeFee.get(r.routeId) || 0, months: r.months }); if (tb) { mine.push(tb); transportRupees = (routeFee.get(r.routeId) || 0) * r.months; } } }
      const pays = snap.payments.filter((p) => p.studentId === e.studentId && p.yearId === e.yearId).map((p) => ({ ...p, amountPaise: paiseOf(p.amount) }));
      const concs = snap.concessions.filter((c) => c.studentId === e.studentId && (yearForDate(years, String(c.givenOn || '')) || act || {}).id === e.yearId).map((c) => ({ amountPaise: paiseOf(c.amount) }));
      const out = computeLedger({ bills: mine, concessions: concs, payments: pays, today });
      bills.push(...out.bills); ledgers.push({ studentId: e.studentId, yearId: e.yearId, classId: e.classId, sectionId: e.sectionId || '', totals: out.totals });
      const old = oldWayBalance({ heads: snap.feeStructures.filter((f) => f.yearId === e.yearId && f.classId === e.classId), transportRupees, concessionRupees: sum(concs, (c) => c.amountPaise) / 100, paidRupees: sum(pays.filter((p) => p.voided !== true), (p) => p.amountPaise) / 100 });
      const newBalance = out.totals.balancePaise - out.totals.advancePaise; // the old way showed a negative balance for an advance
      if (old.duePaise !== out.totals.netPaise || old.balancePaise !== newBalance) mismatches.push({ studentId: e.studentId, yearId: e.yearId, oldDuePaise: old.duePaise, newNetPaise: out.totals.netPaise, oldBalancePaise: old.balancePaise, newBalancePaise: newBalance });
    }
    const orphanPayments = snap.payments.filter((p) => p.voided !== true && !snap.enrollments.some((e) => e.studentId === p.studentId && e.yearId === p.yearId));
    return { structures, bills, ledgers, mismatches, orphanPayments,
      counts: { years: years.length, structures: structures.size, heads: snap.feeStructures.length, students: ledgers.length, bills: bills.length, payments: snap.payments.length, concessions: snap.concessions.length },
      totals: { netPaise: sum(ledgers, (l) => l.totals.netPaise), paidPaise: sum(ledgers, (l) => l.totals.paidPaise), balancePaise: sum(ledgers, (l) => l.totals.balancePaise), advancePaise: sum(ledgers, (l) => l.totals.advancePaise) } };
  }
  async function commitInChunks(writes) { for (let i = 0; i < writes.length; i += 400) { const b = db.batch(); for (const w of writes.slice(i, i + 400)) w(b); await b.commit(); } }

  async function preview(ctx) {
    const plan = planFrom(await schoolSnapshot(ctx.schoolId), todayIST());
    return { counts: plan.counts, totals: plan.totals, mismatches: plan.mismatches.slice(0, 50), mismatchCount: plan.mismatches.length, orphanPayments: plan.orphanPayments.length };
  }
  async function enable(ctx) {
    const s = await settingsOf(ctx.schoolId); if (s.enabled === true) return { enabled: true, already: true };
    const today = todayIST(); const snap = await schoolSnapshot(ctx.schoolId); const plan = planFrom(snap, today);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    await S(ctx.schoolId, 'finBackups/' + stamp).set({ at: Timestamp.now(), by: ctx.uid, counts: plan.counts, totals: plan.totals, mismatchCount: plan.mismatches.length, mismatches: plan.mismatches.slice(0, 200),
      note: 'Switch-on of the bill ledger. The old fee records (feeStructures, payments, concessions) were not changed; they are the backup. Switching off returns the Fees page to them.' });
    const existingBills = new Set((await C(ctx.schoolId, 'finBills').select().get()).docs.map((d) => d.id));
    const existingStructures = new Set((await C(ctx.schoolId, 'finStructures').select().get()).docs.map((d) => d.id));
    const writes = [];
    for (const [id, st] of plan.structures) if (!existingStructures.has(id)) {
      writes.push((b) => b.set(S(ctx.schoolId, 'finStructures/' + id), { ...st, updatedAt: Timestamp.now(), updatedBy: ctx.uid, from: 'switch-on' }));
      writes.push((b) => b.set(C(ctx.schoolId, 'finStructureLog').doc(), { yearId: st.yearId, classId: st.classId, version: 1, heads: st.heads, by: ctx.uid, byEmail: ctx.email, at: Timestamp.now(), note: 'Copied from the old fee amounts at switch-on' }));
    }
    for (const b of plan.bills) if (!existingBills.has(b.id)) writes.push((w) => w.set(S(ctx.schoolId, 'finBills/' + b.id), { ...b, status: 'issued', issuedAt: Timestamp.now(), source: b.source === 'transport' ? 'transport' : 'structure', migrated: true }));
    await commitInChunks(writes);
    // Recompute from what is stored (also picks up any bills that already existed from an earlier switch-on).
    const done = new Set();
    for (const l of plan.ledgers) { const k = l.yearId + '_' + l.studentId; if (done.has(k)) continue; done.add(k); await recompute(ctx.schoolId, l.studentId, l.yearId); }
    await S(ctx.schoolId, 'finSettings/main').set({ enabled: true, enabledAt: Timestamp.now(), enabledBy: ctx.uid, backup: stamp }, { merge: true });
    await db.doc('finSchools/' + ctx.schoolId).set({ enabled: true, lateOn: !!((s.lateFee || {}).on), at: Timestamp.now() }, { merge: true });
    await audit(ctx.schoolId, ctx.uid, 'finance-switch-on', { bills: plan.bills.length, students: done.size, mismatches: plan.mismatches.length });
    return { enabled: true, counts: plan.counts, totals: plan.totals, mismatchCount: plan.mismatches.length, backup: stamp };
  }
  async function disable(ctx) {
    await S(ctx.schoolId, 'finSettings/main').set({ enabled: false, disabledAt: Timestamp.now(), disabledBy: ctx.uid }, { merge: true });
    await db.doc('finSchools/' + ctx.schoolId).set({ enabled: false, at: Timestamp.now() }, { merge: true });
    await audit(ctx.schoolId, ctx.uid, 'finance-switch-off', {});
    return { enabled: false };
  }
  async function rebuild(ctx) {
    const [enr, years] = await Promise.all([C(ctx.schoolId, 'enrollments').get(), yearsOf(ctx.schoolId)]);
    let n = 0; for (const d of enr.docs) { const e = d.data(); if (!years.some((y) => y.id === e.yearId)) continue; await issueStudent(ctx.schoolId, e.yearId, e.studentId, { years, uid: ctx.uid }); await recompute(ctx.schoolId, e.studentId, e.yearId); n += 1; }
    await audit(ctx.schoolId, ctx.uid, 'finance-rebuild', { students: n }); return { students: n };
  }

  // ---------- read screens ----------
  async function names(schoolId) {
    const [cl, se, st] = await Promise.all([C(schoolId, 'classes').get(), C(schoolId, 'sections').get().catch(() => ({ docs: [] })), C(schoolId, 'students').select('name', 'admissionNo', 'guardianName', 'guardianPhone', 'status').get()]);
    return { classes: Object.fromEntries(cl.docs.map((d) => [d.id, String(d.data().name || d.id)])), sections: Object.fromEntries(se.docs.map((d) => [d.id, String(d.data().name || d.id)])),
      students: new Map(st.docs.map((d) => [d.id, d.data()])), classOrder: cl.docs.map((d) => ({ id: d.id, name: String(d.data().name || d.id), order: Number(d.data().order) || 0 })) };
  }
  function pickYear(years, yearId) { const y = years.find((x) => x.id === yearId) || activeYear(years); if (!y) throw fail('failed-precondition', 'Create an academic year first.'); return y; }
  async function status(ctx) {
    const [s, years] = await Promise.all([settingsOf(ctx.schoolId), yearsOf(ctx.schoolId)]); const act = activeYear(years);
    return { enabled: s.enabled === true, enabledAt: s.enabledAt ? s.enabledAt.toDate().toISOString() : '', backup: s.backup || '', role: ctx.role, canWrite: ctx.role === 'owner',
      years: years.map((y) => ({ id: y.id, label: y.label || y.id, startDate: y.startDate, endDate: y.endDate, status: y.status || '' })).sort((a, b) => (a.startDate < b.startDate ? 1 : -1)),
      activeYearId: act ? act.id : '', today: todayIST(), lateFee: s.lateFee || { on: false }, categories: CATEGORIES.concat(s.categories || []), categoryNames: { ...CATEGORY_NAMES, ...Object.fromEntries((s.categories || []).map((c) => [c, c])) } };
  }
  async function requireOn(schoolId) { if (!(await enabledOf(schoolId))) throw fail('failed-precondition', 'Switch on the Financial Centre first.'); }
  async function overview(ctx, d) {
    await requireOn(ctx.schoolId);
    const years = await yearsOf(ctx.schoolId); const year = pickYear(years, d.yearId); const today = todayIST();
    const from = DATE.test(String(d.from || '')) ? d.from : ''; const to = DATE.test(String(d.to || '')) ? d.to : '';
    const [studs, pays, refs, nm] = await Promise.all([C(ctx.schoolId, 'finStudents').where('yearId', '==', year.id).get(), C(ctx.schoolId, 'payments').where('date', '>=', addDays(year.startDate, -400)).get(),
      C(ctx.schoolId, 'finRefunds').where('status', '==', 'done').get().catch(() => ({ docs: [] })), names(ctx.schoolId)]);
    const students = studs.docs.map((x) => x.data()).filter((s) => !d.classId || s.classId === d.classId).filter((s) => !d.sectionId || s.sectionId === d.sectionId);
    const ids = new Set(students.map((s) => s.studentId));
    const payments = pays.docs.map((x) => x.data()).filter((p) => (!d.classId && !d.sectionId) || ids.has(p.studentId)).filter((p) => !d.method || p.method === d.method);
    const out = overviewOf({ students, payments, refunds: refs.docs.map((x) => x.data()), today, year, from, to, classNames: nm.classes });
    out.recent = out.recent.map((r) => ({ ...r, name: String((nm.students.get(r.studentId) || {}).name || r.studentId) }));
    return { ...out, year: { id: year.id, label: year.label || year.id, startDate: year.startDate, endDate: year.endDate }, today, refreshedAt: new Date().toISOString() };
  }
  async function students(ctx, d) {
    await requireOn(ctx.schoolId);
    const years = await yearsOf(ctx.schoolId); const year = pickYear(years, d.yearId);
    const [studs, nm] = await Promise.all([C(ctx.schoolId, 'finStudents').where('yearId', '==', year.id).get(), names(ctx.schoolId)]);
    const rows = studs.docs.map((x) => x.data()).map((s) => { const st = nm.students.get(s.studentId) || {};
      return { studentId: s.studentId, name: String(st.name || s.studentId), admissionNo: String(st.admissionNo || ''), guardianName: String(st.guardianName || ''), classId: s.classId, className: nm.classes[s.classId] || s.classId,
        sectionId: s.sectionId, sectionName: nm.sections[s.sectionId] || s.sectionId, netPaise: s.netPaise, paidPaise: s.paidPaise, balancePaise: s.balancePaise, overduePaise: s.overduePaise, advancePaise: s.advancePaise,
        concessionPaise: s.concessionPaise, status: s.status, nextDueOn: s.nextDueOn || '', oldestOverdueOn: s.oldestOverdueOn || '' }; });
    rows.sort((a, b) => a.className.localeCompare(b.className, 'en', { numeric: true }) || a.name.localeCompare(b.name));
    return { year: { id: year.id, label: year.label || year.id }, rows, classes: nm.classOrder };
  }
  async function student(ctx, d) {
    await requireOn(ctx.schoolId);
    const studentId = String(d.studentId || ''); if (!ID.test(studentId)) throw fail('invalid-argument', 'Choose a student.');
    return profileOf(ctx.schoolId, studentId, false);
  }
  // A student's full financial profile across every year (B001 to B015). forFamily hides staff names and notes.
  async function profileOf(schoolId, studentId, forFamily) {
    const [stu, enrs, years, nm] = await Promise.all([S(schoolId, 'students/' + studentId).get(), C(schoolId, 'enrollments').where('studentId', '==', studentId).get(), yearsOf(schoolId), names(schoolId)]);
    if (!stu.exists) throw fail('not-found', 'Student not found.');
    const today = todayIST(); const out = [];
    const yearIds = [...new Set(enrs.docs.map((x) => x.data().yearId))].filter((y) => years.some((x) => x.id === y));
    for (const yearId of yearIds.sort().reverse()) {
      const r = await studentRecords(schoolId, studentId, yearId);
      const led = computeLedger({ bills: r.bills, concessions: r.concessions, adjustments: r.adjustments, writeOffs: r.writeOffs, payments: r.payments, refunds: r.refunds, today });
      const bills = led.bills.map((b) => ({ id: b.id, name: b.name, category: b.category, dueOn: b.dueOn, grossPaise: b.grossPaise, concessionPaise: b.concessionPaise, adjustPaise: b.adjustPaise, netPaise: b.netPaise,
        writtenOffPaise: b.writtenOffPaise, paidPaise: b.paidPaise, balancePaise: b.balancePaise, overduePaise: b.overduePaise, state: b.state, source: b.source }));
      const timeline = [
        ...bills.map((b) => ({ date: b.dueOn, kind: 'due', text: b.name + ' due', paise: b.netPaise })),
        ...r.payments.map((p) => ({ date: p.date, kind: p.voided === true ? 'void' : p.status === 'pending' ? 'pending' : p.status === 'bounced' ? 'bounced' : 'paid',
          text: (p.voided === true ? 'Reversed receipt ' : p.status === 'pending' ? 'Cheque received, waiting to clear, ' : p.status === 'bounced' ? 'Cheque bounced, ' : 'Paid, receipt ') + (p.finReceiptNo || p.receiptNo) + ' (' + (METHOD[p.method] || p.method) + ')', paise: p.amountPaise })),
        ...r.refunds.map((x) => ({ date: String(x.date || ''), kind: 'refund', text: 'Refund' + (x.creditNoteNo ? ', credit note ' + x.creditNoteNo : ''), paise: -x.paise })),
        ...r.concessions.map((c) => ({ date: String(c.givenOn || ''), kind: 'concession', text: 'Concession' + (c.kind ? ' - ' + c.kind : ''), paise: c.amountPaise })),
        ...r.adjustments.map((a) => ({ date: String(a.date || ''), kind: 'adjust', text: 'Adjustment' + (forFamily ? '' : ': ' + a.reason), paise: a.paise })),
      ].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      const monthsMap = {};
      for (const b of bills) { const m = b.dueOn.slice(0, 7); const t = monthsMap[m] || (monthsMap[m] = { month: m, netPaise: 0, paidPaise: 0, balancePaise: 0, overduePaise: 0 }); t.netPaise += b.netPaise; t.paidPaise += b.paidPaise; t.balancePaise += b.balancePaise; t.overduePaise += b.overduePaise; }
      out.push({ yearId, label: (r.year || {}).label || yearId, startDate: (r.year || {}).startDate, endDate: (r.year || {}).endDate, classId: (r.enrollment || {}).classId || '', className: nm.classes[(r.enrollment || {}).classId] || '',
        sectionName: nm.sections[(r.enrollment || {}).sectionId] || '', totals: led.totals, bills, timeline,
        months: Object.values(monthsMap).sort((a, b) => (a.month < b.month ? -1 : 1)).map((m) => ({ ...m, state: m.balancePaise === 0 ? 'paid' : m.overduePaise > 0 ? 'overdue' : m.paidPaise > 0 ? 'part' : m.month <= today.slice(0, 7) ? 'due' : 'upcoming' })),
        payments: r.payments.map((p) => ({ id: p.id, receiptNo: p.finReceiptNo || p.receiptNo, date: p.date, method: p.method, paise: p.amountPaise, voided: p.voided === true, status: p.status || 'posted', hasReceipt: !!p.finReceiptNo || p.status === 'pending' })).sort((a, b) => (a.date < b.date ? 1 : -1)),
        concessions: r.concessions.map((c) => ({ givenOn: c.givenOn, kind: c.kind, paise: c.amountPaise })),
        adjustments: forFamily ? [] : r.adjustments.map((a) => ({ billId: a.billId, paise: a.paise, reason: a.reason, date: a.date, byEmail: a.byEmail || '' })),
        deadlines: bills.filter((b) => b.balancePaise > 0).map((b) => ({ name: b.name, dueOn: b.dueOn, balancePaise: b.balancePaise, overdue: b.dueOn < today })) });
    }
    const s = stu.data();
    const priorDuePaise = sum(out.slice(1), (y) => y.totals.balancePaise);
    return { student: { studentId, name: String(s.name || ''), admissionNo: String(s.admissionNo || ''), guardianName: forFamily ? '' : String(s.guardianName || ''), status: String(s.status || '') }, years: out, today, priorDuePaise,
      lifetime: { netPaise: sum(out, (y) => y.totals.netPaise), paidPaise: sum(out, (y) => y.totals.paidPaise), balancePaise: sum(out, (y) => y.totals.balancePaise), advancePaise: sum(out, (y) => y.totals.advancePaise) } };
  }
  async function classes(ctx, d) {
    await requireOn(ctx.schoolId);
    const years = await yearsOf(ctx.schoolId); const year = pickYear(years, d.yearId);
    const [studs, pays, nm] = await Promise.all([C(ctx.schoolId, 'finStudents').where('yearId', '==', year.id).get(), C(ctx.schoolId, 'payments').where('yearId', '==', year.id).get(), names(ctx.schoolId)]);
    return { year: { id: year.id, label: year.label || year.id, startDate: year.startDate, endDate: year.endDate }, classes: classesOf({ students: studs.docs.map((x) => x.data()), payments: pays.docs.map((x) => x.data()), year, classNames: nm.classes, sectionNames: nm.sections }) };
  }

  // ---------- fee structures (D001 to D010) ----------
  async function structures(ctx, d) {
    const [years, nm, s] = await Promise.all([yearsOf(ctx.schoolId), names(ctx.schoolId), settingsOf(ctx.schoolId)]); const year = pickYear(years, d.yearId);
    const st = await C(ctx.schoolId, 'finStructures').where('yearId', '==', year.id).get();
    return { year: { id: year.id, label: year.label || year.id, startDate: year.startDate, endDate: year.endDate }, classes: nm.classOrder.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'en', { numeric: true })),
      structures: st.docs.map((x) => ({ id: x.id, ...x.data(), updatedAt: x.data().updatedAt ? x.data().updatedAt.toDate().toISOString() : '' })), categories: CATEGORIES.concat(s.categories || []),
      lateFee: s.lateFee || { on: false } };
  }
  // What saving this structure would do to bills already issued: how many students, new bills, changed unpaid bills, paid bills that stay as they are.
  async function impactOf(schoolId, year, classId, heads) {
    const [enr, billsSnap, others] = await Promise.all([C(schoolId, 'enrollments').where('yearId', '==', year.id).get(), C(schoolId, 'finBills').where('yearId', '==', year.id).get(), C(schoolId, 'enrollments').get()]);
    const placed = enr.docs.map((x) => x.data()).filter((e) => e.classId === classId);
    const have = new Map(billsSnap.docs.map((x) => [x.id, x.data()]));
    let newBills = 0; let changedUnpaid = 0; let lockedPaid = 0; let removedUnpaid = 0;
    for (const e of placed) {
      const isNew = !others.docs.some((x) => x.data().studentId === e.studentId && x.data().yearId < year.id);
      const want = billsFor({ yearId: year.id, year, classId, sectionId: e.sectionId, studentId: e.studentId, heads, isNew });
      const ids = new Set(want.map((b) => b.id));
      for (const b of want) { const h = have.get(b.id); if (!h) newBills += 1; else if (h.grossPaise !== b.grossPaise || h.dueOn !== b.dueOn || h.name !== b.name) { if (h.paidPaise > 0) lockedPaid += 1; else changedUnpaid += 1; } }
      for (const [id, h] of have) if (h.studentId === e.studentId && h.source === 'structure' && h.status !== 'cancelled' && !ids.has(id)) { if (h.paidPaise > 0) lockedPaid += 1; else removedUnpaid += 1; }
    }
    return { students: placed.length, newBills, changedUnpaid, removedUnpaid, lockedPaid };
  }
  async function structureSave(ctx, d) {
    const years = await yearsOf(ctx.schoolId); const year = years.find((y) => y.id === String(d.yearId || '')); if (!year) throw fail('invalid-argument', 'Choose the academic year.');
    const classId = String(d.classId || ''); if (!ID.test(classId) || !(await S(ctx.schoolId, 'classes/' + classId).get()).exists) throw fail('invalid-argument', 'Choose a class.');
    const s = await settingsOf(ctx.schoolId); const n = normalizeHeads(d.heads, year, s.categories || []); if (n.error) throw fail('invalid-argument', n.error);
    const ref = S(ctx.schoolId, 'finStructures/' + year.id + '_' + classId);
    const version = await db.runTransaction(async (tx) => { const cur = await tx.get(ref); const v = ((cur.exists ? cur.data().version : 0) || 0) + 1;
      tx.set(ref, { yearId: year.id, classId, heads: n.heads, version: v, updatedAt: Timestamp.now(), updatedBy: ctx.uid });
      tx.set(C(ctx.schoolId, 'finStructureLog').doc(), { yearId: year.id, classId, version: v, heads: n.heads, by: ctx.uid, byEmail: ctx.email, at: Timestamp.now(), note: String(d.note || '').slice(0, 200) }); return v; });
    await audit(ctx.schoolId, ctx.uid, 'fee-structure-save', { yearId: year.id, classId, version, heads: n.heads.length });
    return { version, impact: await impactOf(ctx.schoolId, year, classId, n.heads) };
  }
  async function structureApply(ctx, d) {
    await requireOn(ctx.schoolId);
    const years = await yearsOf(ctx.schoolId); const year = years.find((y) => y.id === String(d.yearId || '')); if (!year) throw fail('invalid-argument', 'Choose the academic year.');
    const classId = String(d.classId || ''); const enr = await C(ctx.schoolId, 'enrollments').where('yearId', '==', year.id).get();
    let created = 0; let updated = 0; let cancelled = 0; let students = 0;
    for (const x of enr.docs) { const e = x.data(); if (classId && e.classId !== classId) continue; const r = await issueStudent(ctx.schoolId, year.id, e.studentId, { updateUnpaid: d.updateUnpaid === true, years, uid: ctx.uid });
      created += r.created; updated += r.updated; cancelled += r.cancelled; students += 1; await recompute(ctx.schoolId, e.studentId, year.id); }
    await audit(ctx.schoolId, ctx.uid, 'fee-bills-issue', { yearId: year.id, classId: classId || 'all', created, updated, cancelled, updateUnpaid: d.updateUnpaid === true });
    return { students, created, updated, cancelled };
  }
  async function structureCopy(ctx, d) {
    const years = await yearsOf(ctx.schoolId); const from = years.find((y) => y.id === String(d.fromYearId || '')); const to = years.find((y) => y.id === String(d.toYearId || ''));
    if (!from || !to || from.id === to.id) throw fail('invalid-argument', 'Choose two different academic years.');
    const [src, dst] = await Promise.all([C(ctx.schoolId, 'finStructures').where('yearId', '==', from.id).get(), C(ctx.schoolId, 'finStructures').where('yearId', '==', to.id).get()]);
    const taken = new Set(dst.docs.map((x) => x.data().classId)); const shift = dayNum(to.startDate) - dayNum(from.startDate); let copied = 0; let skipped = 0;
    const moveDate = (dt) => (DATE.test(String(dt || '')) ? addDays(dt, shift) : dt);
    for (const x of src.docs) {
      const st = x.data(); if (taken.has(st.classId) && d.overwrite !== true) { skipped += 1; continue; }
      const heads = (st.heads || []).map((h) => ({ ...h, ...(h.dueOn ? { dueOn: moveDate(h.dueOn) } : {}), ...(h.installments ? { installments: h.installments.map((i) => ({ ...i, dueOn: moveDate(i.dueOn) })) } : {}), ...(h.optional ? { studentIds: [] } : {}) }));
      await structureSave({ ...ctx }, { yearId: to.id, classId: st.classId, heads: heads.map(headToInput), note: 'Copied from ' + (from.label || from.id) }); copied += 1;
    }
    return { copied, skipped };
  }
  async function structureLog(ctx, d) {
    const q = await C(ctx.schoolId, 'finStructureLog').where('yearId', '==', String(d.yearId || '')).get();
    return { versions: q.docs.map((x) => x.data()).filter((v) => !d.classId || v.classId === d.classId).sort((a, b) => b.version - a.version || (a.at < b.at ? 1 : -1)).slice(0, 50)
      .map((v) => ({ classId: v.classId, version: v.version, heads: v.heads, byEmail: v.byEmail || '', at: v.at ? v.at.toDate().toISOString() : '', note: v.note || '' })) };
  }
  async function settingsSave(ctx, d) {
    const patch = {};
    if (d.lateFee !== undefined) { const r = normalizeLateRule(d.lateFee); if (r.error) throw fail('invalid-argument', r.error); patch.lateFee = r; }
    if (d.categories !== undefined) { const list = [...new Set((Array.isArray(d.categories) ? d.categories : []).map((c) => keyOf(c)).filter((c) => c && !CATEGORIES.includes(c)))].slice(0, 20); patch.categories = list; }
    await S(ctx.schoolId, 'finSettings/main').set(patch, { merge: true });
    if (patch.lateFee) await db.doc('finSchools/' + ctx.schoolId).set({ lateOn: patch.lateFee.on, at: Timestamp.now() }, { merge: true });
    await audit(ctx.schoolId, ctx.uid, 'finance-settings', patch); return { saved: true };
  }

  // ---------- individual adjustments and extra charges (B011) ----------
  async function adjust(ctx, d) {
    await requireOn(ctx.schoolId);
    const studentId = String(d.studentId || ''); const reason = String(d.reason || '').trim().slice(0, 200);
    if (!ID.test(studentId)) throw fail('invalid-argument', 'Choose a student.'); if (reason.length < 3) throw fail('invalid-argument', 'Write the reason for this change.');
    const amount = Number(d.amount); if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 10000000) throw fail('invalid-argument', 'Enter the change in whole rupees (minus to reduce).');
    if (d.billId) {
      const bill = await S(ctx.schoolId, 'finBills/' + String(d.billId)).get(); if (!bill.exists || bill.data().studentId !== studentId) throw fail('not-found', 'That bill was not found.');
      const b = bill.data(); if (amount < 0 && b.netPaise + amount * 100 < (b.paidPaise || 0)) throw fail('failed-precondition', 'You cannot reduce a bill below what is already paid on it. Record a refund instead.');
      await C(ctx.schoolId, 'finAdjust').add({ studentId, yearId: b.yearId, billId: bill.id, paise: amount * 100, reason, date: todayIST(), by: ctx.uid, byEmail: ctx.email, at: Timestamp.now() });
      await audit(ctx.schoolId, ctx.uid, 'fee-adjust', { studentId, billId: bill.id, rupees: amount, reason }); await recompute(ctx.schoolId, studentId, b.yearId); return { done: true };
    }
    if (amount < 0) throw fail('invalid-argument', 'Choose the bill to reduce.');
    const years = await yearsOf(ctx.schoolId); const year = years.find((y) => y.id === String(d.yearId || '')) || activeYear(years); const enr = await S(ctx.schoolId, 'enrollments/' + year.id + '_' + studentId).get();
    if (!enr.exists) throw fail('failed-precondition', 'This student is not placed in a class in that year.');
    const dueOn = DATE.test(String(d.dueOn || '')) ? d.dueOn : todayIST(); const name = String(d.name || 'Extra charge').trim().slice(0, 60) || 'Extra charge';
    const ref = C(ctx.schoolId, 'finBills').doc(year.id + '_' + studentId + '_extra_' + Date.now().toString(36));
    await ref.set({ studentId, yearId: year.id, classId: enr.data().classId, sectionId: enr.data().sectionId || '', headKey: 'extra', name, category: CATEGORIES.includes(d.category) ? d.category : 'other', dueOn, grossPaise: amount * 100,
      source: 'manual', reason, by: ctx.uid, byEmail: ctx.email, status: 'issued', issuedAt: Timestamp.now(), version: 1 });
    await audit(ctx.schoolId, ctx.uid, 'fee-extra-charge', { studentId, rupees: amount, name, reason }); await recompute(ctx.schoolId, studentId, year.id); return { done: true, billId: ref.id };
  }

  // ---------- late fees, once a day ----------
  async function lateSweep() {
    const today = todayIST(); const schools = await db.collection('finSchools').where('lateOn', '==', true).get(); let changed = 0;
    for (const s of schools.docs) {
      if (s.data().enabled !== true) continue; const schoolId = s.id; const set = await settingsOf(schoolId); const rule = set.lateFee; if (!rule || rule.on !== true) continue;
      const open = await C(schoolId, 'finBills').where('balancePaise', '>', 0).get(); const touched = new Set();
      for (const d of open.docs) {
        const b = { id: d.id, ...d.data() }; if (b.category === 'late' || b.status === 'cancelled' || !(b.dueOn < today)) continue;
        const fee = lateFeeFor(b, rule, today); if (!fee) continue; const ref = S(schoolId, 'finBills/' + b.id + '_late'); const cur = await ref.get();
        if (cur.exists && (cur.data().grossPaise >= fee || cur.data().paidPaise > 0)) continue;
        await ref.set({ studentId: b.studentId, yearId: b.yearId, classId: b.classId, sectionId: b.sectionId || '', headKey: 'late', name: 'Late fee - ' + b.name, category: 'late', dueOn: today, grossPaise: fee, source: 'late', forBill: b.id, status: 'issued', issuedAt: cur.exists ? cur.data().issuedAt : Timestamp.now() }, { merge: true });
        touched.add(b.yearId + '|' + b.studentId); changed += 1;
      }
      for (const k of touched) { const [y, st] = k.split('|'); await recompute(schoolId, st, y); }
    }
    return { changed };
  }

  // ---------- triggers ----------
  async function onSourceChange(schoolId, studentId, yearId, { issue = false, newPayment = null } = {}) {
    if (!ID.test(String(studentId || '')) || !ID.test(String(yearId || ''))) return null;
    if (!(await enabledOf(schoolId))) return null;
    if (issue) await issueStudent(schoolId, yearId, studentId, {});
    const totals = await recompute(schoolId, studentId, yearId);
    // A payment that arrived another way (online, the old form) gets its numbered receipt automatically (I001). Payments recorded in the Financial Centre already have one.
    if (newPayment && newPayment.data && newPayment.data.source !== 'finance' && newPayment.data.voided !== true && !NOT_COLLECTED.includes(newPayment.data.status) && !newPayment.data.finReceiptNo) {
      try { await issueReceipt(schoolId, newPayment.id, { by: 'system' }); } catch (error) { logger.warn('Receipt not issued', { schoolId, paymentId: newPayment.id, message: error.message }); }
    }
    return totals;
  }
  async function onConcession(schoolId, data) {
    if (!data || !ID.test(String(data.studentId || '')) || !(await enabledOf(schoolId))) return null;
    const years = await yearsOf(schoolId); const y = data.yearId ? years.find((x) => x.id === data.yearId) : yearForDate(years, String(data.givenOn || '')) || activeYear(years);
    return y ? recompute(schoolId, data.studentId, y.id) : null;
  }
  async function onRider(schoolId, studentId) {
    if (!ID.test(String(studentId || '')) || !(await enabledOf(schoolId))) return null;
    const years = await yearsOf(schoolId); const y = activeYear(years); if (!y) return null;
    const rider = await S(schoolId, 'transportRiders/' + studentId).get(); const billRef = S(schoolId, 'finBills/' + y.id + '_' + studentId + '_transport_once'); const cur = await billRef.get();
    if (!rider.exists || !rider.data().months) { if (cur.exists && !(cur.data().paidPaise > 0) && cur.data().status !== 'cancelled') await billRef.update({ status: 'cancelled', cancelledAt: Timestamp.now(), cancelledBy: 'transport' }); }
    else await issueStudent(schoolId, y.id, studentId, { updateUnpaid: true, years });
    return recompute(schoolId, studentId, y.id);
  }

  // ---------- parent / student portal ----------
  async function mine(request, familyOf) {
    const f = await familyOf(request);
    if (!(await enabledOf(f.schoolId))) return { enabled: false };
    const want = String((request.data || {}).receiptNo || '');
    if (want) {
      if (!/^[A-Za-z0-9-]{3,40}$/.test(want)) throw fail('invalid-argument', 'Choose a receipt.');
      const pay = await S(f.schoolId, 'payments/' + want).get(); const no = pay.exists ? (pay.data().finReceiptNo || (pay.data().status === 'pending' ? 'ACK-' + want : want)) : want;
      const r = await S(f.schoolId, 'finReceipts/' + no).get(); if (!r.exists || r.data().studentId !== f.studentId) throw fail('not-found', 'This receipt is not ready yet. Ask the school office.');
      return { enabled: true, receipt: await receiptData(f.schoolId, no, { copy: 'duplicate' }) };
    }
    const p = await profileOf(f.schoolId, f.studentId, true);
    return { enabled: true, ...p };
  }
  // For online payment: what the family owes per year when the ledger is on (rupees, like the old way), or null to use the old way.
  async function owedForGateway(schoolId, studentId) {
    if (!(await enabledOf(schoolId))) return null;
    const q = await C(schoolId, 'finStudents').where('studentId', '==', studentId).get();
    return q.docs.map((x) => x.data()).sort((a, b) => (a.yearId < b.yearId ? 1 : -1)).map((s) => ({ yearId: s.yearId, due: s.netPaise / 100, paid: s.paidPaise / 100, balance: Math.max(0, s.balancePaise) / 100 }));
  }


  // ================= Batch 2: transactions, receipts, refunds, Razorpay sync / settlements / health =================
  const gateway = deps.gateway || null; const phoneOf = deps.phoneOf || (() => '');
  const RECORD_ROLES = ['owner', 'accountant'];
  const requireRole = (ctx, roles, text) => { if (!roles.includes(ctx.role)) throw fail('permission-denied', text || 'Only the owner or the fee office can do this.'); };
  const yearDigits = (y) => { const m = /^(\d{4})\s*[-\/]\s*(\d{2,4})$/.exec(String(y.label || '')); return m ? m[1].slice(2) + m[2].slice(-2) : String(y.id).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'X'; };
  // Atomic, school-wide receipt numbers per academic year: R2627-000001, R2627-000002, ... (credit notes CN2627-000001).
  async function nextNumber(tx, schoolId, year, kind) {
    const ref = S(schoolId, 'finCounters/' + kind + '-' + year.id); const cur = await tx.get(ref); const n = ((cur.exists ? cur.data().next : 0) || 0) + 1;
    tx.set(ref, { next: n, updatedAt: Timestamp.now() }, { merge: true }); return (kind === 'credit' ? 'CN' : 'R') + yearDigits(year) + '-' + String(n).padStart(6, '0');
  }
  const clean = (v, n = 60) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
  const METHODS = ['cash', 'upi', 'bank', 'cheque', 'card', 'other'];
  // Method details, checked by method. Returns { details, refKey } or { error }.
  function detailsOf(method, raw) {
    const d = raw && typeof raw === 'object' ? raw : {}; const out = {};
    if (method === 'upi') { out.utr = clean(d.utr, 30).replace(/\s+/g, ''); if (!/^[A-Za-z0-9]{6,30}$/.test(out.utr)) return { error: 'Enter the UPI UTR / reference number (6 to 30 letters or digits).' }; if (d.app) out.app = clean(d.app, 20); if (d.account) out.account = clean(d.account, 40); }
    else if (method === 'bank') { out.utr = clean(d.utr, 30).replace(/\s+/g, ''); if (!/^[A-Za-z0-9]{6,30}$/.test(out.utr)) return { error: 'Enter the bank transfer reference (UTR) number.' }; if (d.mode) out.mode = clean(d.mode, 10).toLowerCase(); if (d.senderBank) out.senderBank = clean(d.senderBank, 40); if (d.account) out.account = clean(d.account, 40); }
    else if (method === 'cheque') { out.chequeNo = clean(d.chequeNo, 12).replace(/\s+/g, ''); if (!/^\d{6}$/.test(out.chequeNo)) return { error: 'Enter the 6-digit cheque number.' }; out.chequeDate = clean(d.chequeDate, 10); if (!DATE.test(out.chequeDate)) return { error: 'Enter the date written on the cheque.' };
      out.bankName = clean(d.bankName, 40); if (out.bankName.length < 2) return { error: 'Enter the bank the cheque is drawn on.' }; out.chequeStatus = 'received'; }
    else if (method === 'card') { out.cardType = d.cardType === 'credit' ? 'credit' : 'debit'; out.last4 = String(d.last4 == null ? '' : d.last4).replace(/\s+/g, ''); if (out.last4 && !/^\d{4}$/.test(out.last4)) return { error: 'Card: enter only the last 4 digits.' }; if (d.network) out.network = clean(d.network, 12).toLowerCase(); out.posRef = clean(d.posRef, 30); }
    else if (method === 'other') { out.description = clean(d.description, 60); if (out.description.length < 2) return { error: 'Say how this was paid.' }; out.reference = clean(d.reference, 30); }
    const ref = out.utr || (method === 'cheque' ? out.chequeNo + ':' + out.bankName.toLowerCase() : '') || out.posRef || out.reference || '';
    return { details: out, refKey: ref ? method + ':' + ref.toLowerCase() : '' };
  }
  async function brandOf(schoolId) {
    const [sc, br] = await Promise.all([db.doc('schools/' + schoolId).get(), S(schoolId, 'settings/branding').get().catch(() => null)]); const v = sc.exists ? sc.data() : {};
    return { brand: { name: String(v.name || 'School'), address: String(v.address || ''), phone: String(v.phone || ''), email: String(v.contactEmail || v.email || ''), website: String(v.website || '') }, logo: br && br.exists ? String(br.data().logo || '') : '' };
  }
  const RCPT_METHOD = (p) => (p.method === 'card' ? ((p.details || {}).cardType === 'credit' ? 'credit_card' : 'debit_card') : p.method === 'online' ? 'other' : p.method);
  // The receipt saved on the server at the moment the payment counts: who paid, what it paid for, what is left. Later changes never rewrite it.
  async function issueReceipt(schoolId, paymentId, { by = 'system', kind = 'receipt', preset = '' } = {}) {
    const pref = S(schoolId, 'payments/' + paymentId); const pd = await pref.get(); if (!pd.exists) return null; const p = { id: pd.id, ...pd.data() };
    if (p.finReceiptNo && kind === 'receipt') return p.finReceiptNo;
    const years = await yearsOf(schoolId); const year = years.find((y) => y.id === p.yearId); if (!year) return null;
    const r = await studentRecords(schoolId, p.studentId, p.yearId); const today = todayIST();
    const led = computeLedger({ bills: r.bills, concessions: r.concessions, adjustments: r.adjustments, writeOffs: r.writeOffs, payments: r.payments, refunds: r.refunds, today });
    const alloc = led.allocations[p.id] || { items: [], advancePaise: 0 }; const byId = new Map(led.bills.map((b) => [b.id, b]));
    const [stu, nm, others] = await Promise.all([S(schoolId, 'students/' + p.studentId).get(), names(schoolId), C(schoolId, 'finStudents').where('studentId', '==', p.studentId).get()]);
    const sv = stu.exists ? stu.data() : {}; const paise = paiseOf(p.amount);
    const lines = alloc.items.map((x) => { const b = byId.get(x.billId) || {}; return { category: b.name || 'Fee', kind: b.headKey === 'late' ? 'late' : 'other', period: '', originalPaise: b.grossPaise, discountPaise: (b.concessionPaise || 0) - Math.min(0, b.adjustPaise || 0), netPaise: b.netPaise, amountPaise: x.paise, dueOn: b.dueOn }; });
    if (alloc.advancePaise > 0) lines.push({ category: 'Advance', kind: 'advance', amountPaise: alloc.advancePaise });
    const previousDuePaise = sum(others.docs.map((x) => x.data()).filter((x) => x.yearId < p.yearId), (x) => Math.max(0, x.balancePaise || 0));
    const isAck = kind === 'ack';
    const det = { ...(p.details || {}) }; if (p.method === 'online') { det.description = 'Paid online (Razorpay' + (p.gatewayMethod ? ', ' + p.gatewayMethod : '') + ')'; det.reference = p.gatewayPaymentId || ''; if (p.cardLast4) det.last4 = p.cardLast4; }
    if (p.method === 'cheque' && p.status !== 'pending') det.chequeStatus = det.chequeStatus || 'cleared';
    const token = crypto.randomBytes(18).toString('base64url');
    const number = await db.runTransaction(async (tx) => {
      const fresh = await tx.get(pref); if (!isAck && fresh.data().finReceiptNo) return fresh.data().finReceiptNo;
      const no = isAck ? 'ACK-' + p.id : preset || await nextNumber(tx, schoolId, year, 'receipt');
      const rec = { kind: isAck ? 'ack' : 'receipt', receiptNo: no, paymentId: p.id, studentId: p.studentId, yearId: p.yearId, yearLabel: year.label || year.id, paidOn: p.date, time: '', status: isAck ? 'pending' : 'posted', pendingKind: isAck ? 'clearance' : '',
        payStatus: led.totals.balancePaise > 0 ? 'partial' : alloc.advancePaise > 0 && !alloc.items.length ? 'advance' : 'paid',
        studentName: String(sv.name || p.studentId), studentCode: String(sv.admissionNo || ''), admissionNo: String(sv.admissionNo || ''), className: nm.classes[(r.enrollment || {}).classId] || '', batchName: nm.sections[(r.enrollment || {}).sectionId] ? 'Section ' + nm.sections[(r.enrollment || {}).sectionId] : '',
        guardianName: String(sv.guardianName || ''), guardianMobile: phoneOf(sv.guardianPhone), method: RCPT_METHOD(p), details: det, reference: det.utr || det.chequeNo || det.posRef || det.reference || '', note: clean(p.note, 120), collectedBy: clean(p.recordedByEmail || (p.method === 'online' ? 'Online' : ''), 60),
        amountPaise: paise, payableBeforePaise: led.totals.balancePaise + sum(alloc.items, (x) => x.paise), previousDuePaise, currentDuePaise: led.totals.balancePaise + sum(alloc.items, (x) => x.paise), balanceAfterPaise: led.totals.balancePaise,
        nextDueDate: led.totals.nextDueOn || '', lines, verifyToken: token, copies: 0, issuedAt: Timestamp.now(), issuedBy: by, layout: { size: 'a5' } };
      tx.set(S(schoolId, 'finReceipts/' + no), rec); tx.set(db.doc('finReceiptTokens/' + token), { schoolId, receiptNo: no, at: Timestamp.now() });
      if (!isAck) tx.update(pref, { finReceiptNo: no }); return no;
    });
    return number;
  }
  async function recordPayment(ctx, d) {
    requireRole(ctx, RECORD_ROLES); await requireOn(ctx.schoolId);
    const studentId = String(d.studentId || ''); if (!ID.test(studentId)) throw fail('invalid-argument', 'Choose a student.');
    const years = await yearsOf(ctx.schoolId); const year = years.find((y) => y.id === String(d.yearId || '')) || activeYear(years); if (!year) throw fail('failed-precondition', 'Create an academic year first.');
    const amount = Number(d.amount); if (!Number.isInteger(amount) || amount < 1 || amount > 10000000) throw fail('invalid-argument', 'Enter the amount in whole rupees.');
    const date = String(d.date || todayIST()); if (!DATE.test(date) || date > todayIST() || date < '2020-01-01') throw fail('invalid-argument', 'Choose a payment date up to today.');
    const method = String(d.method || ''); if (!METHODS.includes(method)) throw fail('invalid-argument', 'Choose how it was paid.');
    const det = detailsOf(method, d.details); if (det.error) throw fail('invalid-argument', det.error);
    const enr = await S(ctx.schoolId, 'enrollments/' + year.id + '_' + studentId).get(); if (!enr.exists) throw fail('failed-precondition', 'This student is not placed in a class in ' + (year.label || year.id) + '.');
    // Duplicate check (G010): same student, amount, method and date, or the same reference number anywhere in the school.
    const [mine, sameRef] = await Promise.all([C(ctx.schoolId, 'payments').where('studentId', '==', studentId).get(), det.refKey ? C(ctx.schoolId, 'payments').where('refKey', '==', det.refKey).get() : Promise.resolve({ docs: [] })]);
    const dups = [...mine.docs.filter((x) => { const v = x.data(); return v.voided !== true && v.status !== 'bounced' && Number(v.amount) === amount && v.method === method && v.date === date; }), ...sameRef.docs.filter((x) => x.data().voided !== true && x.data().status !== 'bounced')];
    if (dups.length && d.confirmDuplicate !== true) { const e = fail('already-exists', 'This looks like a payment already recorded: ' + [...new Set(dups.map((x) => (x.data().finReceiptNo || x.data().receiptNo) + ' (' + x.data().date + ', Rs ' + x.data().amount + ')'))].slice(0, 3).join(', ') + '. Check it, then tick "Record anyway" if it is really a second payment.'); throw e; }
    const pending = method === 'cheque';
    const id = await db.runTransaction(async (tx) => { const no = await nextNumber(tx, ctx.schoolId, year, 'receipt');
      tx.create(S(ctx.schoolId, 'payments/' + no), { studentId, yearId: year.id, amount, date, method, receiptNo: no, receivedBy: ctx.uid, status: pending ? 'pending' : 'posted', details: det.details, ...(det.refKey ? { refKey: det.refKey } : {}),
        note: clean(d.note, 120), recordedByEmail: ctx.email, recordedAt: Timestamp.now(), source: 'finance', ...(dups.length ? { duplicateConfirmed: true } : {}) }); return no; });
    await recompute(ctx.schoolId, studentId, year.id);
    await issueReceipt(ctx.schoolId, id, pending ? { by: ctx.uid, kind: 'ack' } : { by: ctx.uid, preset: id });
    await audit(ctx.schoolId, ctx.uid, 'fee-payment-record', { receiptNo: id, studentId, rupees: amount, method, pending, duplicateConfirmed: dups.length > 0 });
    return { receiptNo: id, pending, receipt: await receiptData(ctx.schoolId, pending ? 'ACK-' + id : id) };
  }
  async function receiptData(schoolId, no, { copy = '' } = {}) {
    const ref = S(schoolId, 'finReceipts/' + no); const r = await ref.get(); if (!r.exists) throw fail('not-found', 'Receipt not found.');
    if (copy === 'duplicate') await ref.update({ copies: (r.data().copies || 0) + 1, lastCopyAt: Timestamp.now() });
    const b = await brandOf(schoolId); const v = r.data();
    return { ...v, issuedAt: v.issuedAt ? v.issuedAt.toDate().toISOString() : '', brand: b.brand, institutionName: b.brand.name, logo: b.logo, verifyUrl: v.kind === 'receipt' ? 'https://azizschoolmanagementsystem.com/verify#sc.' + v.verifyToken : '', copies: (v.copies || 0) + (copy === 'duplicate' ? 1 : 0) };
  }
  async function receipt(ctx, d) {
    const no = String(d.receiptNo || ''); if (!/^[A-Za-z0-9-]{3,40}$/.test(no)) throw fail('invalid-argument', 'Choose a receipt.');
    let target = no; const pay = await S(ctx.schoolId, 'payments/' + no).get(); if (pay.exists && pay.data().finReceiptNo) target = pay.data().finReceiptNo; else if (pay.exists && pay.data().status === 'pending') target = 'ACK-' + no;
    if (!(await S(ctx.schoolId, 'finReceipts/' + target).get()).exists) { if (!pay.exists) throw fail('not-found', 'Receipt not found.'); if (pay.data().voided === true) throw fail('failed-precondition', 'This payment was reversed.'); requireRole(ctx, RECORD_ROLES); await requireOn(ctx.schoolId); target = await issueReceipt(ctx.schoolId, no, { by: ctx.uid }); }
    return receiptData(ctx.schoolId, target, { copy: d.copy === 'original' ? '' : 'duplicate' });
  }
  async function chequeStatus(ctx, d) {
    requireRole(ctx, RECORD_ROLES); await requireOn(ctx.schoolId);
    const ref = S(ctx.schoolId, 'payments/' + String(d.paymentId || '')); const p = await ref.get(); if (!p.exists || p.data().method !== 'cheque') throw fail('not-found', 'Cheque payment not found.');
    if (p.data().status !== 'pending') throw fail('failed-precondition', 'This cheque is already ' + (p.data().status === 'bounced' ? 'marked bounced.' : 'cleared.'));
    const to = d.status === 'bounced' ? 'bounced' : 'cleared'; const on = DATE.test(String(d.date || '')) ? d.date : todayIST();
    await ref.update({ status: to === 'cleared' ? 'posted' : 'bounced', 'details.chequeStatus': to, ['details.' + (to === 'cleared' ? 'clearedOn' : 'bouncedOn')]: on, ...(to === 'bounced' ? { bounceReason: clean(d.reason, 120) } : {}) });
    await recompute(ctx.schoolId, p.data().studentId, p.data().yearId);
    let receiptNo = '';
    if (to === 'cleared') { receiptNo = await issueReceipt(ctx.schoolId, p.id, { by: ctx.uid, preset: p.id }); await S(ctx.schoolId, 'finReceipts/ACK-' + p.id).update({ status: 'cleared' }).catch(() => {}); }
    else await S(ctx.schoolId, 'finReceipts/ACK-' + p.id).update({ status: 'bounced' }).catch(() => {});
    await audit(ctx.schoolId, ctx.uid, 'fee-cheque-' + to, { paymentId: p.id, on }); return { status: to, receiptNo };
  }
  async function reversePayment(ctx, d) {
    requireRole(ctx, ['owner'], 'Only the school owner can reverse a payment.'); await requireOn(ctx.schoolId);
    const reason = clean(d.reason, 200); if (reason.length < 3) throw fail('invalid-argument', 'Write why this payment is reversed.');
    const ref = S(ctx.schoolId, 'payments/' + String(d.paymentId || '')); const p = await ref.get(); if (!p.exists) throw fail('not-found', 'Payment not found.');
    if (p.data().method === 'online') throw fail('failed-precondition', 'An online payment cannot be reversed here: refund it instead, so the money goes back to the parent.');
    if (p.data().voided === true) return { already: true };
    const refunds = await C(ctx.schoolId, 'finRefunds').where('paymentId', '==', p.id).get(); if (refunds.docs.some((x) => x.data().status === 'done')) throw fail('failed-precondition', 'This payment has a refund. Reverse is not possible.');
    await ref.update({ voided: true, voidReason: reason, voidedBy: ctx.uid, voidedAt: Timestamp.now() });
    const no = p.data().finReceiptNo; if (no) await S(ctx.schoolId, 'finReceipts/' + no).update({ status: 'reversed', reverseReason: reason }).catch(() => {});
    await recompute(ctx.schoolId, p.data().studentId, p.data().yearId);
    await audit(ctx.schoolId, ctx.uid, 'fee-payment-reverse', { paymentId: p.id, receiptNo: no || p.id, rupees: p.data().amount, reason }); return { reversed: true };
  }
  // Refunds: anyone who records fees can ask; only the owner approves. An online payment goes back through Razorpay with the school's own keys.
  async function refundRequest(ctx, d) {
    requireRole(ctx, RECORD_ROLES); await requireOn(ctx.schoolId);
    const ref = S(ctx.schoolId, 'payments/' + String(d.paymentId || '')); const p = await ref.get(); if (!p.exists) throw fail('not-found', 'Payment not found.');
    const v = p.data(); if (v.voided === true || NOT_COLLECTED.includes(v.status)) throw fail('failed-precondition', 'Only a payment that counts can be refunded.');
    const amount = Number(d.amount); if (!Number.isInteger(amount) || amount < 1) throw fail('invalid-argument', 'Enter the refund in whole rupees.');
    const reason = clean(d.reason, 200); if (reason.length < 3) throw fail('invalid-argument', 'Write the reason for the refund.');
    const prior = await C(ctx.schoolId, 'finRefunds').where('paymentId', '==', p.id).get();
    const used = sum(prior.docs.map((x) => x.data()).filter((x) => ['requested', 'approved', 'done', 'processing'].includes(x.status)), (x) => x.paise);
    if (used + amount * 100 > paiseOf(v.amount)) throw fail('failed-precondition', 'The refund is more than what is left of this payment (Rs ' + (paiseOf(v.amount) - used) / 100 + ').');
    const doc = C(ctx.schoolId, 'finRefunds').doc();
    await doc.set({ studentId: v.studentId, yearId: v.yearId, paymentId: p.id, receiptNo: v.finReceiptNo || v.receiptNo, paise: amount * 100, reason, status: 'requested', route: v.method === 'online' ? 'razorpay' : 'manual',
      requestedBy: ctx.uid, requestedByEmail: ctx.email, requestedAt: Timestamp.now() });
    await audit(ctx.schoolId, ctx.uid, 'fee-refund-request', { refundId: doc.id, paymentId: p.id, rupees: amount, reason });
    if (ctx.role === 'owner' && d.approveNow === true) return refundDecide(ctx, { refundId: doc.id, approve: true, reference: d.reference, paidBy: d.paidBy });
    return { refundId: doc.id, status: 'requested' };
  }
  async function refundDecide(ctx, d) {
    requireRole(ctx, ['owner'], 'Only the school owner can approve a refund.'); await requireOn(ctx.schoolId);
    const ref = S(ctx.schoolId, 'finRefunds/' + String(d.refundId || '')); const r = await ref.get(); if (!r.exists) throw fail('not-found', 'Refund not found.');
    const v = r.data(); if (v.status !== 'requested') throw fail('failed-precondition', 'This refund is already ' + v.status + '.');
    if (d.approve !== true) { await ref.update({ status: 'rejected', decidedBy: ctx.uid, decidedAt: Timestamp.now(), decisionNote: clean(d.note, 200) }); await audit(ctx.schoolId, ctx.uid, 'fee-refund-reject', { refundId: r.id }); return { status: 'rejected' }; }
    const pay = (await S(ctx.schoolId, 'payments/' + v.paymentId).get()).data() || {}; const patch = { decidedBy: ctx.uid, decidedAt: Timestamp.now(), date: todayIST() };
    if (v.route === 'razorpay') {
      if (!gateway) throw fail('failed-precondition', 'Online refunds are not available.');
      const gw = await gateway.forSchool(ctx.schoolId);
      await ref.update({ status: 'processing', ...patch });
      try {
        const out = await gw.call('POST', '/payments/' + encodeURIComponent(pay.gatewayPaymentId) + '/refund', { amount: v.paise, speed: 'normal', notes: { kind: 'aziz-fee-refund', refundId: r.id, schoolId: ctx.schoolId }, receipt: r.id.slice(0, 40) });
        await ref.update({ status: 'done', gatewayRefundId: String(out.id || ''), gatewayStatus: String(out.status || ''), mode: gw.mode });
      } catch (e) { await ref.update({ status: 'requested', lastError: String(e.message || 'Razorpay refused').slice(0, 200) }); throw fail('failed-precondition', 'Razorpay did not make the refund: ' + String(e.message || 'try again').slice(0, 160)); }
    } else {
      const reference = clean(d.reference, 40); const paidBy = ['cash', 'bank', 'upi', 'cheque'].includes(d.paidBy) ? d.paidBy : 'cash';
      if (paidBy !== 'cash' && reference.length < 4) throw fail('invalid-argument', 'Enter the reference of the money paid back (UTR or cheque number).');
      await ref.update({ status: 'done', paidBy, reference, ...patch });
    }
    await recompute(ctx.schoolId, v.studentId, v.yearId);
    const note = await creditNote(ctx.schoolId, r.id, ctx.uid);
    const all = await C(ctx.schoolId, 'finRefunds').where('paymentId', '==', v.paymentId).get();
    if (pay.finReceiptNo && sum(all.docs.map((x) => x.data()).filter((x) => x.status === 'done'), (x) => x.paise) >= paiseOf(pay.amount)) await S(ctx.schoolId, 'finReceipts/' + pay.finReceiptNo).update({ status: 'refunded' }).catch(() => {});
    await audit(ctx.schoolId, ctx.uid, 'fee-refund-done', { refundId: r.id, paymentId: v.paymentId, rupees: v.paise / 100, route: v.route, creditNote: note });
    return { status: 'done', creditNote: note };
  }
  // A credit note for every refund that went out (I008): numbered like receipts, kept as it was.
  async function creditNote(schoolId, refundId, by) {
    const ref = S(schoolId, 'finRefunds/' + refundId); const r = await ref.get(); const v = r.data(); if (v.creditNoteNo) return v.creditNoteNo;
    const years = await yearsOf(schoolId); const year = years.find((y) => y.id === v.yearId) || activeYear(years); const stu = await S(schoolId, 'students/' + v.studentId).get();
    return db.runTransaction(async (tx) => { const fresh = await tx.get(ref); if (fresh.data().creditNoteNo) return fresh.data().creditNoteNo; const no = await nextNumber(tx, schoolId, year, 'credit');
      tx.set(S(schoolId, 'finReceipts/' + no), { kind: 'credit-note', receiptNo: no, refundId, paymentId: v.paymentId, againstReceipt: v.receiptNo, studentId: v.studentId, yearId: v.yearId, yearLabel: year.label || year.id, studentName: String((stu.data() || {}).name || v.studentId),
        admissionNo: String((stu.data() || {}).admissionNo || ''), amountPaise: v.paise, reason: v.reason, route: v.route, paidBy: v.paidBy || (v.route === 'razorpay' ? 'razorpay' : ''), reference: v.gatewayRefundId || v.reference || '', paidOn: v.date || todayIST(), status: 'issued', issuedAt: Timestamp.now(), issuedBy: by, copies: 0 });
      tx.update(ref, { creditNoteNo: no }); return no; });
  }
  async function refunds(ctx, d) {
    const q = await C(ctx.schoolId, 'finRefunds').get(); const nm = await names(ctx.schoolId);
    return { rows: q.docs.map((x) => ({ id: x.id, ...x.data() })).filter((x) => !d.status || x.status === d.status).map((x) => ({ id: x.id, studentId: x.studentId, name: String((nm.students.get(x.studentId) || {}).name || x.studentId), paymentId: x.paymentId, receiptNo: x.receiptNo,
      paise: x.paise, reason: x.reason, status: x.status, route: x.route, requestedByEmail: x.requestedByEmail || '', date: x.date || '', requestedAt: x.requestedAt ? x.requestedAt.toDate().toISOString() : '', creditNoteNo: x.creditNoteNo || '', lastError: x.lastError || '', source: x.source || '' }))
      .sort((a, b) => (a.requestedAt < b.requestedAt ? 1 : -1)) };
  }
  // Unified history (G001, G007, G009): payments with their status, refunds, and online attempts that were started but not paid.
  async function transactions(ctx, d) {
    await requireOn(ctx.schoolId);
    const today = todayIST(); const from = DATE.test(String(d.from || '')) ? d.from : addDays(today, -30); const to = DATE.test(String(d.to || '')) ? d.to : today;
    const [pays, refs, nm, attempts] = await Promise.all([C(ctx.schoolId, 'payments').where('date', '>=', from).get(), C(ctx.schoolId, 'finRefunds').get(), names(ctx.schoolId),
      gateway ? gateway.orders().where('tenant', '==', 'S_' + ctx.schoolId).get().catch(() => ({ docs: [] })) : Promise.resolve({ docs: [] })]);
    const nameOf = (id) => String((nm.students.get(id) || {}).name || id);
    const rows = [];
    for (const x of pays.docs) { const v = x.data(); if (v.date > to) continue; const st = v.voided === true ? 'reversed' : v.status === 'pending' ? 'pending' : v.status === 'bounced' ? 'bounced' : 'posted';
      rows.push({ kind: 'payment', id: x.id, date: v.date, receiptNo: v.finReceiptNo || v.receiptNo, studentId: v.studentId, name: nameOf(v.studentId), method: v.method, paise: paiseOf(v.amount), status: st,
        ref: (v.details || {}).utr || (v.details || {}).chequeNo || (v.details || {}).posRef || v.gatewayPaymentId || '', feePaise: v.gatewayFeePaise || 0, taxPaise: v.gatewayTaxPaise || 0, by: v.recordedByEmail || (v.method === 'online' ? 'Parent (online)' : ''), reason: v.voidReason || v.bounceReason || '' }); }
    for (const x of refs.docs) { const v = x.data(); const dt = v.date || (v.requestedAt ? new Date(v.requestedAt.toMillis() + 19800000).toISOString().slice(0, 10) : ''); if (dt < from || dt > to) continue;
      rows.push({ kind: 'refund', id: x.id, date: dt, receiptNo: v.creditNoteNo || v.receiptNo, studentId: v.studentId, name: nameOf(v.studentId), method: v.route === 'razorpay' ? 'online' : v.paidBy || 'cash', paise: -v.paise, status: 'refund-' + v.status, ref: v.gatewayRefundId || v.reference || '', by: v.requestedByEmail || '', reason: v.reason || '' }); }
    for (const x of attempts.docs) { const v = x.data(); if (v.status === 'paid') continue; const ms = v.createdAt && v.createdAt.toMillis ? v.createdAt.toMillis() : 0; const dt = new Date(ms + 19800000).toISOString().slice(0, 10); if (dt < from || dt > to) continue;
      rows.push({ kind: 'attempt', id: x.id, date: dt, receiptNo: '', studentId: v.studentId, name: nameOf(v.studentId), method: 'online', paise: v.amountPaise, status: v.status === 'expired' ? 'abandoned' : v.lastFailReason ? 'failed' : 'pending-online', ref: x.id, reason: v.lastFailReason || '', by: 'Parent (online)' }); }
    const qq = String(d.q || '').toLowerCase().trim();
    const out = rows.filter((r) => (!d.method || r.method === d.method) && (!d.status || r.status === d.status || (d.status === 'refund' && r.kind === 'refund')) && (!d.studentId || r.studentId === d.studentId)
      && (!qq || (r.name + ' ' + r.receiptNo + ' ' + r.ref + ' ' + r.studentId).toLowerCase().includes(qq))).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : String(a.receiptNo) < String(b.receiptNo) ? 1 : -1));
    const counted = out.filter((r) => r.kind === 'payment' && r.status === 'posted');
    return { from, to, rows: out.slice(0, 2000), more: out.length > 2000, totals: { collectedPaise: sum(counted, (r) => r.paise), refundedPaise: -sum(out.filter((r) => r.status === 'refund-done'), (r) => r.paise), pendingPaise: sum(out.filter((r) => r.status === 'pending'), (r) => r.paise),
      gatewayFeePaise: sum(counted, (r) => r.feePaise), gatewayTaxPaise: sum(counted, (r) => r.taxPaise), count: out.length, failed: out.filter((r) => ['failed', 'abandoned', 'pending-online', 'bounced'].includes(r.status)).length } };
  }
  // Razorpay sync (H006): finds captured payments the browser never confirmed, fills in fees and taxes, notes failures, and books refunds made in the Razorpay dashboard.
  async function syncSchool(schoolId) {
    if (!gateway) return { skipped: true }; const started = Date.now(); const gwRef = db.doc('payGateways/S_' + schoolId);
    let gw; try { gw = await gateway.forSchool(schoolId); } catch (e) { return { skipped: true, reason: e.message }; }
    const out = { checked: 0, recovered: 0, feesFilled: 0, failures: 0, dashboardRefunds: 0 };
    try {
      const fromSec = Math.floor(Date.now() / 1000) - 7 * 86400; const items = [];
      for (let skip = 0; skip < 500; skip += 100) { const page = await gw.call('GET', '/payments?count=100&skip=' + skip + '&from=' + fromSec); const list = (page && page.items) || []; items.push(...list); if (list.length < 100) break; }
      const mine = items.filter((p) => p.notes && p.notes.kind === 'aziz-fee' && p.notes.tenant === gw.key); out.checked = mine.length;
      for (const p of mine) {
        const pref = S(schoolId, 'payments/ON-' + String(p.id).replace(/^pay_/, '').slice(0, 20)); const cur = await pref.get();
        if ((p.status === 'captured' || p.status === 'authorized') && !cur.exists && p.order_id) { const r = await gateway.applyFromSync(p.order_id, p.id, schoolId); if (r) out.recovered += 1; continue; }
        if (p.status === 'failed' && p.order_id) { await gateway.orders().doc(p.order_id).set({ lastFailReason: String(p.error_description || p.error_reason || 'Payment failed').slice(0, 120), lastFailedAt: Timestamp.now() }, { merge: true }).catch(() => {}); out.failures += 1; }
        if (cur.exists) {
          const v = cur.data(); const patch = {};
          if (v.gatewayFeePaise === undefined && Number.isInteger(p.fee)) { patch.gatewayFeePaise = p.fee; patch.gatewayTaxPaise = Number(p.tax) || 0; patch.gatewayMethod = String(p.method || '').slice(0, 20); }
          if (Object.keys(patch).length) { await pref.update(patch); out.feesFilled += 1; }
          const refundedPaise = Number(p.amount_refunded || 0);
          if (refundedPaise > 0) { const ours = await C(schoolId, 'finRefunds').where('paymentId', '==', cur.id).get(); const known = sum(ours.docs.map((x) => x.data()).filter((x) => ['done', 'processing'].includes(x.status)), (x) => x.paise);
            if (refundedPaise > known) { const doc = C(schoolId, 'finRefunds').doc(); await doc.set({ studentId: v.studentId, yearId: v.yearId, paymentId: cur.id, receiptNo: v.finReceiptNo || v.receiptNo, paise: refundedPaise - known, reason: 'Refund made in the Razorpay dashboard', status: 'done', route: 'razorpay', source: 'razorpay-dashboard', date: todayIST(), requestedAt: Timestamp.now() });
              await recompute(schoolId, v.studentId, v.yearId); await creditNote(schoolId, doc.id, 'sync'); out.dashboardRefunds += 1; } }
        }
      }
      await gwRef.set({ health: { lastSyncAt: Timestamp.now(), ok: true, error: '', ms: Date.now() - started, ...out } }, { merge: true });
    } catch (e) { await gwRef.set({ health: { lastSyncAt: Timestamp.now(), ok: false, error: String(e.message || 'failed').slice(0, 200), ms: Date.now() - started } }, { merge: true }); out.error = e.message; }
    return out;
  }
  // Public check from the QR code (I006): only the school, number, date, amount, a short name and whether it still stands.
  async function verifyReceipt(request) {
    const token = String((request.data || {}).token || ''); const nf = () => fail('not-found', 'We could not find a receipt for this code.');
    if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) throw nf(); const t = await db.doc('finReceiptTokens/' + token).get(); if (!t.exists) throw nf();
    const { schoolId, receiptNo } = t.data(); const [r, sc] = await Promise.all([S(schoolId, 'finReceipts/' + receiptNo).get(), db.doc('schools/' + schoolId).get()]); if (!r.exists) throw nf();
    const v = r.data(); const parts = String(v.studentName || '').split(/\s+/).filter(Boolean);
    const status = v.status === 'posted' ? 'Paid' : v.status === 'reversed' ? 'Reversed' : v.status === 'refunded' ? 'Refunded' : String(v.status || '');
    return { valid: v.status === 'posted', status, schoolName: String((sc.data() || {}).name || 'School'), receiptNo: v.receiptNo, paidOn: v.paidOn, amountPaise: v.amountPaise, student: parts.length ? parts[0] + (parts[1] ? ' ' + parts[1][0] + '.' : '') : '' };
  }
  async function gatewaySync(ctx) { requireRole(ctx, RECORD_ROLES); await requireOn(ctx.schoolId); const r = await syncSchool(ctx.schoolId); if (r.skipped) throw fail('failed-precondition', 'Connect Razorpay on the Fees page first.'); await audit(ctx.schoolId, ctx.uid, 'fee-gateway-sync', r); return r; }
  async function syncAll() { const q = await db.collection('payGateways').get(); let n = 0; for (const x of q.docs) { if (!x.id.startsWith('S_') || x.data().enabled !== true) continue; const schoolId = x.id.slice(2); if (!(await enabledOf(schoolId))) continue; await syncSchool(schoolId); n += 1; } return { schools: n }; }
  // Health (H010): connection, mode, last sync, open and failed attempts, and (on request) a live key check.
  async function gatewayHealth(ctx, d) {
    const g = await db.doc('payGateways/S_' + ctx.schoolId).get(); if (!g.exists) return { connected: false };
    const v = g.data(); const h0 = v.health || {}; const orders = gateway ? await gateway.orders().where('tenant', '==', 'S_' + ctx.schoolId).get().catch(() => ({ docs: [] })) : { docs: [] };
    const weekAgo = Date.now() - 7 * 86400000; const recent = orders.docs.map((x) => x.data()).filter((o) => (o.createdAt && o.createdAt.toMillis ? o.createdAt.toMillis() : 0) > weekAgo);
    const out = { connected: true, keyId: v.keyId, mode: String(v.keyId).startsWith('rzp_live_') ? 'live' : 'test', enabled: v.enabled === true, connectedOn: v.connectedOn || '',
      lastSyncAt: h0.lastSyncAt ? h0.lastSyncAt.toDate().toISOString() : '', lastSyncOk: h0.ok === true, lastError: h0.error || '', lastResult: { checked: h0.checked || 0, recovered: h0.recovered || 0, feesFilled: h0.feesFilled || 0, failures: h0.failures || 0, dashboardRefunds: h0.dashboardRefunds || 0 },
      week: { started: recent.length, paid: recent.filter((o) => o.status === 'paid').length, open: recent.filter((o) => o.status === 'created').length, abandoned: recent.filter((o) => o.status === 'expired').length, failed: recent.filter((o) => o.lastFailReason && o.status !== 'paid').length } };
    out.week.successRate = out.week.started ? Math.round((out.week.paid / out.week.started) * 1000) / 10 : null;
    if (d.check === true && gateway) { const t0 = Date.now(); try { const gw = await gateway.forSchool(ctx.schoolId); await gw.call('GET', '/payments?count=1'); out.keyCheck = { ok: true, ms: Date.now() - t0 }; } catch (e) { out.keyCheck = { ok: false, error: String(e.message || '').slice(0, 160), ms: Date.now() - t0 }; } }
    return out;
  }
  // Settlements (H007) and charges (H008): what Razorpay paid into the school's bank, its fees and GST on them, matched to our payment records.
  async function settlements(ctx, d) {
    await requireOn(ctx.schoolId); if (!gateway) throw fail('failed-precondition', 'Razorpay is not available.');
    let gw; try { gw = await gateway.forSchool(ctx.schoolId); } catch { throw fail('failed-precondition', 'Connect Razorpay on the Fees page first.'); }
    const today = todayIST(); const from = DATE.test(String(d.from || '')) ? d.from : addDays(today, -30); const to = DATE.test(String(d.to || '')) ? d.to : today;
    if (dayNum(to) - dayNum(from) > 93) throw fail('invalid-argument', 'Choose up to three months at a time.');
    const toSec = (dt, end) => Math.floor(Date.parse(dt + (end ? 'T23:59:59+05:30' : 'T00:00:00+05:30')) / 1000);
    let list = []; let recon = []; let note = '';
    try { const page = await gw.call('GET', '/settlements?count=100&from=' + toSec(from) + '&to=' + toSec(to, true)); list = (page && page.items) || []; } catch (e) { note = 'Razorpay did not return settlements: ' + String(e.message || '').slice(0, 120); }
    for (const m of monthsBetween(from, to)) { try { const r = await gw.call('GET', '/settlements/recon/combined?year=' + m.slice(0, 4) + '&month=' + Number(m.slice(5, 7)) + '&count=1000'); recon.push(...((r && r.items) || [])); } catch { /* recon is optional; the list still shows */ } }
    const pays = await C(ctx.schoolId, 'payments').where('method', '==', 'online').get(); const ours = new Map(pays.docs.map((x) => [x.data().gatewayPaymentId, { id: x.id, ...x.data() }]));
    const rows = list.map((st) => { const items = recon.filter((r) => r.settlement_id === st.id); const mine = items.filter((r) => r.type === 'payment' && ours.has(r.entity_id));
      return { id: st.id, utr: st.utr || '', status: st.status, at: Number(st.created_at || 0) * 1000, amountPaise: Number(st.amount) || 0, feesPaise: Number(st.fees) || 0, taxPaise: Number(st.tax) || 0, items: items.length, ourPayments: mine.length, ourAmountPaise: sum(mine, (r) => Number(r.amount) || 0) }; });
    const settledIds = new Set(recon.filter((r) => r.type === 'payment' && r.settled).map((r) => r.entity_id));
    const inRange = [...ours.values()].filter((p) => p.voided !== true && p.date >= from && p.date <= to);
    const unsettled = inRange.filter((p) => !settledIds.has(p.gatewayPaymentId)).map((p) => ({ receiptNo: p.finReceiptNo || p.receiptNo, date: p.date, paise: paiseOf(p.amount), paymentId: p.gatewayPaymentId }));
    const refundsQ = await C(ctx.schoolId, 'finRefunds').where('route', '==', 'razorpay').get(); const refunded = sum(refundsQ.docs.map((x) => x.data()).filter((x) => x.status === 'done' && (x.date || '') >= from && (x.date || '') <= to), (x) => x.paise);
    const grossPaise = sum(inRange, (p) => paiseOf(p.amount)); const feesPaise = sum(inRange, (p) => p.gatewayFeePaise || 0); const taxPaise = sum(inRange, (p) => p.gatewayTaxPaise || 0);
    return { from, to, mode: gw.mode, note: note || (gw.mode === 'test' && !list.length ? 'Test mode: Razorpay does not settle test payments, so no settlements appear. Live payments are settled to your bank, usually in 2 working days.' : ''),
      settlements: rows, totals: { grossPaise, refundsPaise: refunded, feesPaise, taxPaise, netExpectedPaise: grossPaise - refunded - feesPaise, settledPaise: sum(rows, (r) => r.amountPaise), unsettledCount: unsettled.length, unsettledPaise: sum(unsettled, (u) => u.paise) }, unsettled: unsettled.slice(0, 200) };
  }

  const ACTIONS = { status: [status, false], preview: [preview, true], enable: [enable, true], disable: [disable, true], rebuild: [rebuild, true], overview: [overview, false], students: [students, false],
    student: [student, false], classes: [classes, false], structures: [structures, false], structureSave: [structureSave, true], structureApply: [structureApply, true], structureCopy: [structureCopy, true],
    structureLog: [structureLog, false], settingsSave: [settingsSave, true], adjust: [adjust, true],
    recordPayment: [recordPayment, false], receipt: [receipt, false], chequeStatus: [chequeStatus, false], reversePayment: [reversePayment, false], refundRequest: [refundRequest, false], refundDecide: [refundDecide, false],
    refunds: [refunds, false], transactions: [transactions, false], gatewaySync: [gatewaySync, false], gatewayHealth: [gatewayHealth, false], settlements: [settlements, false] };
  async function handle(request) {
    const d = request.data || {}; const a = ACTIONS[String(d.action || '')]; if (!a) throw fail('invalid-argument', 'Unknown action.');
    const ctx = await member(request, a[1]); return a[0](ctx, d);
  }
  return { handle, recompute, issueStudent, onSourceChange, onConcession, onRider, lateSweep, mine, owedForGateway, profileOf, planFrom, issueReceipt, syncAll, syncSchool, receiptData, verifyReceipt };
}
const METHOD = { cash: 'Cash', upi: 'UPI', bank: 'Bank', cheque: 'Cheque', online: 'Online (Razorpay)', card: 'Card' };
// A stored head back into the shape the owner sends (rupees), for copying a year.
function headToInput(h) {
  const x = { key: h.key, name: h.name, category: h.category, frequency: h.frequency, optional: h.optional === true, newOnly: h.newOnly === true };
  if (h.optional) x.studentIds = h.studentIds || [];
  if (h.frequency === 'installments') x.installments = (h.installments || []).map((i) => ({ dueOn: i.dueOn, amount: i.amountPaise / 100 }));
  else { x.amount = h.amountPaise / 100; if (h.dueDay) x.dueDay = h.dueDay; if (h.dueOn) x.dueOn = h.dueOn; }
  return x;
}

module.exports = { CATEGORIES, CATEGORY_NAMES, guessCategory, normalizeHead, normalizeHeads, billsFor, transportBillFor, computeLedger, lateFeeFor, normalizeLateRule, overviewOf, classesOf, oldWayBalance, headToInput, monthsBetween, makeSchoolFinance };
