// Fee Centre for tuition and coaching owners: previous-session dues, a complete student statement with corrections, and the fee rules.
// Old charges are never changed by a rule; every correction is kept in the history. Confirmations are drawn on the page.
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v); }
  for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
};
const rupees = (p) => '₹' + ((p || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const say = (e) => String((e && (e.message || (e.details && e.details.message))) || 'Something went wrong. Please try again.').replace(/^functions\//, '');
const todayIST = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const dmy = (s) => (s ? String(s).split('-').reverse().join('-') : '');
const key = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
const cell = 'padding:.35rem .5rem;border-bottom:1px solid #8883;text-align:left;vertical-align:top';
const KIND = { discount: 'Discount', waiver: 'Waiver', adjust: 'Amount changed', 'discount-set': 'Monthly discount set', 'opening-balance': 'Opening balance added', installments: 'Installments set' };
const PAYKIND = { 'advance-use': 'Advance used' };

export function mountFeeCentre({ body, inst, call }) {
  const tenantId = inst.tenantId; const api = (n, d) => call(n, { tenantId, ...(d || {}) });
  const root = el('div', { class: 'feecentre' }); body.append(root);
  const S = { tab: 'dues', dues: null, policy: null, q: '', found: null, stmt: null, inst: null, panel: null, msg: '', bad: false, busy: false, collect: '', sessions: [] };
  const note = (t, bad) => el('p', { role: 'status', 'aria-live': 'polite', style: 'min-height:1.2em;margin:.4rem 0;color:' + (bad ? '#b00020' : '#2e7d32') }, t);
  const guard = async (fn, ok) => { S.busy = true; draw(); try { const r = await fn(); S.msg = typeof r === 'string' ? r : ok || ''; S.bad = false; } catch (e) { S.msg = say(e); S.bad = true; } S.busy = false; draw(); };
  const field = (label, input) => el('label', { style: 'display:block;margin:.4rem 0' }, el('span', { style: 'display:block;font-size:.9em;opacity:.85' }, label), input);
  const input = (attrs) => el('input', attrs);
  const sel = (opts, value, onchange) => { const s = el('select', {}, opts.map(([v, t]) => el('option', { value: v, ...(v === value ? { selected: 'selected' } : {}) }, t))); s.addEventListener('change', () => onchange(s.value)); return s; };
  const card = (k, v) => el('div', { style: 'border:1px solid #8884;border-radius:10px;padding:.6rem .8rem;min-width:120px' }, el('div', { style: 'font-size:.85em;opacity:.8' }, k), el('div', { style: 'font-size:1.2em;font-weight:600' }, v));
  const table = (heads, rows) => el('div', { style: 'overflow:auto' }, el('table', { style: 'border-collapse:collapse;width:100%;min-width:520px' }, el('thead', {}, el('tr', {}, heads.map((t) => el('th', { style: cell }, t)))), el('tbody', {}, rows.map((r) => el('tr', {}, r.map((c) => el('td', { style: cell }, c)))))));
  const panelBox = (title, fields, submitText, onSubmit) => { const err = note('', true); const go = el('button', { type: 'button', class: 'gold', onclick: async () => { go.disabled = true; try { await onSubmit(); } catch (e) { err.textContent = say(e); go.disabled = false; } } }, submitText);
    return el('div', { style: 'border:1px solid #b8892b;border-radius:10px;padding:.8rem 1rem;margin:.8rem 0;max-width:560px' }, el('b', {}, title), ...fields, err, el('div', { style: 'display:flex;gap:.5rem' }, go, el('button', { type: 'button', onclick: () => { S.panel = null; draw(); } }, 'Cancel'))); };

  async function boot() { try { S.sessions = (await api('tuitionSessionList')).items || []; S.policy = (await api('tuitionFeePolicyGet')).policy; S.dues = await api('tuitionPreviousDues'); } catch (e) { S.msg = say(e); S.bad = true; } draw(); }
  const loadStmt = async (id) => { S.stmt = await api('tuitionStatement', { studentId: id }); S.inst = (await api('tuitionInstallmentList', { studentId: id })).items; S.panel = null; };
  const reloadAll = async () => { S.dues = await api('tuitionPreviousDues'); if (S.stmt) await loadStmt(S.stmt.student.id); };

  function collectForm(r) {
    const amt = input({ value: String(r.outstandingPaise / 100), inputmode: 'decimal' }); let method = 'cash'; const ref = input({ placeholder: 'UTR or reference (optional)', maxlength: '40' }); const k = key();
    return panelBox('Collect old dues from ' + r.name, [el('p', { style: 'margin:.3rem 0;opacity:.85' }, 'Owed from earlier sessions: ' + rupees(r.outstandingPaise) + '. The payment goes to the oldest dues first and a receipt is made.'), field('Amount (₹)', amt),
      field('Paid by', sel([['cash', 'Cash'], ['upi', 'UPI'], ['bank', 'Bank transfer'], ['other', 'Other']], method, (v) => { method = v; })), field('Reference', ref)], 'Record payment',
    async () => { const res = await api('tuitionPaymentRecord', { studentId: r.studentId, amount: amt.value, method, paidOn: todayIST(), reference: ref.value, idempotencyKey: k, allocation: 'oldest' }); S.collect = ''; S.panel = null; S.msg = 'Payment recorded' + (res.receiptNo ? '. Receipt ' + res.receiptNo : '') + '.'; S.bad = false; await reloadAll(); draw(); });
  }
  function duesTab() {
    const d = S.dues; if (!d) return [el('p', {}, 'Loading…')];
    const kids = [el('p', { style: 'max-width:62ch;opacity:.85' }, 'Students who still owe money from before ' + (d.sessionName ? 'the current session (' + d.sessionName + ')' : 'this month') + '. Collecting here pays the oldest dues first.'),
      el('div', { style: 'display:flex;gap:.7rem;flex-wrap:wrap;margin:.6rem 0' }, card('Students owing', String(d.students)), card('Total owed', rupees(d.totalPaise)))];
    if (!d.items.length) { kids.push(el('p', { class: 'empty' }, 'No old dues. Everything before this session is paid.')); return kids; }
    kids.push(table(['Student', 'Class', 'Owed', 'By session', 'Oldest due', ''], d.items.map((r) => [el('span', {}, r.name, r.status !== 'active' ? el('small', { style: 'opacity:.7' }, ' (' + r.status + ')') : null), r.className, rupees(r.outstandingPaise), Object.entries(r.sessions).map(([k, v]) => k + ': ' + rupees(v)).join(' · '), dmy(r.oldestDue),
      el('span', { style: 'display:flex;gap:.3rem;flex-wrap:wrap' }, el('button', { type: 'button', class: 'gold', onclick: () => { S.collect = r.studentId; S.panel = collectForm(r); draw(); } }, 'Collect'), el('button', { type: 'button', onclick: () => guard(async () => { S.tab = 'statement'; await loadStmt(r.studentId); }) }, 'Statement'))])));
    if (S.panel && S.collect) kids.push(S.panel);
    return kids;
  }

  function statementTab() {
    const q = input({ value: S.q, placeholder: 'Type a student or guardian name, then Search', maxlength: '60' }); q.addEventListener('input', () => { S.q = q.value; });
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') search(); });
    const search = () => guard(async () => { S.found = (await api('tuitionStudentList', { status: 'all', q: S.q, page: 1 })).items.slice(0, 12); S.stmt = null; });
    const kids = [el('div', { style: 'display:flex;gap:.5rem;flex-wrap:wrap;max-width:640px' }, q, el('button', { type: 'button', class: 'gold', onclick: search }, 'Search'))];
    if (S.found && !S.stmt) kids.push(S.found.length ? el('div', { style: 'margin:.6rem 0' }, S.found.map((s) => el('div', {}, el('button', { type: 'button', style: 'margin:.15rem 0', onclick: () => guard(() => loadStmt(s.id)) }, s.name + ' · ' + s.className + ' · ' + (s.guardianName || '') + ' ' + (s.guardianMobile || ''))))) : el('p', { class: 'empty' }, 'No student found.'));
    if (S.stmt) kids.push(...stmtView());
    return kids;
  }
  function stmtView() {
    const m = S.stmt; const t = m.totals; const kids = [];
    kids.push(el('h3', { style: 'margin:.8rem 0 .2rem' }, m.student.name, el('small', { style: 'opacity:.7;font-weight:400' }, ' · ' + m.student.className + ' · ' + m.student.status)));
    kids.push(el('div', { style: 'display:flex;gap:.6rem;flex-wrap:wrap;margin:.5rem 0' }, card('Billed', rupees(t.billedPaise)), card('Paid', rupees(t.paidPaise)), card('Outstanding', rupees(t.outstandingPaise)), card('Advance credit', rupees(t.advancePaise)), card('Discounts', rupees(t.discountPaise)), card('Waived', rupees(t.waivedPaise))));
    kids.push(el('div', { style: 'display:flex;gap:.5rem;flex-wrap:wrap;margin:.4rem 0' }, el('button', { type: 'button', onclick: () => { S.panel = openingForm(); draw(); } }, 'Add opening balance'), el('button', { type: 'button', onclick: () => { S.panel = discountForm(); draw(); } }, 'Monthly discount (' + rupees(m.student.monthlyDiscountPaise) + ')'), el('button', { type: 'button', onclick: () => window.print() }, 'Print statement')));
    if (S.panel && !S.collect) kids.push(S.panel);
    kids.push(el('h4', {}, 'By session'), table(['Session', 'Billed', 'Paid', 'Outstanding'], m.sessions.map((s) => [s.name, rupees(s.billedPaise), rupees(s.paidPaise), rupees(s.outstandingPaise)])));
    kids.push(el('h4', {}, 'Fee charges'), table(['Month', 'Fee', 'Due on', 'Original', 'Discount / waived', 'To pay', 'Paid', 'Balance', ''], m.charges.map((c) => [c.cycle, c.title || c.kind, dmy(c.dueDate), rupees(c.originalPaise), rupees(c.discountPaise + c.waivedPaise), rupees(c.amountPaise), rupees(c.paidPaise), rupees(c.balancePaise),
      c.balancePaise > 0 ? el('span', { style: 'display:flex;gap:.3rem;flex-wrap:wrap' }, el('button', { type: 'button', onclick: () => { S.panel = reliefForm(c); draw(); } }, 'Relief'), el('button', { type: 'button', onclick: () => { S.panel = installForm(c); draw(); } }, 'Installments')) : '' ])));
    if (S.inst && S.inst.length) kids.push(el('h4', {}, 'Installment plans'), ...S.inst.map((p) => el('div', { style: 'margin:.4rem 0' }, el('b', {}, p.title + ' (' + rupees(p.amountPaise) + ')'), table(['Due on', 'Amount', 'Paid', 'Balance', 'Status'], p.parts.map((x) => [dmy(x.dueDate), rupees(x.amountPaise), rupees(x.paidPaise), rupees(x.balancePaise), x.status])))));
    kids.push(el('h4', {}, 'Payments'), m.payments.length ? table(['Date', 'Receipt', 'Amount', 'Method', 'Status'], m.payments.map((p) => [dmy(p.paidOn), p.receiptNo || '—', rupees(p.amountPaise), PAYKIND[p.kind] || p.method, p.status])) : el('p', { class: 'empty' }, 'No payments yet.'));
    kids.push(el('h4', {}, 'Corrections and adjustments'), m.adjustments.length ? table(['When', 'What', 'From → To', 'Reason'], m.adjustments.map((a) => [a.ms ? new Date(a.ms).toLocaleDateString('en-GB') : '', KIND[a.kind] || a.kind, a.kind === 'installments' ? a.reason : rupees(a.fromPaise) + ' → ' + rupees(a.toPaise), a.reason || ''])) : el('p', { class: 'empty' }, 'No corrections. Every discount, waiver and change will be listed here.'));
    return kids;
  }
  const after = async (msg) => { await reloadAll(); S.msg = msg; S.bad = false; S.panel = null; draw(); };
  function openingForm() {
    const amt = input({ inputmode: 'decimal', placeholder: 'Amount owed in rupees' }); const note_ = input({ maxlength: '200', placeholder: 'Note (optional)' }); let sessionId = '';
    return panelBox('Add an opening balance', [el('p', { style: 'margin:.3rem 0;opacity:.85' }, 'Money this student already owed from an earlier session or from before AZIZ. It is a due to collect, not money received. One per student and session.'), field('Which session did it belong to?', sel([['', 'Earlier, before my sessions'], ...S.sessions.map((s) => [s.id, s.name])], '', (v) => { sessionId = v; })), field('Amount (₹)', amt), field('Note', note_)], 'Add balance',
      async () => { const r = await api('tuitionOpeningBalanceAdd', { studentId: S.stmt.student.id, sessionId, amount: amt.value, note: note_.value }); await after(r.duplicate ? 'This student already has an opening balance for that session. Use Relief or the charge list to change it.' : 'Opening balance added.'); });
  }
  function discountForm() {
    const amt = input({ value: String(S.stmt.student.monthlyDiscountPaise / 100), inputmode: 'decimal' }); const why = input({ maxlength: '200', placeholder: 'Reason (optional)' });
    return panelBox('Monthly discount for ' + S.stmt.student.name, [el('p', { style: 'margin:.3rem 0;opacity:.85' }, 'Taken off every new monthly fee. Fees already made stay as they are. Use 0 to remove it. The monthly fee is ' + rupees(S.stmt.student.monthlyFeePaise) + '.'), field('Discount per month (₹)', amt), field('Reason', why)], 'Save discount',
      async () => { await api('tuitionDiscountSet', { studentId: S.stmt.student.id, amount: amt.value, reason: why.value }); await after('Discount saved for new fees.'); });
  }
  function reliefForm(c) {
    let type = 'discount'; const amt = input({ inputmode: 'decimal', placeholder: 'Leave empty to waive the whole balance' }); const why = input({ maxlength: '200', placeholder: 'Reason (needed)' });
    return panelBox('Relief on ' + (c.title || c.cycle) + ' (balance ' + rupees(c.balancePaise) + ')', [field('Type', sel([['discount', 'Discount'], ['waiver', 'Waiver (write off)']], type, (v) => { type = v; })), field('Amount (₹)', amt), field('Reason', why)], 'Apply',
      async () => { await api('tuitionFeeRelief', { chargeId: c.id, type, amount: amt.value, reason: why.value }); await after('Relief applied. It is saved in the history.'); });
  }
  function installForm(c) {
    const n = input({ type: 'number', min: '2', max: '12', value: '3' }); const first = input({ type: 'date' }); const box = el('div', {}); let rows = [];
    const build = () => { const count = Math.min(12, Math.max(2, Number(n.value) || 2)); const total = c.amountPaise; const each = Math.floor(total / count); const d0 = first.value || todayIST(); rows = [];
      box.replaceChildren(...Array.from({ length: count }, (_, i) => { const dt = new Date(Date.parse(d0 + 'T00:00:00Z')); dt.setUTCMonth(dt.getUTCMonth() + i); const d = input({ type: 'date', value: dt.toISOString().slice(0, 10) }); const a = input({ value: String((i === count - 1 ? total - each * (count - 1) : each) / 100), inputmode: 'decimal', style: 'width:8rem' }); rows.push([d, a]); return el('div', { style: 'display:flex;gap:.5rem;margin:.2rem 0' }, el('span', { style: 'min-width:1.5rem' }, i + 1 + '.'), d, a); })); };
    n.addEventListener('change', build); first.addEventListener('change', build); build();
    return panelBox('Installments for ' + (c.title || c.cycle) + ' (' + rupees(c.amountPaise) + ')', [el('p', { style: 'margin:.3rem 0;opacity:.85' }, 'Split this fee into dated parts. Payments fill the parts from first to last. The parts must add up to ' + rupees(c.amountPaise) + '.'), field('Number of installments', n), field('First installment date', first), box], 'Save plan',
      async () => { await api('tuitionInstallmentSave', { chargeId: c.id, parts: rows.map(([d, a]) => ({ dueDate: d.value, amount: a.value })) }); await after('Installment plan saved.'); });
  }

  function rulesTab() {
    const p = S.policy; if (!p) return [el('p', {}, 'Loading…')]; const draft = { ...p }; const half = input({ type: 'number', min: '1', max: '28', value: String(p.halfAfterDay), style: 'width:6rem' }); half.addEventListener('input', () => { draft.halfAfterDay = Number(half.value); });
    return [el('p', { style: 'max-width:62ch;opacity:.85' }, 'These rules decide how NEW fees are made and how payments are shared. Fees already made, and dues already owed, are never changed by a rule.'),
      el('div', { style: 'max-width:600px' },
        field('A student joins in the middle of a month', sel([['full', 'Charge the full month'], ['prorate', 'Charge only the days left in the month'], ['half', 'Charge half if they join after the day below'], ['skip', 'Start from next month if they join after the day below']], p.partialMonth, (v) => { draft.partialMonth = v; })),
        field('“After the day” (for half or start-next-month)', half),
        field('While a student is on an approved pause or leave', sel([['suspend', 'Do not charge the paused days (fees restart after resume)'], ['keep', 'Keep charging the full fee']], p.pauseFee, (v) => { draft.pauseFee = v; })),
        field('When a payment does not pick a fee', sel([['oldest', 'Pay the oldest dues first'], ['current', 'Pay this month first, then older dues']], p.allocation, (v) => { draft.allocation = v; })),
        el('button', { type: 'button', class: 'gold', disabled: S.busy, onclick: () => guard(async () => { S.policy = (await api('tuitionFeePolicySave', draft)).policy; return 'Rules saved. They apply to new fees from now on.'; }) }, 'Save rules'))];
  }

  function draw() {
    const kids = [el('p', { style: 'opacity:.85;margin:.2rem 0 .8rem;max-width:62ch' }, 'The Fee Centre shows old dues, a full statement for each student, and the rules for new fees. Nothing here deletes a fee or a payment: every change is kept in a history.')];
    kids.push(el('div', { style: 'display:flex;gap:.4rem;margin:.4rem 0 .8rem;flex-wrap:wrap' }, [['dues', 'Previous dues'], ['statement', 'Student statement'], ['rules', 'Fee rules']].map(([k, t]) => el('button', { type: 'button', class: S.tab === k ? 'gold' : '', onclick: () => { S.tab = k; S.panel = null; S.collect = ''; S.msg = ''; draw(); } }, t))));
    kids.push(...(S.tab === 'dues' ? duesTab() : S.tab === 'statement' ? statementTab() : rulesTab()), note(S.msg, S.bad));
    root.replaceChildren(...kids.filter(Boolean));
  }
  boot();
}
