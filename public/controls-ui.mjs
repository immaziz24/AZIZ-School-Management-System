// Fees & Finance, Phase 4: Reminders (manual WhatsApp), Audit History, refunds, premium reports and the access note. Owner only.
// Every number comes from the server. WhatsApp opens with the message ready; the owner reads it and presses send. Nothing is sent automatically.
import { xlsxBlob, reportPdf } from './reports-ui.mjs?v=rp-1';

const ACTIONS = { 'payment-recorded': 'Payment recorded', 'payment-reversed': 'Payment reversed', 'charge-adjusted': 'Fee amount adjusted', 'charge-discount': 'Discount given', 'charge-waiver': 'Fee waived', 'charge-added': 'Exam or other fee added', 'fee-plan-changed': 'Fee plan changed',
  'salary-set': 'Salary set', 'salary-adjusted': 'Salary adjusted', 'salary-paid': 'Salary paid', 'salary-reversed': 'Salary payment reversed', 'expense-added': 'Expense added', 'expense-reversed': 'Expense reversed', 'income-added': 'Income added', 'income-reversed': 'Income reversed',
  'category-added': 'Category added', 'category-removed': 'Category removed', 'template-added': 'Recurring expense added', 'template-edited': 'Recurring expense edited', 'template-paused': 'Recurring expense paused', 'template-active': 'Recurring expense resumed', 'recurring-posted': 'Recurring expenses posted',
  'refund-paid': 'Refund paid', 'refund-reversed': 'Refund reversed', 'reminder-sent': 'Reminder sent' };
const GROUPS = [['', 'Everything'], ['payment-', 'Payments'], ['refund-', 'Refunds'], ['charge-|fee-plan-', 'Fees, discounts and waivers'], ['salary-', 'Salaries'], ['expense-|template-|recurring-', 'Expenses'], ['income-', 'Other income'], ['category-', 'Categories'], ['reminder-', 'Reminders']];
const istText = (ms) => { const d = new Date(Number(ms) + 330 * 60000).toISOString(); return d.slice(8, 10) + '-' + d.slice(5, 7) + '-' + d.slice(0, 4) + ' ' + d.slice(11, 16); };

// ---------- WhatsApp reminder wording: English, Hindi, Bengali; friendly, overdue, final ----------
const LANGS = [['en', 'English'], ['hi', 'हिन्दी'], ['bn', 'বাংলা']];
const TONES = [['friendly', 'Friendly reminder'], ['overdue', 'Overdue'], ['final', 'Final reminder']];
const WORDS = {
  en: { hello: 'Dear Parent,', lead: { friendly: 'This is a friendly reminder about the fee below.', overdue: 'The fee below is now overdue.', final: 'This is a final reminder. The fee below is still pending.' }, student: 'Student', cls: 'Class', amount: 'Outstanding Fees', due: 'Due Date', asap: 'as soon as possible',
    close: { friendly: 'Kindly clear the fees at your earliest convenience. If you have already paid, please ignore this message.', overdue: 'Kindly clear the overdue fees at the earliest. If you have already paid, please ignore this message.', final: 'Please clear the dues now. If there is any difficulty, please speak to us.' }, thanks: 'Thank you,' },
  hi: { hello: 'प्रिय अभिभावक,', lead: { friendly: 'नीचे दी गई फीस के बारे में यह एक विनम्र अनुस्मारक है।', overdue: 'नीचे दी गई फीस की देय तिथि बीत चुकी है।', final: 'यह अंतिम अनुस्मारक है। नीचे दी गई फीस अभी भी बकाया है।' }, student: 'छात्र', cls: 'कक्षा', amount: 'बकाया फीस', due: 'देय तिथि', asap: 'जल्द से जल्द',
    close: { friendly: 'कृपया सुविधानुसार जल्द फीस जमा करें। यदि आप पहले ही भुगतान कर चुके हैं, तो इस संदेश को अनदेखा करें।', overdue: 'कृपया बकाया फीस जल्द से जल्द जमा करें। यदि आप पहले ही भुगतान कर चुके हैं, तो इस संदेश को अनदेखा करें।', final: 'कृपया अब बकाया फीस जमा करें। कोई कठिनाई हो तो कृपया हमसे बात करें।' }, thanks: 'धन्यवाद,' },
  bn: { hello: 'প্রিয় অভিভাবক,', lead: { friendly: 'নিচের ফি সম্পর্কে এটি একটি বিনম্র অনুস্মারক।', overdue: 'নিচের ফি-এর নির্ধারিত তারিখ পেরিয়ে গেছে।', final: 'এটি চূড়ান্ত অনুস্মারক। নিচের ফি এখনও বকেয়া আছে।' }, student: 'ছাত্র/ছাত্রী', cls: 'শ্রেণি', amount: 'বকেয়া ফি', due: 'শেষ তারিখ', asap: 'যত দ্রুত সম্ভব',
    close: { friendly: 'অনুগ্রহ করে সুবিধামতো দ্রুত ফি জমা দিন। আপনি যদি আগেই পরিশোধ করে থাকেন, তবে এই বার্তাটি উপেক্ষা করুন।', overdue: 'অনুগ্রহ করে বকেয়া ফি দ্রুত জমা দিন। আপনি যদি আগেই পরিশোধ করে থাকেন, তবে এই বার্তাটি উপেক্ষা করুন।', final: 'অনুগ্রহ করে এখন বকেয়া ফি জমা দিন। কোনো অসুবিধা থাকলে আমাদের জানান।' }, thanks: 'ধন্যবাদ,' } };
export const reminderText = ({ lang, tone, centre, name, className, owe, due, money, dmy }) => { const w = WORDS[lang] || WORDS.en; return [w.hello, '', w.lead[tone], '', w.student + ': ' + name, w.cls + ': ' + className, w.amount + ': ' + money(owe), w.due + ': ' + (due ? dmy(due) : w.asap), '', w.close[tone], '', w.thanks, centre].join('\n'); };
export const whatsappLink = (mobile, text) => { const d = String(mobile || '').replace(/\D/g, ''); const n = d.length === 10 ? '91' + d : d; return 'https://wa.me/' + n + '?text=' + encodeURIComponent(text); };

export function openReminder(kit, row, onDone) {
  const { h, money, dmy, api, failText, centre, sel, field } = kit; const owe = (row.balancePaise || 0) + (row.prevDuePaise || 0); const defTone = row.overdue ? 'overdue' : 'friendly';
  const lang = sel('lang', LANGS, 'en'); const tone = sel('tone', TONES, defTone); const ta = h('textarea', { rows: 12, 'aria-label': 'Message', style: 'width:100%' }); const msg = h('p', { class: 'msg err', role: 'alert' });
  const build = () => { ta.value = reminderText({ lang: lang.value, tone: tone.value, centre, name: row.name, className: row.className, owe, due: row.nextDue, money, dmy }); };
  lang.addEventListener('change', build); tone.addEventListener('change', build); build();
  const sheet = h('div', { class: 'receipt-sheet fx-modal', role: 'dialog', 'aria-label': 'WhatsApp reminder' });
  sheet.append(h('div', { class: 'fx-rc formcard fx-form' }, h('h2', {}, 'WhatsApp reminder: ' + row.name), h('p', { class: 'hint' }, 'Guardian: ' + (row.guardianName || '—') + ' · ' + (row.guardianMobile || 'no mobile number') + ' · owes ' + money(owe) + (row.lastReminderOn ? ' · last reminded ' + dmy(row.lastReminderOn) : '')),
    h('div', { class: 'two' }, field('Language', lang), field('Message type', tone)), field('Message (you can edit it)', ta), msg,
    h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'button', disabled: !row.guardianMobile, onclick: async (e) => { const b = e.target; if (b.disabled) return; if (!String(ta.value).trim()) { msg.textContent = 'The message is empty.'; return; } b.disabled = true;
        window.open(whatsappLink(row.guardianMobile, ta.value), '_blank', 'noopener');
        try { if (row.studentId) await api('coachingReminderMark', { studentId: row.studentId, tone: tone.value }); sheet.remove(); if (onDone) onDone(); } catch (er) { b.disabled = false; msg.textContent = failText(er); } } }, 'Open WhatsApp'), h('button', { type: 'button', onclick: () => sheet.remove() }, 'Close')),
    h('p', { class: 'hint' }, 'WhatsApp opens with this message ready. You press send there. The app only keeps a note that you reminded this family.')));
  document.body.append(sheet);
}

function parts(kit, out) {
  const { api, h, put, field, inp, sel, card, table, failText, money, rupees, dmy, methodName, today, dl, csv, run, S, load, pill, newKey, METHODS, say } = kit;
  const xl = (file, name, head, rows) => { const b = xlsxBlob([{ name, head, rows }]); kit.saveBlob(b, file); };
  const addDay = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

  // ---------- Reminders ----------
  async function reminders() {
    const d = await load(); const owing = d.rows.filter((r) => r.balancePaise + r.prevDuePaise > 0); const st = (kit.R = kit.R || { f: 'overdue', cls: '', q: '' });
    const classes = [...new Set(owing.map((r) => r.className))].sort((x, y) => String(x).localeCompare(String(y), 'en', { numeric: true })); const list = h('div', {});
    const f = sel('f', [['overdue', 'Overdue'], ['all', 'Everyone who owes'], ['never', 'Never reminded'], ['nomobile', 'No mobile number']], st.f); const c = sel('cls', [['', 'All classes'], ...classes.map((x) => [x, x])], st.cls); const q = inp('q', 'search', st.q, { placeholder: 'Search student or guardian' });
    const paint = () => { const rows = owing.filter((r) => (!st.cls || r.className === st.cls) && (!st.q || (r.name + ' ' + r.guardianName + ' ' + r.guardianMobile).toLowerCase().includes(st.q)) && (st.f === 'all' || (st.f === 'overdue' && r.overdue) || (st.f === 'never' && !r.lastReminderOn) || (st.f === 'nomobile' && !r.guardianMobile))).sort((a, b) => (b.balancePaise + b.prevDuePaise) - (a.balancePaise + a.prevDuePaise));
      const total = rows.reduce((a, r) => a + r.balancePaise + r.prevDuePaise, 0);
      put(list, h('div', { class: 'grid fx-grid' }, card('Families to remind', String(rows.length), rows.length ? 'warn' : 'good', 'Of ' + owing.length + ' who owe'), card('Amount they owe', money(total), 'bad'), card('Overdue', String(owing.filter((r) => r.overdue).length), 'bad'), card('Reminded already', String(owing.filter((r) => r.lastReminderOn).length))),
        table(['Student', 'Class', 'Guardian', 'Owes', 'Status', 'Last reminder', ''], rows.map((r) => h('tr', {}, h('td', {}, h('b', {}, r.name)), h('td', {}, r.className), h('td', {}, r.guardianName || '—', h('small', { class: 'fx-sub' }, r.guardianMobile || 'No mobile number')), h('td', {}, h('b', {}, money(r.balancePaise + r.prevDuePaise))), h('td', {}, pill(r.status, r.overdue)),
          h('td', {}, r.lastReminderOn ? dmy(r.lastReminderOn) : 'Never', r.reminderCount ? h('small', { class: 'fx-sub' }, r.reminderCount + ' sent') : null), h('td', { class: 'row-actions' }, h('button', { class: 'gold', type: 'button', disabled: !r.guardianMobile, onclick: () => openReminder(kit, r, () => { kit.S.data = null; run(); }) }, 'Remind')))), 'Nobody matches this filter.')); };
    f.addEventListener('change', () => { st.f = f.value; paint(); }); c.addEventListener('change', () => { st.cls = c.value; paint(); }); q.addEventListener('input', () => { st.q = q.value.trim().toLowerCase(); paint(); });
    put(out, kit.monthBar(), h('div', { class: 'toolbar' }, f, c, q), list, h('p', { class: 'hint' }, 'Pick a family, check the message, and WhatsApp opens ready to send. English, Hindi and Bengali are available. The app never sends anything by itself.')); paint();
  }

  // ---------- Audit History ----------
  async function audit() {
    const A = (kit.A = kit.A || { from: addDay(today(), -30), to: today(), g: '', q: '' }); const from = inp('from', 'date', A.from, { max: today() }); const to = inp('to', 'date', A.to, { max: today() }); const g = sel('g', GROUPS.map((x, i) => [String(i), x[1]]), String(A.g || 0)); const q = inp('q', 'search', A.q, { placeholder: 'Search name, reason or reference' });
    const r = await api('coachingAuditList', { from: A.from, to: A.to }); const list = h('div', {});
    const rows = () => { const grp = GROUPS[Number(g.value)][0]; const re = grp ? new RegExp('^(' + grp + ')') : null; return r.items.filter((x) => (!re || re.test(x.action)) && (!A.q || (ACTIONS[x.action] + ' ' + x.who + ' ' + x.reason + ' ' + x.ref).toLowerCase().includes(A.q))); };
    const paint = () => { const items = rows(); put(list, h('p', { class: 'hint' }, items.length + ' entr' + (items.length === 1 ? 'y' : 'ies') + (r.truncated ? ' (this period has more than 1,500, so the oldest are missing: choose a shorter period)' : '')),
      table(['When', 'What happened', 'Student / teacher', 'Amount', 'Reference', 'Reason', 'By'], items.map((x) => h('tr', {}, h('td', {}, istText(x.at)), h('td', {}, h('b', {}, ACTIONS[x.action] || x.action)), h('td', {}, x.who || '—'), h('td', {}, x.amountPaise === null ? '—' : money(x.amountPaise)), h('td', {}, x.ref || '—'), h('td', {}, x.reason || '—'), h('td', {}, x.by))), 'No money actions were recorded in this period.'),
      h('div', { class: 'actions' }, h('button', { type: 'button', disabled: !items.length, onclick: () => dl('audit-history-' + r.from + '-to-' + r.to + '.csv', csv(['When', 'What happened', 'Student / teacher', 'Amount (INR)', 'Reference', 'Reason', 'By'], items.map((x) => [istText(x.at), ACTIONS[x.action] || x.action, x.who, x.amountPaise === null ? '' : rupees(x.amountPaise), x.ref, x.reason, x.by]))) }, 'Download CSV'),
        h('button', { type: 'button', disabled: !items.length, onclick: () => xl('audit-history-' + r.from + '-to-' + r.to + '.xlsx', 'Audit history', ['When', 'What happened', 'Student / teacher', 'Amount (INR)', 'Reference', 'Reason', 'By'], items.map((x) => [istText(x.at), ACTIONS[x.action] || x.action, x.who, x.amountPaise === null ? '' : x.amountPaise / 100, x.ref, x.reason, x.by])) }, 'Download Excel'))); };
    g.addEventListener('change', paint); q.addEventListener('input', () => { A.q = q.value.trim().toLowerCase(); paint(); });
    put(out, h('p', { class: 'hint' }, 'Every payment, reversal, refund, discount, waiver, salary, expense and reminder is kept here with the date, the amount and the reason. Records are never deleted; a mistake is reversed and both entries stay visible.'),
      h('div', { class: 'toolbar' }, h('label', {}, 'From', from), h('label', {}, 'To', to), h('button', { type: 'button', onclick: () => { if (from.value && to.value) { A.from = from.value; A.to = to.value; A.g = g.value; run(); } } }, 'Show'), g, q), list); paint();
  }

  // ---------- Reports: premium PDF and Excel ----------
  const REPORTS_ALL = [['month', 'Monthly financial statement'], ['year', 'Yearly financial summary (April to March)'], ['day', 'Daily cash register'], ['classes', 'Class-wise fee collection'], ['owing', 'Outstanding fees'], ['expenses', 'Expense report'], ['income', 'Other income report'], ['salary', 'Teacher salary report']];
  const REPORTS = kit.tuition ? REPORTS_ALL.filter((r) => r[0] !== 'salary') : REPORTS_ALL;
  async function logoOf() { try { return (await api('institutionLogoGet', {})).dataUrl || ''; } catch { return ''; } }
  // Each report becomes one description: PDF tables show text, Excel sheets get real numbers. A money column is { m: true }.
  const T = (title, cols, items, total) => { const fmt = (x, c) => (c.m ? money(c.v(x)) : String(c.v(x) ?? '')); const tbl = { title, head: cols.map((c) => c.h), align: cols.map((c) => (c.m || c.n ? 'r' : 'l')), rows: items.map((x) => cols.map((c) => fmt(x, c))), total: !!total };
    return { tbl, sheet: { name: title, head: cols.map((c) => c.h + (c.m ? ' (INR)' : '')), rows: items.map((x) => cols.map((c) => (c.m ? c.v(x) / 100 : c.v(x) ?? ''))) } }; };
  const fy = (sy) => 'FY ' + sy + '-' + String(sy + 1).slice(2); const fyOf = (date) => (Number(date.slice(5, 7)) >= 4 ? Number(date.slice(0, 4)) : Number(date.slice(0, 4)) - 1);
  const cyc = (sy) => Array.from({ length: 12 }, (_, i) => { const m = 4 + i; return m <= 12 ? sy + '-' + String(m).padStart(2, '0') : (sy + 1) + '-' + String(m - 12).padStart(2, '0'); });
  async function build(type, p) {
    const label = kit.monthLabel; const S1 = (l, v, t) => [l, money(v), t];
    if (type === 'month' || type === 'year') {
      const sy = type === 'year' ? Number(p.fy) : 0; const from = type === 'year' ? cyc(sy)[0] : kit.shiftMonth(p.cycle, -1); const to = type === 'year' ? cyc(sy)[11] : p.cycle; const r = await api('coachingFinanceSeries', { from, to }); const t = r.totals;
      const cols = [{ h: 'Month', v: (x) => label(x.cycle) }, { h: 'Fees', m: 1, v: (x) => x.feesPaise }, { h: 'Other income', m: 1, v: (x) => x.otherIncomePaise }, { h: 'Total in', m: 1, v: (x) => x.incomePaise }, { h: 'Salaries', m: 1, v: (x) => x.salariesPaise }, { h: 'Expenses', m: 1, v: (x) => x.expensesPaise }, { h: 'Refunds', m: 1, v: (x) => x.refundsPaise }, { h: 'Total out', m: 1, v: (x) => x.outPaise }, { h: 'Cash surplus', m: 1, v: (x) => x.surplusPaise }];
      const rowsFor = type === 'year' ? [...r.rows, { cycle: '', ...t, label: 'Year total' }] : r.rows; const main = T(type === 'year' ? 'Month by month' : 'This month and last month', cols.map((c, i) => (i === 0 ? { h: 'Month', v: (x) => (x.label || label(x.cycle)) } : c)), rowsFor, type === 'year');
      const cur = type === 'year' ? t : r.rows[r.rows.length - 1];
      return { title: type === 'year' ? 'Yearly financial summary' : 'Monthly financial statement', subtitle: type === 'year' ? fy(sy) + ' (April ' + sy + ' to March ' + (sy + 1) + ')' : label(p.cycle), summary: [S1('Money in', cur.incomePaise, 'good'), S1('Money out', cur.outPaise, 'bad'), S1('Cash surplus', cur.surplusPaise, cur.surplusPaise >= 0 ? 'good' : 'bad'), S1('Fees collected', cur.feesPaise), S1('Salaries paid', cur.salariesPaise), S1('Expenses paid', cur.expensesPaise)],
        parts: [main, T('Expenses by category', [{ h: 'Category', v: (x) => x.category }, { h: 'Entries', n: 1, v: (x) => x.count }, { h: 'Amount', m: 1, v: (x) => x.amountPaise }], r.expenseByCategory), T('Other income by category', [{ h: 'Category', v: (x) => x.category }, { h: 'Entries', n: 1, v: (x) => x.count }, { h: 'Amount', m: 1, v: (x) => x.amountPaise }], r.incomeByCategory)],
        note: 'Cash basis: money actually received and paid. Fees billed but not yet paid are not income here. A cash summary for your own records, not an audited statement.' };
    }
    if (type === 'day') {
      const r = await api('coachingDayBook', { from: p.from, to: p.to }); const t = r.totals;
      return { title: 'Daily cash register', subtitle: dmy(r.from) + ' to ' + dmy(r.to), summary: [S1('Money in', t.inPaise, 'good'), S1('Money out', t.outPaise, 'bad'), S1('Net', t.netPaise, t.netPaise >= 0 ? 'good' : 'bad')],
        parts: [T('Day by day', [{ h: 'Date', v: (x) => dmy(x.date) }, { h: 'Fees', m: 1, v: (x) => x.feesPaise }, { h: 'Other income', m: 1, v: (x) => x.otherIncomePaise }, { h: 'Total in', m: 1, v: (x) => x.inPaise }, { h: 'Salaries', m: 1, v: (x) => x.salariesPaise }, { h: 'Expenses', m: 1, v: (x) => x.expensesPaise }, { h: 'Refunds', m: 1, v: (x) => x.refundsPaise }, { h: 'Total out', m: 1, v: (x) => x.outPaise }, { h: 'Net', m: 1, v: (x) => x.netPaise }], r.days)], note: 'Reversed entries and advance credit used against fees are not counted, because no money moved.' };
    }
    if (type === 'classes' || type === 'owing') {
      const d = await api('coachingFeesByClass', { cycle: p.cycle }); const tt = d.totals;
      if (type === 'classes') return { title: 'Class-wise fee collection', subtitle: label(p.cycle), summary: [S1('Billed', tt.billedPaise), S1('Collected', tt.collectedPaise, 'good'), S1('Pending', tt.pendingPaise, 'bad')],
        parts: [T('Classes', [{ h: 'Class', v: (x) => x.className }, { h: 'Students', n: 1, v: (x) => x.students }, { h: 'Billed', m: 1, v: (x) => x.billedPaise }, { h: 'Collected', m: 1, v: (x) => x.collectedPaise }, { h: 'Pending', m: 1, v: (x) => x.pendingPaise }, { h: 'Earlier dues', m: 1, v: (x) => x.prevDuePaise }, { h: 'Overdue', n: 1, v: (x) => x.overdue }, { h: 'Collection', n: 1, v: (x) => x.percent + '%' }], d.classes)] };
      const rows = d.rows.filter((r) => r.balancePaise + r.prevDuePaise > 0).sort((a, b) => (String(a.className).localeCompare(String(b.className), 'en', { numeric: true }) || b.balancePaise + b.prevDuePaise - (a.balancePaise + a.prevDuePaise)));
      return { title: 'Outstanding fees', subtitle: label(p.cycle), summary: [S1('Students who owe', 0), ['Students who owe', String(rows.length), 'bad'], S1('Total outstanding', rows.reduce((a, r) => a + r.balancePaise + r.prevDuePaise, 0), 'bad')].slice(1),
        parts: [T('Students', [{ h: 'Student', v: (x) => x.name }, { h: 'Class', v: (x) => x.className }, { h: 'Guardian', v: (x) => x.guardianName }, { h: 'Mobile', v: (x) => x.guardianMobile }, { h: 'This month', m: 1, v: (x) => x.balancePaise }, { h: 'Earlier', m: 1, v: (x) => x.prevDuePaise }, { h: 'Total owed', m: 1, v: (x) => x.balancePaise + x.prevDuePaise }, { h: 'Due date', v: (x) => (x.nextDue ? dmy(x.nextDue) : '') }], rows)] };
    }
    if (type === 'expenses' || type === 'income') {
      const r = await api(type === 'expenses' ? 'coachingExpenseList' : 'coachingIncomeList', { from: p.from, to: p.to }); const live = r.items.filter((x) => x.status === 'posted'); const cols = [{ h: 'Date', v: (x) => dmy(x.date) }, { h: 'Category', v: (x) => x.category }, { h: 'Title', v: (x) => x.title }, { h: type === 'expenses' ? 'Paid to' : 'From', v: (x) => x.party }, { h: 'Method', v: (x) => methodName(x.method) }, { h: 'Amount', m: 1, v: (x) => x.amountPaise }];
      return { title: type === 'expenses' ? 'Expense report' : 'Other income report', subtitle: dmy(r.from) + ' to ' + dmy(r.to), summary: [S1('Total', r.totalPaise, type === 'expenses' ? 'bad' : 'good'), ['Entries', String(r.count)]], parts: [T('By category', [{ h: 'Category', v: (x) => x.category }, { h: 'Entries', n: 1, v: (x) => x.count }, { h: 'Amount', m: 1, v: (x) => x.amountPaise }], r.byCategory), T('Entries', cols, live)], note: 'Reversed entries are not listed.' };
    }
    const r = await api('coachingSalaryOverview', { cycle: p.cycle });
    return { title: 'Teacher salary report', subtitle: label(p.cycle), summary: [S1('Payable this month', r.totals.payablePaise), S1('Paid this month', r.totals.paidInMonthPaise, 'good'), S1('Salary due in total', r.totals.duePaise, 'bad')],
      parts: [T('Teachers', [{ h: 'Teacher', v: (x) => x.name }, { h: 'Subjects', v: (x) => (x.subjects || []).join(', ') }, { h: 'Monthly salary', m: 1, v: (x) => x.salaryPaise }, { h: 'This month', m: 1, v: (x) => x.monthPayablePaise }, { h: 'Paid', m: 1, v: (x) => x.monthPaidPaise }, { h: 'Earlier due', m: 1, v: (x) => x.earlierDuePaise }, { h: 'Total due', m: 1, v: (x) => x.totalDuePaise }], r.items)] };
  }
  const dmy_ = dmy; const methodName_ = methodName;
  function reportCentre() {
    const type = sel('type', REPORTS, 'month'); const month = inp('cycle', 'month', S.cycle); const fromD = inp('from', 'date', today().slice(0, 8) + '01', { max: today() }); const toD = inp('to', 'date', today(), { max: today() }); const year = sel('fy', Array.from({ length: 5 }, (_, i) => { const y = fyOf(today()) - i; return [String(y), fy(y)]; }), String(fyOf(today())));
    const mBox = h('label', {}, 'Month', month); const rBox = h('span', { class: 'toolbar', style: 'padding:0' }, h('label', {}, 'From', fromD), h('label', {}, 'To', toD)); const yBox = h('label', {}, 'Financial year', year); const msg = h('p', { class: 'msg err', role: 'alert' });
    const vis = () => { const t = type.value; mBox.style.display = ['month', 'classes', 'owing', 'salary'].includes(t) ? '' : 'none'; rBox.style.display = ['day', 'expenses', 'income'].includes(t) ? '' : 'none'; yBox.style.display = t === 'year' ? '' : 'none'; }; type.addEventListener('change', vis); vis();
    const go = async (btn, kind) => { if (btn.disabled) return; const old = btn.textContent; btn.disabled = true; btn.textContent = 'Preparing…'; say(msg, '');
      try { const t = type.value; const r = await build(t, { cycle: month.value || S.cycle, from: fromD.value, to: toD.value, fy: year.value }); const base = (r.title + '-' + r.subtitle).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
        if (kind === 'pdf') { const blob = await reportPdf({ ...kit, pdfFromJpegs: kit.pdfFromJpegs }, { title: r.title, subtitle: r.subtitle, centre: { name: kit.centre, address: (kit.profile.address || kit.profile.locality || ''), mobile: kit.profile.mobile || kit.profile.phone || '', email: kit.profile.email || '' }, logo: await logoOf(), summary: r.summary, tables: r.parts.map((x) => x.tbl), note: r.note }); kit.saveBlob(blob, base + '.pdf'); }
        else kit.saveBlob(xlsxBlob(r.parts.map((x) => x.sheet)), base + '.xlsx'); } catch (e) { say(msg, failText(e)); } btn.disabled = false; btn.textContent = old; };
    return h('div', { class: 'fx-panel' }, h('h2', { style: 'margin-top:0' }, 'Premium PDF reports and Excel files'), h('p', { class: 'hint' }, 'Choose a report and a period. The PDF carries your centre name and logo; the Excel file keeps real numbers you can add up. Both are made on this device.'),
      h('div', { class: 'toolbar' }, field('Report', type), mBox, rBox, yBox), msg, h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'button', onclick: (e) => go(e.target, 'pdf') }, 'Download PDF'), h('button', { type: 'button', onclick: (e) => go(e.target, 'xlsx') }, 'Download Excel')));
  }

  // ---------- refunds ----------
  async function refundsPanel(from, to) {
    const r = await api('coachingRefundList', { from, to });
    return h('div', {}, h('h2', {}, 'Refunds, ' + dmy(r.from) + ' to ' + dmy(r.to)), table(['Date', 'Student', 'Refund of', 'Amount', 'Method', 'Reason', 'Status', ''], r.items.map((x) => h('tr', {}, h('td', {}, dmy(x.date)), h('td', {}, x.studentName), h('td', {}, x.source === 'advance' ? 'Advance credit' : 'Fee paid'), h('td', {}, money(x.amountPaise)), h('td', {}, methodName(x.method)), h('td', {}, x.reason), h('td', {}, h('span', { class: 'pill ' + (x.status === 'posted' ? 'paid' : 'overdue') }, x.status === 'posted' ? 'Posted' : 'Reversed')),
      h('td', { class: 'row-actions' }, x.status === 'posted' ? h('button', { type: 'button', onclick: () => { const reason = window.prompt('Why is this refund being reversed? (required, kept in the audit trail)') || ''; if (reason.trim().length < 5) return; api('coachingRefundReverse', { id: x.id, reason }).then(() => { kit.S.data = null; run(); }).catch((e) => window.alert(failText(e))); } }, 'Reverse') : null))), 'No refunds in this period.'),
      r.items.length ? h('p', { class: 'hint' }, 'Refunds paid: ' + money(r.totalPaise) + '. They count as money out in the registers and reports.') : null);
  }
  function refundForm(out, L, back) {
    const key = newKey(); const msg = h('p', { class: 'msg err', role: 'alert' }); const s = L.student; const paid = L.charges.filter((c) => c.paidPaise > 0); const adv = L.totals.advancePaise;
    const opts = [...(adv > 0 ? [['advance', 'Advance credit (' + money(adv) + ' available)']] : []), ...paid.map((c) => ['fee:' + c.id, kit.kindLabel(c) + ' (' + money(c.paidPaise) + ' paid)'])];
    const what = sel('what', opts, opts[0] ? opts[0][0] : ''); const amount = inp('amount', 'text', '', { inputmode: 'decimal' }); const fill = () => { const v = what.value; amount.value = rupees(v === 'advance' ? adv : (paid.find((c) => 'fee:' + c.id === v) || {}).paidPaise || 0); }; what.addEventListener('change', fill); fill();
    const f = h('form', { class: 'formcard fx-form', novalidate: true, onsubmit: async (e) => { e.preventDefault(); const fd = new FormData(f); const btn = f.querySelector('button[type=submit]'); if (btn.disabled) return; const v = String(fd.get('what')); btn.disabled = true; say(msg, 'Saving.');
      try { await api('coachingRefund', { studentId: s.id, source: v === 'advance' ? 'advance' : 'fee', chargeId: v.startsWith('fee:') ? v.slice(4) : '', amount: fd.get('amount'), method: fd.get('method'), date: fd.get('date'), reference: fd.get('reference'), reason: fd.get('reason'), idempotencyKey: key }); kit.S.data = null; back(); } catch (er) { btn.disabled = false; say(msg, Object.values((er && er.details && er.details.errors) || {})[0] || failText(er)); } } },
      h('h2', {}, 'Refund: ' + s.name), h('p', { class: 'hint' }, 'Money returned to the family. For a fee, the fee is no longer billed by the same amount, so the balance does not change. To cancel a payment that was entered wrongly, use Reverse instead.'),
      opts.length ? [field('Refund of', what), h('div', { class: 'two' }, field('Amount (₹)', amount), field('Returned by', sel('method', METHODS, 'cash'))), h('div', { class: 'two' }, field('Date', inp('date', 'date', today(), { max: today() })), field('Reference (optional)', inp('reference', 'text', '', { maxlength: 40 }))), field('Reason (required, kept in the audit trail)', inp('reason', 'text', '', { maxlength: 200, placeholder: 'Student left the centre' })), msg,
        h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'submit' }, 'Pay refund'), h('button', { type: 'button', onclick: () => back() }, 'Cancel'))] : [h('p', { class: 'empty' }, 'This student has nothing paid or held in advance, so there is nothing to refund.'), h('button', { type: 'button', onclick: () => back() }, 'Back')]);
    put(out, f);
  }
  return { Reminders: reminders, 'Audit History': audit, reportCentre, refundsPanel, refundForm };
}
export const controlsTab = (kit, tab, out) => parts(kit, out)[tab]();
export const reportCentre = (kit) => parts(kit).reportCentre();
export const refundsPanel = (kit, from, to) => parts(kit).refundsPanel(from, to);
export const refundForm = (kit, out, L, back) => parts(kit).refundForm(out, L, back);
export const accessCard = (kit) => kit.h('div', { class: 'fx-panel' }, kit.h('h2', { style: 'margin-top:0' }, 'Who can see the money screens'), kit.h('ul', { class: 'fx-list' }, kit.h('li', {}, 'Only the owner account. Teachers never see Fees & Finance: the menu is hidden and the server refuses every money request from a teacher account.'),
  kit.h('li', {}, 'Every money screen and report is checked on the server each time, not just hidden on the page.'), kit.h('li', {}, 'Browsers cannot read your centre’s records directly; they go through the server only.'), kit.h('li', {}, 'Nothing is deleted. Mistakes are reversed with a reason, and the Audit History tab keeps every step.')));
