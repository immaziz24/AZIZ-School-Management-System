'use strict';
// Phase 09: analytics for tuition and coaching owners. Every number is computed from the real records for the chosen period; nothing is stored.
// Plain definitions are returned with the numbers (what is counted, and what the percentage is divided by).
const PERIODS = ['daily', 'weekly', 'monthly', 'quarterly', 'halfyearly', 'yearly', 'session', 'custom'];
const dayNum = (d) => Math.floor(Date.parse(d + 'T00:00:00Z') / 86400000);
const iso = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
const addDays = (d, n) => iso(dayNum(d) + n);
const cyc = (d) => String(d).slice(0, 7);
const addMonths = (c, n) => { const [y, m] = c.split('-').map(Number); const t = y * 12 + (m - 1) + n; return Math.floor(t / 12) + '-' + String((t % 12) + 1).padStart(2, '0'); };
const monthsBetween = (a, b) => { const out = []; for (let c = cyc(a); c <= cyc(b) && out.length < 60; c = addMonths(c, 1)) out.push(c); return out; };
const pct = (a, b) => (b > 0 ? Math.round((a * 1000) / b) / 10 : null);
const LABEL = { daily: 'Today', weekly: 'Last 7 days', monthly: 'This month', quarterly: 'This quarter', halfyearly: 'This half-year', yearly: 'This year', session: 'Academic session', custom: 'Chosen dates' };

function resolvePeriod({ period, today, sessions, sessionId, from, to, month }, validDate) {
  const p = PERIODS.includes(period) ? period : 'monthly'; let a = today, b = today;
  if (p === 'weekly') a = addDays(today, -6);
  else if (p === 'monthly') { if (/^\d{4}-(0[1-9]|1[0-2])$/.test(month || '')) { a = month + '-01'; b = addDays(addMonths(month, 1) + '-01', -1); } else a = cyc(today) + '-01'; }
  else if (p === 'quarterly') { const m = Number(today.slice(5, 7)); const q = Math.floor((m - 1) / 3) * 3 + 1; a = today.slice(0, 4) + '-' + String(q).padStart(2, '0') + '-01'; }
  else if (p === 'halfyearly') a = today.slice(0, 4) + (Number(today.slice(5, 7)) <= 6 ? '-01-01' : '-07-01');
  else if (p === 'yearly') a = today.slice(0, 4) + '-01-01';
  else if (p === 'session') { const s = sessions.find((x) => x.id === sessionId) || sessions.find((x) => x.startDate <= today && today <= x.endDate) || sessions[sessions.length - 1]; if (!s) return { error: 'Create an academic session first, or pick another period.' }; a = s.startDate; b = s.endDate < today ? s.endDate : today; if (b < a) b = a; }
  else if (p === 'custom') { if (!validDate(from) || !validDate(to) || to < from) return { error: 'Choose a valid start and end date.' }; if (dayNum(to) - dayNum(from) > 800) return { error: 'Choose a range of at most 800 days.' }; a = from; b = to; }
  if (b > today && p !== 'custom' && p !== 'monthly') b = today; return { period: p, from: a, to: b, label: LABEL[p] };
}
const exitOf = (s) => (['discontinued', 'archived', 'graduated'].includes(s.lifecycleKind) ? (s.statusEffectiveOn || '') : '');
const kindOf = (s) => (s.lifecycleKind === 'graduated' ? 'graduated' : s.lifecycleKind === 'discontinued' ? 'discontinued' : s.status === 'archived' ? 'archived' : s.status === 'active' ? 'active' : (s.lifecycleKind === 'paused' || s.lifecycleKind === 'leave' ? 'paused' : 'inactive'));
const statusOn = (s, day) => { // what was this student on that day? Uses the joining date, pauses and the exit date.
  if (!s.joiningDate || s.joiningDate > day) return 'notyet'; const ex = exitOf(s); if (ex && ex <= day) return s.lifecycleKind === 'graduated' ? 'graduated' : s.lifecycleKind === 'discontinued' ? 'discontinued' : 'archived';
  if ((s.inactivePeriods || []).some((p) => p.from <= day && (!p.to || day < p.to))) return 'paused'; if (s.status === 'archived' && !ex) return 'archived'; return 'active'; };

function compute({ students, charges, payments, sessions, promotions, enrollments, today, range, className, curSessionId }) {
  const stu = students.filter((s) => !className || s.className === className); const ids = new Set(stu.map((s) => s.id)); const ch = charges.filter((c) => ids.has(c.studentId)); const pay = payments.filter((p) => ids.has(p.studentId) && p.status === 'posted');
  const { from, to } = range; const months = monthsBetween(from, to).slice(-24); const cur = sessions.find((s) => s.id === curSessionId) || sessions.find((s) => s.startDate <= today && today <= s.endDate) || null;
  const chById = new Map(ch.map((c) => [c.id, c])); const R = {};
  // 085: where every student stands on the last day of the period
  const dist = {}; for (const s of stu) { const k = statusOn(s, to); if (k !== 'notyet') dist[k] = (dist[k] || 0) + 1; }
  const byClass = {}; for (const s of stu) { const k = statusOn(s, to); if (k === 'notyet') continue; const c = s.className || 'No class'; (byClass[c] = byClass[c] || { className: c, active: 0, paused: 0, discontinued: 0, graduated: 0, archived: 0 }); if (byClass[c][k] !== undefined) byClass[c][k]++; }
  R.status = { asOf: to, total: Object.values(dist).reduce((a, b) => a + b, 0), distribution: dist, byClass: Object.values(byClass).sort((a, b) => (a.className < b.className ? -1 : 1)), note: 'Counted on ' + to + '. Paused uses the pause dates; discontinued and graduated use the date they took effect.' };
  // 086: admissions per month and net growth
  const adm = months.map((m) => ({ month: m, admitted: stu.filter((s) => cyc(s.joiningDate || '') === m).length, left: stu.filter((s) => cyc(exitOf(s)) === m && s.lifecycleKind !== 'graduated').length, graduated: stu.filter((s) => cyc(exitOf(s)) === m && s.lifecycleKind === 'graduated').length }));
  for (const r of adm) r.net = r.admitted - r.left - r.graduated; const admitted = stu.filter((s) => s.joiningDate >= from && s.joiningDate <= to).length;
  const startAct = stu.filter((s) => statusOn(s, addDays(from, -1)) === 'active').length; const endAct = dist.active || 0;
  R.growth = { admitted, activeAtStart: startAct, activeAtEnd: endAct, change: endAct - startAct, growthPercent: pct(endAct - startAct, startAct), months: adm, note: 'Admissions are counted by joining date. Growth % = (active at end - active at start) / active at start.' };
  // 087: retention and dropout. Denominator: students who were active (not paused, not left) on the day before the period began. New admissions are not in it.
  const open = stu.filter((s) => statusOn(s, addDays(from, -1)) === 'active'); const dropped = open.filter((s) => { const e = exitOf(s); return e && e >= from && e <= to && s.lifecycleKind !== 'graduated'; }); const grad = open.filter((s) => { const e = exitOf(s); return e && e >= from && e <= to && s.lifecycleKind === 'graduated'; });
  const stillIn = open.length - dropped.length - grad.length; const byC = {}; for (const s of open) { const c = s.className || 'No class'; (byC[c] = byC[c] || { className: c, opening: 0, dropped: 0 }).opening++; if (dropped.includes(s)) byC[c].dropped++; }
  R.retention = { opening: open.length, dropped: dropped.length, graduated: grad.length, retained: stillIn, retentionPercent: pct(stillIn + grad.length, open.length), dropoutPercent: pct(dropped.length, open.length), byClass: Object.values(byC).map((x) => ({ ...x, dropoutPercent: pct(x.dropped, x.opening) })).sort((a, b) => (a.className < b.className ? -1 : 1)),
    note: 'Out of the ' + open.length + ' students active the day before ' + from + ': dropout % = left or discontinued in the period / ' + open.length + '. Graduated students are not dropouts. Students who joined during the period are not counted.' };
  // 088: session-wise money. Current charges, historical (opening) receivables, payments, and credits are kept apart.
  const sessOf = (c) => sessions.find((s) => c.cycle >= cyc(s.startDate) && c.cycle <= cyc(s.endDate)) || null; const sm = new Map();
  for (const c of ch) { const s = sessOf(c); const k = s ? s.id : ''; const g = sm.get(k) || { sessionId: k, name: s ? s.name : 'Outside any session', current: 0, historical: 0, discounts: 0, waived: 0, collected: 0, outstanding: 0 };
    const orig = c.originalAmountPaise ?? c.amountPaise; if (c.kind === 'opening') g.historical += c.amountPaise; else g.current += c.amountPaise; g.discounts += c.discountPaise || 0; g.waived += c.waivedPaise || 0; g.collected += c.paidPaise || 0; g.outstanding += c.balancePaise || 0; void orig; sm.set(k, g); }
  const adv = stu.reduce((a, s) => a + (s.advancePaise || 0), 0); R.sessions = { rows: [...sm.values()].sort((a, b) => (a.name < b.name ? -1 : 1)).map((g) => ({ ...g, collectionPercent: pct(g.collected, g.current + g.historical) })), advanceCreditsPaise: adv,
    note: 'Current charges are fees billed for the session. Historical receivables are opening balances brought in from before. Discounts and waivers are already taken off the charges. Advance credits are money paid ahead and not yet used.' };
  // 089: older dues = anything billed before the current session began
  const limit = cur ? cyc(cur.startDate) : cyc(today); const old = ch.filter((c) => c.cycle < limit); const owedNow = old.reduce((a, c) => a + (c.balancePaise || 0), 0);
  let recovered = 0; for (const p of pay) { if (p.paidOn < from || p.paidOn > to) continue; for (const a of p.allocations || []) { const c = chById.get(a.chargeId); if (c && c.cycle < limit) recovered += a.amountPaise; } }
  const ageB = [['0-30 days', 0, 30], ['31-90 days', 31, 90], ['91-180 days', 91, 180], ['Over 180 days', 181, 99999]].map(([name, lo, hi]) => ({ name, paise: old.filter((c) => c.balancePaise > 0 && dayNum(today) - dayNum(c.dueDate) >= lo && dayNum(today) - dayNum(c.dueDate) <= hi).reduce((a, c) => a + c.balancePaise, 0) }));
  const per = new Map(); for (const c of old) if (c.balancePaise > 0) { const g = per.get(c.studentId) || { studentId: c.studentId, paise: 0 }; g.paise += c.balancePaise; per.set(c.studentId, g); } const nameOf = new Map(stu.map((s) => [s.id, s]));
  R.recovery = { sinceCycle: limit, owedNowPaise: owedNow, recoveredPaise: recovered, recoveryPercent: pct(recovered, owedNow + recovered), students: per.size, aging: ageB, top: [...per.values()].sort((a, b) => b.paise - a.paise).slice(0, 10).map((g) => ({ studentId: g.studentId, name: (nameOf.get(g.studentId) || {}).name || '', className: (nameOf.get(g.studentId) || {}).className || '', paise: g.paise })),
    note: 'Older dues are fees billed before ' + limit + (cur ? ' (the current session ' + cur.name + ' starts then)' : '') + '. Recovery % = recovered in the period / (still owed now + recovered in the period).' };
  // 090: promotion progress for the current session
  const prev = cur ? [...sessions].filter((s) => s.endDate < cur.startDate).sort((a, b) => (a.endDate < b.endDate ? 1 : -1))[0] : null;
  if (cur && prev) { const inPrev = enrollments.filter((e) => e.sessionId === prev.id && ids.has(e.studentId)); const decided = promotions.filter((p) => p.fromSessionId === prev.id && p.status === 'applied' && ids.has(p.studentId)); const decidedIds = new Set(decided.map((p) => p.studentId)); const kinds = {}; for (const p of decided) kinds[p.kind] = (kinds[p.kind] || 0) + 1;
    const pending = inPrev.filter((e) => !decidedIds.has(e.studentId)); R.promotion = { from: prev.name, to: cur.name, total: inPrev.length, decided: decided.length, pending: pending.length, progressPercent: pct(decided.length, inPrev.length), kinds, note: 'Students enrolled in ' + prev.name + ' and how many already have a promotion decision for ' + cur.name + '.' }; }
  else R.promotion = { from: '', to: cur ? cur.name : '', total: 0, decided: 0, pending: 0, progressPercent: null, kinds: {}, note: 'Promotion progress needs a previous session and a current session.' };
  // 091: expected vs actual
  const dueIn = (lo, hi) => ch.filter((c) => c.dueDate >= lo && c.dueDate <= hi); const exp = dueIn(from, to); const expected = exp.reduce((a, c) => a + c.amountPaise, 0); const paidOfExp = exp.reduce((a, c) => a + (c.paidPaise || 0), 0);
  const inRange = pay.filter((p) => p.paidOn >= from && p.paidOn <= to); const split = { thisPeriod: 0, older: 0, ahead: 0, advance: 0 };
  for (const p of inRange) { for (const a of p.allocations || []) { const c = chById.get(a.chargeId); if (!c) { split.thisPeriod += 0; continue; } if (c.dueDate < from) split.older += a.amountPaise; else if (c.dueDate > to) split.ahead += a.amountPaise; else split.thisPeriod += a.amountPaise; } split.advance += p.advancePaise || 0; }
  const received = inRange.reduce((a, p) => a + p.amountPaise, 0); const methods = {}; for (const p of inRange) methods[p.method || 'other'] = (methods[p.method || 'other'] || 0) + p.amountPaise;
  const series = months.map((m) => { const e = ch.filter((c) => cyc(c.dueDate) === m).reduce((a, c) => a + c.amountPaise, 0); const got = pay.filter((p) => cyc(p.paidOn) === m).reduce((a, p) => a + p.amountPaise, 0); return { month: m, expectedPaise: e, receivedPaise: got }; });
  R.collections = { expectedPaise: expected, collectedOfExpectedPaise: paidOfExp, pendingOfExpectedPaise: expected - paidOfExp, collectionPercent: pct(paidOfExp, expected), receivedPaise: received, split, methods, payments: inRange.length, months: series,
    note: 'Expected = fees falling due in the period. Collected = how much of those fees has been paid so far (any date). Received = all money paid in the period, split into this period\'s fees, older dues, fees due later, and advance.' };
  R.meta = { from, to, className: className || '', students: stu.length, generatedOn: today }; return R;
}

function makeAnalytics({ HttpsError, text, validDate, todayIST }) {
  const bad = (m) => new HttpsError('invalid-argument', m);
  return {
    compute, resolvePeriod,
    async report(ctx, data) {
      const today = todayIST(); const sSnap = await ctx.col('sessions').limit(60).get(); const sessions = sSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.startDate < b.startDate ? -1 : 1));
      const range = resolvePeriod({ period: data.period, today, sessions, sessionId: text(data.sessionId, 30), from: text(data.from, 10), to: text(data.to, 10), month: text(data.month, 7) }, validDate); if (range.error) throw bad(range.error);
      const [st, ch, py, pm, en] = await Promise.all([ctx.col('students').limit(3000).get(), ctx.col('feeCharges').limit(20000).get(), ctx.col('payments').limit(15000).get(), ctx.col('promotions').limit(3000).get(), ctx.col('sessionEnrollments').limit(8000).get()]);
      const className = text(data.className, 40); const students = st.docs.map((d) => ({ id: d.id, ...d.data() }));
      const r = compute({ students, charges: ch.docs.map((d) => ({ id: d.id, ...d.data() })), payments: py.docs.map((d) => ({ id: d.id, ...d.data() })), sessions, promotions: pm.docs.map((d) => ({ id: d.id, ...d.data() })), enrollments: en.docs.map((d) => d.data()), today, range, className, curSessionId: (ctx.inst || {}).currentSessionId || '' });
      return { range, classes: [...new Set(students.map((s) => s.className).filter(Boolean))].sort(), sessions: sessions.map((s) => ({ id: s.id, name: s.name })), ...r, institutionName: (ctx.inst || {}).name || '' };
    },
  };
}
module.exports = { makeAnalytics, compute, resolvePeriod, PERIODS, statusOn };
