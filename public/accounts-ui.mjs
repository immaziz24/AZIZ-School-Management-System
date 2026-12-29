// Fees & Finance, Phase 2: Teacher Salaries, Expenses (with recurring templates) and Other Income. Owner only.
// Every figure comes from the server (coachingSalary*, coachingExpense*, coachingIncome*, coachingTemplate*, coachingCategory*). This file only draws screens.
// fees-ui.mjs hands over a "kit" of shared helpers, so the look and the money formatting stay the same everywhere.
const A = { tenant: '', teacher: '', ex: null, inc: null };
const monthStart = (d) => d.slice(0, 8) + '01';
const stateOf = (kit, key) => { if (!A[key]) A[key] = { from: monthStart(kit.today()), to: kit.today(), cat: '', q: '' }; return A[key]; };

// ---------- salary receipt drawing ----------
export async function paintSalaryReceipt(kit, r, scale = 2) {
  const { loadImage, SERIF, SANS, money, dmy, monthLabel, methodName } = kit;
  const W = 1240; const H = 877; const cv = document.createElement('canvas'); cv.width = W * scale; cv.height = H * scale; const g = cv.getContext('2d'); g.scale(scale, scale); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  const logo = await loadImage(r.logo); const NAVY = '#0D1424'; const GOLD = '#C9A24A'; const LGOLD = '#EACB80'; const INK = '#1B2233'; const MUTE = '#5C667A';
  g.fillStyle = '#FBF7EE'; g.fillRect(0, 0, W, H); const band = g.createLinearGradient(0, 0, W, 190); band.addColorStop(0, '#0A101F'); band.addColorStop(1, '#16213A'); g.fillStyle = band; g.fillRect(0, 0, W, 190);
  const gl = g.createLinearGradient(0, 0, W, 0); gl.addColorStop(0, '#9C7A2B'); gl.addColorStop(0.5, LGOLD); gl.addColorStop(1, '#9C7A2B'); g.fillStyle = gl; g.fillRect(0, 190, W, 5);
  let tx = 64; if (logo && logo.width) { const k = Math.min(130 / logo.height, 220 / logo.width); const lw = logo.width * k; const lh = logo.height * k; g.fillStyle = '#FBF7EE'; g.fillRect(54, 30, lw + 20, lh + 20); g.drawImage(logo, 64, 40, lw, lh); tx = 64 + lw + 44; }
  g.textBaseline = 'alphabetic'; g.fillStyle = LGOLD; let cp = 46; g.font = '700 ' + cp + 'px ' + SERIF; const name = String(r.institutionName || 'Coaching Centre'); const maxW = 700 - (tx - 64);
  while (g.measureText(name).width > maxW && cp > 26) { cp -= 2; g.font = '700 ' + cp + 'px ' + SERIF; } g.fillText(name, tx, 84);
  g.fillStyle = '#B8C3DA'; g.font = '400 19px ' + SANS; const c = r.centre || {}; let y = 116; const addr = String(c.address || '').slice(0, 90); if (addr) { g.fillText(addr, tx, y); y += 26; } const contact = [c.mobile, c.email].filter(Boolean).join('   ·   '); if (contact) g.fillText(contact, tx, y);
  g.textAlign = 'right'; g.fillStyle = GOLD; g.font = '600 20px ' + SANS; if ('letterSpacing' in g) g.letterSpacing = '4px'; g.fillText('SALARY RECEIPT', W - 64, 70); if ('letterSpacing' in g) g.letterSpacing = '0px';
  g.fillStyle = '#FFFFFF'; g.font = '700 40px ' + SANS; g.fillText(r.receiptNo, W - 64, 122); g.fillStyle = '#B8C3DA'; g.font = '400 18px ' + SANS; g.fillText(kit.ist(r.createdAt), W - 64, 154); g.textAlign = 'left';
  const label = (t, x, yy) => { g.fillStyle = GOLD; g.font = '600 15px ' + SANS; if ('letterSpacing' in g) g.letterSpacing = '2px'; g.fillText(t.toUpperCase(), x, yy); if ('letterSpacing' in g) g.letterSpacing = '0px'; };
  const value = (t, x, yy, size = 25, w = 520) => { g.fillStyle = INK; let s = size; g.font = '600 ' + s + 'px ' + SANS; let txt = String(t || '—'); while (g.measureText(txt).width > w && s > 15) { s -= 1; g.font = '600 ' + s + 'px ' + SANS; } while (txt.length > 3 && g.measureText(txt).width > w) txt = txt.slice(0, -1); g.fillText(txt, x, yy); };
  label('Teacher', 64, 240); value(r.teacherName, 64, 274, 30, 560); label('Subjects', 64, 316); value((r.subjects || []).join(', '), 64, 346, 23, 560); label('Mobile', 64, 388); value(r.teacherMobile || '', 64, 418, 23, 260);
  label('Payment method', 700, 240); value(methodName(r.method), 700, 274, 28, 480); label('Transaction reference', 700, 316); value(r.reference || '—', 700, 346, 23, 480); label('Payment date', 700, 388); value(dmy(r.paidOn), 700, 418, 23, 220);
  const rowsTop = 456; g.fillStyle = 'rgba(13,20,36,0.06)'; g.fillRect(64, rowsTop, 700, 36); g.fillStyle = MUTE; g.font = '600 15px ' + SANS; g.fillText('SALARY FOR', 80, rowsTop + 24); g.textAlign = 'right'; g.fillText('AMOUNT PAID', 748, rowsTop + 24); g.textAlign = 'left';
  const lines = (r.lines || []).slice(0, 5); const more = (r.lines || []).length - lines.length; let ly = rowsTop + 68; g.font = '500 21px ' + SANS;
  lines.forEach((l) => { g.fillStyle = INK; g.fillText(monthLabel(l.cycle), 80, ly); g.textAlign = 'right'; g.fillText(money(l.amountPaise), 748, ly); g.textAlign = 'left'; g.strokeStyle = 'rgba(13,20,36,0.1)'; g.beginPath(); g.moveTo(64, ly + 12); g.lineTo(764, ly + 12); g.stroke(); ly += 40; });
  if (more > 0) { g.fillStyle = MUTE; g.fillText('and ' + more + ' more month' + (more === 1 ? '' : 's'), 80, ly); }
  const bx = 800; g.fillStyle = NAVY; g.fillRect(bx, 456, 376, 250);
  const tot = (t, v, yy, big) => { g.fillStyle = big ? LGOLD : '#B8C3DA'; g.font = (big ? '600 18px ' : '500 18px ') + SANS; g.fillText(t, bx + 26, yy); g.textAlign = 'right'; g.fillStyle = big ? '#FFFFFF' : '#E7ECF7'; g.font = (big ? '700 44px ' : '600 24px ') + SANS; g.fillText(v, bx + 350, big ? yy + 46 : yy, 330); g.textAlign = 'left'; };
  tot('Total salary due', money(r.payableBeforePaise || 0), 500); tot('AMOUNT PAID', money(r.amountPaise), 548, true); tot('Remaining salary due', money(r.balanceAfterPaise || 0), 650);
  g.strokeStyle = 'rgba(13,20,36,0.35)'; g.lineWidth = 1.2; [[64, 330, 'Teacher signature'], [900, 1176, 'Authorised signature']].forEach(([a, b, t]) => { g.beginPath(); g.moveTo(a, 790); g.lineTo(b, 790); g.stroke(); g.fillStyle = MUTE; g.font = '500 16px ' + SANS; g.textAlign = 'center'; g.fillText(t, (a + b) / 2, 814); g.textAlign = 'left'; });
  g.fillStyle = MUTE; g.font = '400 16px ' + SANS; if (r.note) g.fillText('Note: ' + String(r.note).slice(0, 80), 64, 752); g.fillText('Powered by AZIZ School Management System  ·  azizschoolmanagementsystem.com', 400, 846);
  g.strokeStyle = GOLD; g.lineWidth = 2; g.strokeRect(22, 22, W - 44, H - 44);
  if (r.status === 'reversed') { g.save(); g.translate(W / 2, H / 2 + 60); g.rotate(-0.4); g.font = '800 150px ' + SANS; g.fillStyle = 'rgba(220,38,38,0.22)'; g.textAlign = 'center'; g.fillText('REVERSED', 0, 0); g.restore(); }
  return cv;
}

export function accountsTab(kit, tab, out) {
  const { api, h, put, field, inp, sel, card, table, say, failText, money, rupees, dmy, monthLabel, newKey, METHODS, methodName, today, dl, csv, run, S, bar } = kit;
  if (A.tenant !== kit.tenantId) { A.tenant = kit.tenantId; A.teacher = ''; A.ex = null; A.inc = null; }
  const busy = async (btn, work) => { if (btn.disabled) return; const t = btn.textContent; btn.disabled = true; btn.textContent = 'Please wait…'; try { await work(); } catch (e) { window.alert(failText(e)); } btn.disabled = false; btn.textContent = t; };
  const errOf = (er) => Object.values((er && er.details && er.details.errors) || {})[0] || failText(er);
  const cancel = h('button', { type: 'button', onclick: () => run() }, 'Cancel');
  const reverse = (fn, id, what) => { const reason = window.prompt('Why is this ' + what + ' being reversed? (required, kept in the audit trail)') || ''; if (reason.trim().length < 5) return; api(fn, { [fn === 'coachingSalaryReverse' ? 'paymentId' : 'id']: id, reason }).then(() => run()).catch((e) => window.alert(failText(e))); };

  // ---------- salary receipt viewer ----------
  async function showReceipt(no) {
    const r = await api('coachingSalaryReceipt', { receiptNo: no }); const cv = await paintSalaryReceipt(kit, r); const base = 'salary-receipt-' + r.receiptNo + '-' + kit.safe(r.teacherName);
    const sheet = h('div', { class: 'receipt-sheet fx-modal', role: 'dialog', 'aria-label': 'Salary receipt ' + r.receiptNo });
    cv.style.cssText = 'width:100%;height:auto;display:block;border-radius:10px;background:#fff'; cv.setAttribute('aria-label', 'Salary receipt preview');
    const share = async () => { const png = new File([await kit.blobOf(cv, 'image/png')], base + '.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [png] })) { try { await navigator.share({ files: [png], title: 'Salary receipt ' + r.receiptNo }); } catch { /* cancelled */ } return; }
      const d = String(r.teacherMobile || '').replace(/\D/g, ''); window.open('https://wa.me/' + (d.length === 10 ? '91' + d : d) + '?text=' + encodeURIComponent('Salary receipt ' + r.receiptNo + ' from ' + r.institutionName + '\nTeacher: ' + r.teacherName + '\nPaid: ' + money(r.amountPaise) + ' on ' + dmy(r.paidOn) + '\nSalary still due: ' + money(r.balanceAfterPaise || 0)), '_blank', 'noopener'); };
    sheet.append(h('div', { class: 'fx-rc' }, cv, h('div', { class: 'rc-actions actions' },
      h('button', { class: 'gold', type: 'button', onclick: (e) => busy(e.target, async () => kit.saveBlob(await kit.receiptPdf(cv), base + '.pdf')) }, 'Download PDF'),
      h('button', { type: 'button', onclick: (e) => busy(e.target, async () => kit.saveBlob(await kit.blobOf(cv, 'image/png'), base + '.png')) }, 'Download image'), h('button', { type: 'button', onclick: () => kit.printCanvas(cv) }, 'Print'),
      h('button', { type: 'button', onclick: (e) => busy(e.target, share) }, 'Share'), h('button', { type: 'button', onclick: () => sheet.remove() }, 'Close'))));
    document.body.append(sheet);
  }
  const openReceipt = (no) => showReceipt(no).catch((e) => window.alert(failText(e)));

  // ---------- Salaries ----------
  async function salaries() {
    if (A.teacher) return teacherLedger(A.teacher);
    const d = await api('coachingSalaryOverview', { cycle: S.cycle }); const t = d.totals;
    put(out, kit.monthBar(), h('div', { class: 'grid fx-grid' }, card('Monthly salary bill', money(t.monthlyBillPaise)), card('Payable for ' + monthLabel(d.cycle), money(t.payablePaise)), card('Paid in ' + monthLabel(d.cycle), money(t.paidInMonthPaise), 'good'), card('Salary due in total', money(t.duePaise), t.duePaise ? 'warn' : 'good', 'Including earlier months')),
      h('h2', {}, 'Teachers'), d.items.length ? table(['Teacher', 'Subjects', 'Monthly salary', 'This month', 'Paid', 'Remaining', 'Earlier due', 'Total due', ''],
        d.items.map((x) => h('tr', {}, h('td', {}, h('b', {}, x.name), x.status === 'inactive' ? h('small', { class: 'fx-sub' }, 'Switched off') : null), h('td', {}, (x.subjects || []).join(', ') || '—'), h('td', {}, x.salaryPaise ? money(x.salaryPaise) : h('span', { class: 'pill partial' }, 'Not set')),
          h('td', {}, x.monthPayablePaise ? money(x.monthPayablePaise) : '—'), h('td', {}, x.monthPayablePaise ? money(x.monthPaidPaise) : '—'), h('td', {}, x.monthPayablePaise ? money(x.monthBalancePaise) : '—'), h('td', {}, x.earlierDuePaise ? money(x.earlierDuePaise) : '—'), h('td', {}, h('b', {}, money(x.totalDuePaise))),
          h('td', { class: 'row-actions' }, h('button', { type: 'button', onclick: () => { A.teacher = x.id; run(); } }, 'Ledger'), x.salaryPaise || x.totalDuePaise ? h('button', { class: 'gold', type: 'button', disabled: !x.totalDuePaise, onclick: () => { A.teacher = x.id; A.openPay = true; run(); } }, 'Pay') : h('button', { class: 'gold', type: 'button', onclick: () => salaryForm(x.id, x.name, 0) }, 'Set salary')))), '')
        : h('p', { class: 'empty' }, 'Add teachers first (Teachers in the menu). Then set each teacher’s monthly salary here.'),
      h('p', { class: 'hint' }, 'Salary is billed one month at a time from the month you set it. Part payments, bonus and deduction are supported. Every payment gets a numbered receipt.'));
  }
  function salaryForm(teacherId, name, current) {
    const msg = h('p', { class: 'msg err', role: 'alert' });
    const f = h('form', { class: 'formcard fx-form', novalidate: true, onsubmit: async (e) => { e.preventDefault(); const fd = new FormData(f); say(msg, 'Saving.'); try { await api('coachingSalarySet', { teacherId, monthlySalary: fd.get('salary'), fromCycle: fd.get('from') }); A.teacher = teacherId; run(); } catch (er) { say(msg, errOf(er)); } } },
      h('h2', {}, 'Monthly salary: ' + name), h('div', { class: 'two' }, field('Monthly salary (₹, 0 to stop)', inp('salary', 'text', current ? rupees(current) : '', { inputmode: 'decimal' })), field('Starting from', inp('from', 'month', S.cycle))),
      h('p', { class: 'hint' }, 'Months already billed keep their amount. Use “Adjust” on a month for a bonus or a deduction. A new amount applies from the month you choose.'), msg, h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'submit' }, 'Save salary'), h('button', { type: 'button', onclick: () => (A.teacher ? run() : run()) }, 'Cancel')));
    put(out, f);
  }
  async function teacherLedger(id) {
    const L = await api('coachingSalaryLedger', { teacherId: id }); const T = L.teacher; const tot = L.totals; const open = L.dues.filter((x) => x.balancePaise > 0);
    // Batch 97: payslips, the same design as the school's. One month, or every billed month in one PDF named after the teacher.
    const paidOnOf = (c) => L.payments.filter((p) => p.status === 'posted' && (p.cycles || []).includes(c)).map((p) => p.paidOn).sort().pop() || '';
    const slips = (list) => list.map((x) => ({ ...x, lastPaidOn: paidOnOf(x.cycle) }));
    const psArgs = (m, list) => ({ org: { name: kit.centre, kind: 'Coaching centre', logo: L.centreLogo || '' }, person: { name: T.name, role: 'Teacher', id: (T.subjects || []).join(', ') }, slips: slips(list).map(m.coachingSlip) });
    const payslips = (list) => import('./payslip.mjs?v=ps3').then((m) => m.printPayslips(psArgs(m, list))).catch(() => window.alert('The payslip could not open. Please try again.'));
    // Batch 98: Download saves the PDF straight to Downloads with its name set ("Payslip - <teacher> - <month>.pdf").
    const savePs = (list, btn) => { const t = btn.textContent; btn.disabled = true; btn.textContent = 'Preparing…'; import('./payslip.mjs?v=ps3').then((m) => m.downloadPayslips(psArgs(m, list)))
      .catch((e) => window.alert((e && e.message) || 'The PDF could not be made. Please try again.')).finally(() => { btn.disabled = false; btn.textContent = t; }); };
    const dueRows = L.dues.slice(0, 36).map((x) => h('tr', {}, h('td', {}, monthLabel(x.cycle)), h('td', {}, money(x.basePaise)), h('td', {}, x.bonusPaise ? '+' + money(x.bonusPaise) : '—'), h('td', {}, x.deductionPaise ? '−' + money(x.deductionPaise) : '—'), h('td', {}, money(x.amountPaise)), h('td', {}, money(x.paidPaise)), h('td', {}, money(x.balancePaise)),
      h('td', {}, h('span', { class: 'pill ' + (x.balancePaise === 0 ? 'paid' : x.paidPaise ? 'partial' : 'overdue') }, x.balancePaise === 0 ? 'Paid' : x.paidPaise ? 'Part paid' : 'Due')), h('td', { class: 'row-actions' }, h('button', { type: 'button', 'aria-label': 'Download the payslip for ' + monthLabel(x.cycle), onclick: (e) => savePs([x], e.currentTarget) }, '⬇ Payslip'), h('button', { type: 'button', 'aria-label': 'Print the payslip for ' + monthLabel(x.cycle), onclick: () => payslips([x]) }, '🖨 Print'), h('button', { type: 'button', onclick: () => adjustForm(T, x) }, 'Adjust'))));
    const payRows = L.payments.map((p) => h('tr', {}, h('td', {}, dmy(p.paidOn)), h('td', {}, p.receiptNo), h('td', {}, money(p.amountPaise)), h('td', {}, p.cycles.map((c) => monthLabel(c)).join(', ') || '—'), h('td', {}, methodName(p.method)), h('td', {}, p.reference || '—'), h('td', {}, h('span', { class: 'pill ' + (p.status === 'posted' ? 'paid' : 'overdue') }, p.status === 'posted' ? 'Posted' : 'Reversed')),
      h('td', { class: 'row-actions' }, h('button', { type: 'button', onclick: () => openReceipt(p.receiptNo) }, 'Receipt'), p.status === 'posted' ? h('button', { type: 'button', onclick: () => reverse('coachingSalaryReverse', p.id, 'salary payment') }, 'Reverse') : null)));
    const showPay = A.openPay && open.length; A.openPay = false;
    put(out, h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => { A.teacher = ''; run(); } }, '‹ All teachers'), h('button', { type: 'button', disabled: !L.dues.length, onclick: (e) => savePs(L.dues, e.currentTarget) }, '⬇ Download all payslips'), h('button', { type: 'button', disabled: !L.dues.length, onclick: () => payslips(L.dues) }, '🖨 Print all payslips'), h('button', { class: 'gold', type: 'button', disabled: !open.length, onclick: () => payForm(T, open) }, 'Pay salary'), h('button', { type: 'button', onclick: () => salaryForm(T.id, T.name, T.salaryPaise) }, T.salaryPaise ? 'Change salary' : 'Set salary')),
      h('h2', {}, T.name), h('p', { class: 'hint' }, [(T.subjects || []).join(', '), T.mobile, T.salaryPaise ? 'Salary ' + money(T.salaryPaise) + ' a month' : 'No salary set'].filter(Boolean).join(' · ')),
      h('div', { class: 'grid fx-grid' }, card('Billed so far', money(tot.billedPaise)), card('Paid', money(tot.paidPaise), 'good'), card('Salary due', money(tot.duePaise), tot.duePaise ? 'warn' : 'good'), card('Bonus / deduction', '+' + money(tot.bonusPaise) + ' / −' + money(tot.deductionPaise)), card('Last paid', tot.lastPaidOn ? dmy(tot.lastPaidOn) : '—')),
      h('h2', {}, 'Month-wise salary'), table(['Month', 'Salary', 'Bonus', 'Deduction', 'Payable', 'Paid', 'Balance', 'Status', ''], dueRows, 'No salary has been billed yet. Set the monthly salary first.'),
      h('h2', {}, 'Payments and receipts'), table(['Date', 'Receipt', 'Amount', 'For', 'Method', 'Reference', 'Status', ''], payRows, 'No salary has been paid yet.'),
      T.plan.length ? h('p', { class: 'hint' }, 'Salary history: ' + T.plan.map((e) => monthLabel(e.from) + ' ' + (e.paise ? money(e.paise) : 'stopped')).join(' · ')) : null);
    if (showPay) payForm(T, open);
  }
  function payForm(T, open) {
    const key = newKey(); const msg = h('p', { class: 'msg err', role: 'alert' }); const owe = open.reduce((a, x) => a + x.balancePaise, 0); const preview = h('p', { class: 'hint ok' });
    const amount = inp('amount', 'text', rupees(owe), { inputmode: 'decimal' }); const apply = sel('cycle', [['', 'Oldest months first'], ...open.slice().reverse().map((x) => [x.cycle, monthLabel(x.cycle) + ' (' + money(x.balancePaise) + ')'])], '');
    const show = () => { const a = Math.round(Number(String(amount.value).replace(/[₹,\s]/g, '')) * 100); const due = apply.value ? (open.find((x) => x.cycle === apply.value) || {}).balancePaise || 0 : owe; preview.textContent = !Number.isFinite(a) || a <= 0 ? '' : a > due ? 'This is more than the ' + money(due) + ' due. Add a bonus first to pay more.' : a < due ? money(a) + ' is a part payment. ' + money(due - a) + ' stays due.' : 'This clears the salary due.'; };
    amount.addEventListener('input', show); apply.addEventListener('change', show); show();
    const f = h('form', { class: 'formcard fx-form', novalidate: true, onsubmit: async (e) => { e.preventDefault(); const fd = new FormData(f); const btn = f.querySelector('button[type=submit]'); if (btn.disabled) return; btn.disabled = true; say(msg, 'Saving.');
      try { const r = await api('coachingSalaryPay', { teacherId: T.id, amount: fd.get('amount'), method: fd.get('method'), paidOn: fd.get('paidOn'), reference: fd.get('reference'), note: fd.get('note'), cycle: fd.get('cycle'), idempotencyKey: key }); await run(); openReceipt(r.receiptNo); } catch (er) { btn.disabled = false; say(msg, errOf(er)); } } },
      h('h2', {}, 'Pay salary: ' + T.name), h('p', {}, 'Salary due ' + money(owe)), h('div', { class: 'two' }, field('Amount paid (₹)', amount), field('Payment method', sel('method', METHODS, 'cash'))), h('div', { class: 'two' }, field('Date paid', inp('paidOn', 'date', today(), { max: today() })), field('Reference (cheque no. / UPI ref., optional)', inp('reference', 'text', '', { maxlength: 40 }))),
      field('Pay for', apply), field('Remarks (optional)', inp('note', 'text', '', { maxlength: 100 })), preview, msg, h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'submit' }, 'Save and get receipt'), h('button', { type: 'button', onclick: () => run() }, 'Cancel')));
    put(out, f);
  }
  function adjustForm(T, x) {
    const msg = h('p', { class: 'msg err', role: 'alert' });
    const f = h('form', { class: 'formcard fx-form', novalidate: true, onsubmit: async (e) => { e.preventDefault(); const fd = new FormData(f); say(msg, 'Saving.'); try { await api('coachingSalaryAdjust', { teacherId: T.id, cycle: x.cycle, bonus: fd.get('bonus'), deduction: fd.get('deduction'), reason: fd.get('reason') }); run(); } catch (er) { say(msg, errOf(er)); } } },
      h('h2', {}, 'Adjust ' + monthLabel(x.cycle) + ': ' + T.name), h('p', {}, 'Salary ' + money(x.basePaise) + ' · already paid ' + money(x.paidPaise)), h('div', { class: 'two' }, field('Bonus (₹)', inp('bonus', 'text', x.bonusPaise ? rupees(x.bonusPaise) : '', { inputmode: 'decimal' })), field('Deduction (₹)', inp('deduction', 'text', x.deductionPaise ? rupees(x.deductionPaise) : '', { inputmode: 'decimal' }))),
      field('Reason (required, kept in the audit trail)', inp('reason', 'text', '', { maxlength: 200, placeholder: 'Festival bonus / 2 days absent' })), msg, h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'submit' }, 'Save'), h('button', { type: 'button', onclick: () => run() }, 'Cancel')));
    put(out, f);
  }

  // ---------- categories (shared by Expenses and Other Income) ----------
  function categoryPanel(kind, list, custom) {
    const msg = h('p', { class: 'msg err', role: 'alert' }); const add = inp('add', 'text', '', { maxlength: 40, placeholder: kind === 'income' ? 'For example: Exam form fee' : 'For example: Bus hire' });
    const f = h('div', { class: 'formcard fx-form' }, h('h2', {}, kind === 'income' ? 'Income categories' : 'Expense categories'), h('p', { class: 'hint' }, 'The built-in names stay. Your own names can be removed; older entries keep the name they were saved with.'),
      h('div', { class: 'fx-chips' }, list.map((n) => h('span', { class: 'chip' }, n, custom.includes(n) ? h('button', { type: 'button', 'aria-label': 'Remove ' + n, onclick: () => api('coachingCategorySave', { kind, remove: n }).then(() => run()).catch((e) => say(msg, failText(e))) }, '×') : null))),
      h('div', { class: 'two' }, field('New category', add), h('label', {}, ' ', h('button', { class: 'gold', type: 'button', onclick: () => api('coachingCategorySave', { kind, add: add.value }).then(() => run()).catch((e) => say(msg, errOf(e))) }, 'Add category'))), msg, h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => run() }, 'Done')));
    put(out, f);
  }
  function entryForm(kind, cats) {
    const key = newKey(); const msg = h('p', { class: 'msg err', role: 'alert' }); const inc = kind === 'income';
    const f = h('form', { class: 'formcard fx-form', novalidate: true, onsubmit: async (e) => { e.preventDefault(); const fd = new FormData(f); const btn = f.querySelector('button[type=submit]'); if (btn.disabled) return; btn.disabled = true; say(msg, 'Saving.');
      try { await api(inc ? 'coachingIncomeAdd' : 'coachingExpenseAdd', { amount: fd.get('amount'), category: fd.get('category'), title: fd.get('title'), date: fd.get('date'), method: fd.get('method'), party: fd.get('party'), reference: fd.get('reference'), note: fd.get('note'), idempotencyKey: key }); run(); } catch (er) { btn.disabled = false; say(msg, errOf(er)); } } },
      h('h2', {}, inc ? 'Add other income' : 'Add expense'), h('div', { class: 'two' }, field('Amount (₹)', inp('amount', 'text', '', { inputmode: 'decimal' })), field('Category', sel('category', cats.map((c) => [c, c]), cats[0] || ''))),
      h('div', { class: 'two' }, field('Title (optional)', inp('title', 'text', '', { maxlength: 80, placeholder: inc ? 'Workshop fees, 12 students' : 'November room rent' })), field(inc ? 'Received from (optional)' : 'Paid to (optional)', inp('party', 'text', '', { maxlength: 60 }))),
      h('div', { class: 'two' }, field(inc ? 'Date received' : 'Date paid', inp('date', 'date', today(), { max: today() })), field('Payment method', sel('method', METHODS, 'cash'))), h('div', { class: 'two' }, field('Reference (optional)', inp('reference', 'text', '', { maxlength: 40 })), field('Remarks (optional)', inp('note', 'text', '', { maxlength: 100 }))),
      msg, h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'submit' }, 'Save'), cancel));
    put(out, f);
  }
  function entryTable(items, kind) {
    return table(['Date', 'Category', 'Title', kind === 'income' ? 'From' : 'Paid to', 'Amount', 'Method', 'Reference', 'Status', ''], items.map((x) => h('tr', {}, h('td', {}, dmy(x.date)), h('td', {}, x.category), h('td', {}, x.title, x.recurring ? h('small', { class: 'fx-sub' }, 'Recurring') : null), h('td', {}, x.party || '—'), h('td', {}, h('b', {}, money(x.amountPaise))), h('td', {}, methodName(x.method)), h('td', {}, x.reference || '—'),
      h('td', {}, h('span', { class: 'pill ' + (x.status === 'posted' ? 'paid' : 'overdue') }, x.status === 'posted' ? 'Posted' : 'Reversed'), x.reverseReason ? h('small', { class: 'fx-sub', title: x.reverseReason }, x.reverseReason.slice(0, 30)) : null),
      h('td', { class: 'row-actions' }, x.status === 'posted' ? h('button', { type: 'button', onclick: () => reverse(kind === 'income' ? 'coachingIncomeReverse' : 'coachingExpenseReverse', x.id, kind === 'income' ? 'income entry' : 'expense') }, 'Reverse') : null))), 'Nothing recorded for these dates.');
  }
  function breakdown(d) {
    return d.byCategory.length ? h('div', { class: 'fx-panel' }, h('h2', { style: 'margin-top:0' }, 'By category'), d.byCategory.map((c) => h('div', { class: 'fx-bk' }, h('span', {}, c.category + ' (' + c.count + ')'), bar(d.totalPaise ? Math.round((c.amountPaise / d.totalPaise) * 100) : 0), h('b', {}, money(c.amountPaise))))) : null;
  }
  function rangeBar(st, inc) {
    const from = inp('from', 'date', st.from); const to = inp('to', 'date', st.to, { max: today() }); const q = inp('q', 'search', st.q, { placeholder: 'Search title, person or reference' });
    return { from, to, q, node: h('div', { class: 'toolbar' }, h('label', {}, 'From', from), h('label', {}, 'To', to), h('button', { type: 'button', onclick: () => { if (from.value && to.value) { st.from = from.value; st.to = to.value; run(); } } }, 'Show'), q) };
  }

  // ---------- Expenses ----------
  async function expenses() {
    const st = stateOf(kit, 'ex'); const d = await api('coachingExpenseList', { from: st.from, to: st.to }); const rb = rangeBar(st); const list = h('div', {}); const cat = sel('cat', [['', 'All categories'], ...d.categories.map((c) => [c, c])], st.cat);
    const paint = () => { const items = d.items.filter((x) => (!st.cat || x.category === st.cat) && (!st.q || (x.title + ' ' + x.party + ' ' + x.reference + ' ' + x.category).toLowerCase().includes(st.q))); const live = items.filter((x) => x.status === 'posted');
      put(list, h('div', { class: 'grid fx-grid' }, card('Total expenses', money(live.reduce((a, x) => a + x.amountPaise, 0)), 'bad', live.length + ' entr' + (live.length === 1 ? 'y' : 'ies')), card('Biggest category', d.byCategory[0] ? d.byCategory[0].category : '—', '', d.byCategory[0] ? money(d.byCategory[0].amountPaise) : ''), card('Recurring due to post', String(d.pendingCount), d.pendingCount ? 'warn' : 'good', d.pendingCount ? money(d.pendingPaise) : 'Nothing waiting')), breakdown(d), h('h2', {}, 'Expenses from ' + dmy(d.from) + ' to ' + dmy(d.to)), entryTable(items, 'expense')); };
    rb.q.addEventListener('input', () => { st.q = rb.q.value.trim().toLowerCase(); paint(); }); cat.addEventListener('change', () => { st.cat = cat.value; paint(); });
    const pending = d.pendingCount ? h('div', { class: 'fx-panel fx-note' }, h('b', {}, d.pendingCount + ' recurring expense' + (d.pendingCount === 1 ? ' is' : 's are') + ' due (' + money(d.pendingPaise) + ')'), h('p', { class: 'hint' }, d.templates.filter((t) => t.due.length).map((t) => t.title + ' × ' + t.due.length).join(' · ')),
      h('button', { class: 'gold', type: 'button', onclick: (e) => busy(e.target, async () => { await api('coachingRecurringRun', {}); run(); }) }, 'Post due expenses')) : null;
    const tpl = d.templates.length ? table(['Title', 'Category', 'Amount', 'Day', 'Method', 'From', 'Status', ''], d.templates.map((t) => h('tr', {}, h('td', {}, t.title), h('td', {}, t.category), h('td', {}, money(t.amountPaise)), h('td', {}, String(t.dayOfMonth)), h('td', {}, methodName(t.method)), h('td', {}, monthLabel(t.startCycle)), h('td', {}, h('span', { class: 'pill ' + (t.status === 'active' ? 'paid' : 'archived') }, t.status === 'active' ? 'Active' : 'Paused')),
      h('td', { class: 'row-actions' }, h('button', { type: 'button', onclick: () => templateForm(d.categories, t) }, 'Edit'), h('button', { type: 'button', onclick: () => api('coachingTemplateStatus', { templateId: t.id, status: t.status === 'active' ? 'paused' : 'active' }).then(() => run()).catch((e) => window.alert(failText(e))) }, t.status === 'active' ? 'Pause' : 'Resume'))))) : h('p', { class: 'empty' }, 'No recurring expenses yet. Add rent, electricity or internet once and post it each month with one tap.');
    put(out, pending, h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'button', onclick: () => entryForm('expense', d.categories) }, 'Add expense'), h('button', { type: 'button', onclick: () => templateForm(d.categories) }, 'Add recurring expense'), h('button', { type: 'button', onclick: () => categoryPanel('expense', d.categories, d.customCategories) }, 'Categories'),
      h('button', { type: 'button', onclick: () => dl('expenses-' + d.from + '-to-' + d.to + '.csv', csv(['Date', 'Category', 'Title', 'Paid to', 'Amount (INR)', 'Method', 'Reference', 'Status'], d.items.map((x) => [x.date, x.category, x.title, x.party, rupees(x.amountPaise), methodName(x.method), x.reference, x.status]))) }, 'Download CSV')),
      (rb.node.append(cat), rb.node), list, h('h2', {}, 'Recurring expenses'), tpl, h('p', { class: 'hint' }, 'A recurring expense is posted only when you press “Post due expenses”, once per month per template, so nothing is ever added without you.')); paint();
  }
  function templateForm(cats, t) {
    const msg = h('p', { class: 'msg err', role: 'alert' });
    const f = h('form', { class: 'formcard fx-form', novalidate: true, onsubmit: async (e) => { e.preventDefault(); const fd = new FormData(f); say(msg, 'Saving.'); try { await api('coachingTemplateSave', { templateId: t ? t.id : '', values: { title: fd.get('title'), category: fd.get('category'), amount: fd.get('amount'), dayOfMonth: fd.get('day'), method: fd.get('method'), party: fd.get('party'), startCycle: fd.get('start') } }); run(); } catch (er) { say(msg, errOf(er)); } } },
      h('h2', {}, t ? 'Edit recurring expense' : 'Add recurring expense'), h('div', { class: 'two' }, field('Title', inp('title', 'text', t ? t.title : '', { maxlength: 80, placeholder: 'Room rent' })), field('Category', sel('category', cats.map((c) => [c, c]), t ? t.category : cats[0]))),
      h('div', { class: 'two' }, field('Amount each month (₹)', inp('amount', 'text', t ? rupees(t.amountPaise) : '', { inputmode: 'decimal' })), field('Day of the month (1–28)', inp('day', 'number', t ? t.dayOfMonth : 5, { min: 1, max: 28 }))),
      h('div', { class: 'two' }, field('Payment method', sel('method', METHODS, t ? t.method : 'bank')), field('Paid to (optional)', inp('party', 'text', t ? t.party : '', { maxlength: 60 }))), field('First month', inp('start', 'month', t ? t.startCycle : S.cycle)),
      h('p', { class: 'hint' }, 'Months before today are posted when you press “Post due expenses”. Choose this month to start from now.'), msg, h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'submit' }, 'Save'), cancel));
    put(out, f);
  }

  // ---------- Other income ----------
  async function income() {
    const st = stateOf(kit, 'inc'); const d = await api('coachingIncomeList', { from: st.from, to: st.to }); const rb = rangeBar(st, true); const list = h('div', {}); const cat = sel('cat', [['', 'All categories'], ...d.categories.map((c) => [c, c])], st.cat);
    const paint = () => { const items = d.items.filter((x) => (!st.cat || x.category === st.cat) && (!st.q || (x.title + ' ' + x.party + ' ' + x.reference + ' ' + x.category).toLowerCase().includes(st.q))); const live = items.filter((x) => x.status === 'posted');
      put(list, h('div', { class: 'grid fx-grid' }, card('Other income', money(live.reduce((a, x) => a + x.amountPaise, 0)), 'good', live.length + ' entr' + (live.length === 1 ? 'y' : 'ies')), card('Biggest source', d.byCategory[0] ? d.byCategory[0].category : '—', '', d.byCategory[0] ? money(d.byCategory[0].amountPaise) : '')), breakdown(d), h('h2', {}, 'Income from ' + dmy(d.from) + ' to ' + dmy(d.to)), entryTable(items, 'income')); };
    rb.q.addEventListener('input', () => { st.q = rb.q.value.trim().toLowerCase(); paint(); }); cat.addEventListener('change', () => { st.cat = cat.value; paint(); });
    put(out, h('p', { class: 'hint' }, 'Money that is not student fees: study material sales, workshops, late fees, donations, hall rent. Student fees are recorded under Student Fees.'), h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'button', onclick: () => entryForm('income', d.categories) }, 'Add income'), h('button', { type: 'button', onclick: () => categoryPanel('income', d.categories, d.customCategories) }, 'Categories'),
      h('button', { type: 'button', onclick: () => dl('other-income-' + d.from + '-to-' + d.to + '.csv', csv(['Date', 'Category', 'Title', 'Received from', 'Amount (INR)', 'Method', 'Reference', 'Status'], d.items.map((x) => [x.date, x.category, x.title, x.party, rupees(x.amountPaise), methodName(x.method), x.reference, x.status]))) }, 'Download CSV')), (rb.node.append(cat), rb.node), list); paint();
  }
  return { Salaries: salaries, Expenses: expenses, 'Other Income': income }[tab]();
}
