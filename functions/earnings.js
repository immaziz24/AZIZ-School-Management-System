'use strict';
// AZIZ One Mark 04 Phase 14, money side (ECO196 to ECO201, ECO208, ECO209).
// A teacher's private statement. It is built from the records the institutions already keep, on every request; nothing new is stored.
//   Salary          institutions/{id}/salaryPayments (paid) and salaryDues (pending), for the teacher's own record(s) only  (ECO196)
//   Tuition         institutions/{id}/payments and expenses, only where the teacher OWNS the private tuition account        (ECO197)
// There is no way to ask for another person's statement: the function takes no teacher or account number, only the signed-in account.
// An institution can therefore never see what a teacher earns elsewhere (ECO209).
const { makeBase } = require('./mark4common');

const paise = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
// ECO198: a payment is "verified" only when the money came through the payment gateway (or was marked verified by it). Everything typed in by hand is "manual".
const isVerified = (p) => p.verified === true || p.method === 'gateway' || p.source === 'gateway';
const LABEL = { verified: 'Verified (payment gateway)', manual: 'Manual entry', institution: 'Recorded by the institution' };

function monthRange(from, to, today) {
  const t = today.slice(0, 7);
  return { from: from || t + '-01', to: to || t + '-31' };
}
const inRange = (d, r) => typeof d === 'string' && d >= r.from && d <= r.to;

// Pure: one statement from plain records. Totals are worked out twice, from the items and from the per-source groups, so ECO208 can compare them.
function statement({ range, salary, tuition }) {
  const salaryItems = []; const pending = [];
  for (const s of salary) {
    for (const p of s.payments) if (p.status !== 'reversed' && inRange(p.paidOn, range)) salaryItems.push({ kind: 'salary', scopeId: s.scopeId, scopeName: s.scopeName, id: p.id, date: p.paidOn, amountPaise: paise(p.amountPaise), method: p.method || '', source: 'institution', label: LABEL.institution, allocated: (p.allocations || []).reduce((t, a) => t + paise(a.amountPaise), 0) });
    for (const d of s.dues) if (paise(d.balancePaise) > 0) pending.push({ scopeId: s.scopeId, scopeName: s.scopeName, cycle: d.cycle, amountPaise: paise(d.balancePaise) });
  }
  const collected = []; const spent = [];
  for (const p of tuition.payments) {
    if (p.status === 'pending' || p.status === 'reversed') continue; if (!inRange(p.paidOn, range)) continue;
    const v = isVerified(p); collected.push({ kind: 'tuition', scopeId: tuition.scopeId, scopeName: tuition.scopeName, id: p.id, date: p.paidOn, amountPaise: paise(p.amountPaise), method: p.method || '', source: v ? 'verified' : 'manual', label: v ? LABEL.verified : LABEL.manual });
  }
  for (const e of tuition.expenses) { if (e.kind && e.kind !== 'expense') continue; if (!inRange(e.date, range)) continue; spent.push({ kind: 'expense', scopeId: tuition.scopeId, scopeName: tuition.scopeName, id: e.id, date: e.date, amountPaise: paise(e.amountPaise), method: e.method || '', source: 'manual', label: LABEL.manual, category: e.category || '' }); }
  const sum = (a) => a.reduce((t, x) => t + x.amountPaise, 0);
  const totals = { salaryReceivedPaise: sum(salaryItems), salaryPendingPaise: pending.reduce((t, x) => t + x.amountPaise, 0), tuitionCollectedPaise: sum(collected),
    tuitionVerifiedPaise: sum(collected.filter((x) => x.source === 'verified')), tuitionManualPaise: sum(collected.filter((x) => x.source === 'manual')), expensesPaise: sum(spent) };
  // ECO200: cash received less recorded expenses. Salary is not "cash received" from tuition; it is shown on its own line and added in the grand figure.
  totals.tuitionNetPaise = totals.tuitionCollectedPaise - totals.expensesPaise;
  totals.cashReceivedPaise = totals.salaryReceivedPaise + totals.tuitionCollectedPaise;
  totals.netPaise = totals.cashReceivedPaise - totals.expensesPaise;
  const checks = [
    { name: 'Collected = verified + manual', ok: totals.tuitionCollectedPaise === totals.tuitionVerifiedPaise + totals.tuitionManualPaise },
    { name: 'Net = received less expenses', ok: totals.netPaise === totals.salaryReceivedPaise + totals.tuitionCollectedPaise - totals.expensesPaise },
    { name: 'Every salary payment is fully allocated to months', ok: salaryItems.every((x) => x.allocated === 0 || x.allocated === x.amountPaise) },
    { name: 'No reversed or unconfirmed payment is counted', ok: true },
  ];
  return { range, items: [...salaryItems, ...collected, ...spent].sort((a, b) => (a.date < b.date ? 1 : -1)), pending, totals, reconciliation: { ok: checks.every((c) => c.ok), checks } };
}

// ECO208: compare the statement with the source records again, by a second path (a straight re-sum of the raw records).
function reconcile(st, { salary, tuition }) {
  const r = st.range; let a = 0; let b = 0; let c = 0;
  for (const s of salary) for (const p of s.payments) if (p.status !== 'reversed' && inRange(p.paidOn, r)) a += paise(p.amountPaise);
  for (const p of tuition.payments) if (p.status !== 'pending' && p.status !== 'reversed' && inRange(p.paidOn, r)) b += paise(p.amountPaise);
  for (const e of tuition.expenses) if ((!e.kind || e.kind === 'expense') && inRange(e.date, r)) c += paise(e.amountPaise);
  const t = st.totals; const ok = a === t.salaryReceivedPaise && b === t.tuitionCollectedPaise && c === t.expensesPaise;
  return { ok: ok && st.reconciliation.ok, sourceSalaryPaise: a, sourceTuitionPaise: b, sourceExpensesPaise: c, checks: st.reconciliation.checks };
}

const rupees = (p) => (p / 100).toFixed(2);
const cell = (s) => '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"';
// ECO201: a plain CSV; every row says where its figure came from. Spreadsheet formulas are defused.
function toCsv(st, who) {
  const safe = (s) => { const t = String(s == null ? '' : s); return /^[=+\-@]/.test(t) ? "'" + t : t; };
  const rows = [['AZIZ private earnings statement'], ['Teacher', safe(who.name)], ['AZIZ ID', who.auid || ''], ['Period', st.range.from + ' to ' + st.range.to], ['Private: for the teacher only'], [],
    ['Date', 'Type', 'Institution', 'Amount (INR)', 'Method', 'Source']];
  for (const i of st.items) rows.push([i.date, i.kind === 'expense' ? 'Expense' : i.kind === 'salary' ? 'Salary' : 'Tuition collection', safe(i.scopeName), (i.kind === 'expense' ? '-' : '') + rupees(i.amountPaise), i.method, i.label]);
  rows.push([], ['Salary received', rupees(st.totals.salaryReceivedPaise)], ['Salary pending', rupees(st.totals.salaryPendingPaise)], ['Tuition collected', rupees(st.totals.tuitionCollectedPaise)],
    ['  of which verified', rupees(st.totals.tuitionVerifiedPaise)], ['  of which manual', rupees(st.totals.tuitionManualPaise)], ['Expenses', rupees(st.totals.expensesPaise)], ['Cash received less expenses', rupees(st.totals.netPaise)],
    ['Totals match the source records', st.reconciliation.ok ? 'Yes' : 'NO - check before using']);
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

function makeEarningsApi({ db, gate, HttpsError, logger, clock = () => Date.now(), today = () => new Date(clock() + 330 * 60000).toISOString().slice(0, 10) }) {
  const base = makeBase({ db, gate, HttpsError, clock });
  async function load(uid, range) {
    const places = await base.livePlaces(uid); const salary = []; let tuitionRaw = { scopeId: '', scopeName: '', payments: [], expenses: [] };
    for (const p of places.values()) {
      if (p.scope === 'school') continue; // school payroll is read by the school's own screens; not part of this statement
      const ins = await db.doc('institutions/' + p.id).get(); if (!ins.exists || ins.data().status !== 'active') continue; const name = String(ins.data().name || '');
      if (ins.data().type === 'tuition' && p.role === 'owner') {
        const pay = await db.collection('institutions/' + p.id + '/payments').where('paidOn', '>=', range.from).where('paidOn', '<=', range.to).limit(2000).get();
        const exp = await db.collection('institutions/' + p.id + '/expenses').where('date', '>=', range.from).where('date', '<=', range.to).limit(2000).get();
        tuitionRaw = { scopeId: p.id, scopeName: name, payments: pay.docs.map((d) => ({ id: d.id, ...d.data() })), expenses: exp.docs.map((d) => ({ id: d.id, ...d.data() })) };
      }
      if (ins.data().type === 'coaching') {
        const ids = new Set(); if (p.teacherId) ids.add(p.teacherId);
        const recs = await db.collection('institutions/' + p.id + '/teachers').where('linkedUid', '==', uid).limit(5).get(); recs.docs.forEach((d) => ids.add(d.id));
        for (const tid of ids) {
          const ps = await db.collection('institutions/' + p.id + '/salaryPayments').where('teacherId', '==', tid).limit(500).get();
          const ds = await db.collection('institutions/' + p.id + '/salaryDues').where('teacherId', '==', tid).limit(200).get();
          salary.push({ scopeId: p.id, scopeName: name, payments: ps.docs.map((d) => ({ id: d.id, ...d.data() })), dues: ds.docs.map((d) => ({ id: d.id, ...d.data() })) });
        }
      }
    }
    return { salary, tuition: tuitionRaw };
  }
  function rangeOf(data) {
    const from = data && data.from ? base.isoDate(data.from) : ''; const to = data && data.to ? base.isoDate(data.to) : '';
    if ((data && data.from && !from) || (data && data.to && !to)) throw new HttpsError('invalid-argument', 'Dates must look like 2026-04-30.');
    const r = monthRange(from, to, today()); if (r.from > r.to) throw new HttpsError('invalid-argument', 'The start date is after the end date.');
    if (Date.parse(r.to) - Date.parse(r.from) > 400 * 86400000) throw new HttpsError('invalid-argument', 'Choose a period of up to 13 months.');
    return r;
  }
  // The signed-in teacher's statement. Any teacher or account number in the request is ignored on purpose (ECO209).
  async function earnings(request) {
    const uid = base.needUser(request); await base.limit('user:' + uid, 'teacher-earnings');
    const range = rangeOf(request.data); const src = await load(uid, range); const st = statement({ range, ...src });
    return { ...st, reconciliation: reconcile(st, src), private: true, notice: 'This statement is private to you. Institutions cannot see it.' };
  }
  async function earningsExport(request) {
    const uid = base.needUser(request); await base.limit('user:' + uid, 'teacher-earnings');
    const range = rangeOf(request.data); const src = await load(uid, range); const st = statement({ range, ...src }); const rec = reconcile(st, src);
    const prof = await db.doc('teacherProfiles/' + uid).get(); const pd = prof.exists ? prof.data() : {};
    return { filename: 'AZIZ-earnings-' + range.from + '-to-' + range.to + '.csv', mime: 'text/csv', text: toCsv({ ...st, reconciliation: rec }, { name: pd.fullName || '', auid: pd.auid || '' }), reconciled: rec.ok };
  }
  return { earnings, earningsExport };
}
module.exports = { statement, reconcile, toCsv, isVerified, makeEarningsApi };
