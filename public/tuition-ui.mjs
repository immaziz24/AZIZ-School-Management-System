// Tuition and coaching shared screens (Phase 2): dashboard numbers, students, batches, fees, payments, receipts, attendance, reports, settings.
// Every record is read and written through server functions that check the signed-in owner; this file only draws screens.
import { mountSettings, subjectsCard, prefsOf, ALL_CLASSES, ALL_SUBJECTS, requestSettingsView } from './academic-ui.mjs?v=ac-20-verify';
import { mountSetupChecklist, SETUP_TARGETS } from './setup-checklist.mjs?v=sc-1';
import { openReceipt, bulkPdf } from './receipt.mjs?v=rx-4';
import { icon } from './obsidian-icons.mjs?v=ob-4';
const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const money = (p) => '₹' + (Number(p || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: Number(p || 0) % 100 ? 2 : 0, maximumFractionDigits: 2 });
const rupees = (p) => (Number(p || 0) / 100).toFixed(2).replace(/\.00$/, '');
const nowTime = () => new Date(Date.now() + 330 * 60000).toISOString().slice(11, 16);
const dmy = (s) => (s ? s.split('-').reverse().join('-') : '');
const monthLabel = (c) => new Date(c + '-01T00:00:00Z').toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const GROUPS = [['All subjects', null], ['Science group', ['Mathematics', 'Science', 'Physical Science', 'Life Science', 'Physics', 'Chemistry', 'Biology', 'Computer Science']],
  ['Arts group', ['English', 'Bengali', 'Hindi', 'History', 'Geography', 'Civics', 'Sanskrit', 'Social Science']], ['Commerce group', ['Accountancy', 'Commerce', 'Economics', 'Mathematics', 'English']]];
const subjectsOf = (r) => (Array.isArray(r?.subjects) && r.subjects.length ? r.subjects : String(r?.subject || '').split(',').map((x) => x.trim()).filter(Boolean));
const plural = (n, one, many = one + 's') => n + ' ' + (Number(n) === 1 ? one : many);
const subjectSummary = (r) => { const l = subjectsOf(r); return l.length > 4 ? l.length + ' subjects' : l.join(', '); };
const STATUS_LABEL = { paid: 'Paid', unpaid: 'Unpaid', overdue: 'Overdue' };
const statusText = (x) => (x.status !== 'paid' && x.paidPaise > 0 ? 'Partial' + (x.status === 'overdue' ? ' · Overdue' : '') : STATUS_LABEL[x.status]);
// Payment methods (Batch P1). Icons are small inline drawings so nothing extra is downloaded.
const svg = (p) => '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
const PAY_METHODS_UI = [['cash', 'Cash', svg('<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v5M18 9.5v5"/>')],
  ['upi', 'UPI', svg('<path d="M8 3l-4 9h5l-2 9 9-12h-5l3-6z"/>')], ['bank', 'Bank transfer', svg('<path d="M3 9l9-5 9 5M5 10v7M9.5 10v7M14.5 10v7M19 10v7M3 20h18"/>')],
  ['cheque', 'Cheque', svg('<rect x="2.5" y="6" width="19" height="12" rx="1.5"/><path d="M6 14.5c1.5-2 2.5-2 3.5 0s2 2 3.5 0M15 14h4M6 9.5h7"/>')],
  ['debit_card', 'Debit card', svg('<rect x="2.5" y="5.5" width="19" height="13" rx="2"/><path d="M2.5 10h19M6 15h4"/>')], ['credit_card', 'Credit card', svg('<rect x="2.5" y="5.5" width="19" height="13" rx="2"/><path d="M2.5 10h19M6 15h2M10 15h2"/><circle cx="17" cy="15" r="1.2"/>')],
  ['other', 'Other', svg('<circle cx="6" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18" cy="12" r="1.4"/>')]];
const METHOD_NAME = Object.fromEntries(PAY_METHODS_UI.map(([v, l]) => [v, l])); METHOD_NAME.advance = 'Advance credit';
const methodText = (p) => p.methodLine || METHOD_NAME[p.method] || String(p.method || '').toUpperCase();
const CHQ_TEXT = { received: 'Cheque · pending deposit', deposited: 'Cheque · pending clearance' };
const payStatusText = (p) => (p.status === 'posted' ? 'Confirmed' : p.status === 'pending' ? (p.method === 'cheque' ? CHQ_TEXT[(p.details || {}).chequeStatus] || 'Pending clearance' : 'Pending verification') : p.status.charAt(0).toUpperCase() + p.status.slice(1));
const payPill = (p) => (p.status === 'posted' ? 'active' : p.status === 'pending' ? 'unpaid' : ['bounced', 'failed'].includes(p.status) ? 'overdue' : 'archived');
function payCss() {
  if (document.getElementById('pm-css')) return;
  const g = 'var(--ob-gold, var(--gold, #d4af37))'; const line = 'var(--ob-line, var(--line, #333))';
  document.head.append(Object.assign(document.createElement('style'), { id: 'pm-css', textContent:
    '.pm-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:.55rem;margin:.3rem 0 1rem}' +
    '.pm-tiles button{display:flex;flex-direction:column;align-items:center;gap:.35rem;padding:.8rem .4rem;border:1px solid ' + line + ';border-radius:12px;background:transparent;color:inherit;font-weight:600;cursor:pointer;min-height:76px}' +
    '.pm-tiles button:hover{border-color:' + g + '}.pm-tiles button[aria-checked=true]{border-color:' + g + ';box-shadow:0 0 0 2px ' + g + ' inset;color:' + g + '}' +
    '.pm-ico{display:flex}.pm-student{display:flex;flex-wrap:wrap;justify-content:space-between;gap:.8rem;padding:.8rem 1rem;border:1px solid ' + line + ';border-radius:12px;margin-bottom:.6rem}' +
    '.pm-student small{display:block;opacity:.75;margin-top:.2rem}.pm-student dl,.pm-summary dl{display:grid;grid-template-columns:auto auto;gap:.15rem 1rem;margin:0}.pm-student dd,.pm-summary dd{margin:0;text-align:right;font-variant-numeric:tabular-nums}' +
    '.pm-summary,.pm-review:not(:empty){border:1px dashed ' + line + ';border-radius:12px;padding:.7rem 1rem;margin:.8rem 0}.pm-summary h3,.pm-review h3{margin:0 0 .4rem;font-size:.95rem}' +
    '.pm-review:not(:empty){border-style:solid;border-color:' + g + '}.pm-seg{display:flex;flex-wrap:wrap;gap:1rem;margin:.2rem 0}.pm-seg label{display:flex!important;flex-direction:row!important;align-items:center;gap:.45rem;font-weight:500;width:auto!important;margin:0}.pm-seg input{width:auto!important;min-width:0;height:auto;margin:0;padding:0;accent-color:' + g + '}.pm-details{margin-top:1.1rem}' +
    '.pm-warn{color:var(--ob-warn, var(--gold2, #e3b66b))}.pm-pend{color:var(--ob-warn, var(--gold2, #e3b66b))}' }));
}

export function mountTuition(args) {
  const { section, inst, call, h, body, go } = args;
  const tenantId = inst.tenantId;
  // Open the calendar or clock when the date, time or month box is clicked anywhere, not only on its small icon.
  body.addEventListener('click', (e) => { const t = e.target; if (t && t.matches && t.matches('input[type=date],input[type=time],input[type=month]')) { try { t.showPicker(); } catch { /* the browser opens it itself */ } } });
  const api = (name, data) => call(name, { tenantId, ...(data || {}) });
  const profile = inst.profile || {};
  const isTeacher = inst.role === 'teacher'; const isCoaching = inst.type === 'coaching'; const obsUI = !isCoaching && !isTeacher;
  const say = (el, text, ok) => { el.textContent = text; el.style.color = ok ? '#8fe0a5' : ''; };
  const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and try again.');
  const fieldErrors = (e) => (e && e.details && e.details.errors) || {};
  const loading = () => h('p', { class: 'empty ob-loading', role: 'status' }, 'Loading.');
  const field = (label, input, key) => h('label', { 'data-field': key }, label, input, h('span', { class: 'ferr', 'data-err': key }));
  const inp = (name, type = 'text', value = '', extra = {}) => h('input', { name, type, value: value ?? '', ...extra });
  const sel = (name, options, value = '', blank = '') => h('select', { name }, blank ? h('option', { value: '' }, blank) : null, options.map((o) => (typeof o === 'string' ? h('option', { value: o, selected: o === value ? true : undefined }, o) : h('option', { value: o.value, selected: o.value === value ? true : undefined }, o.label))));
  const showErrors = (form, errs) => { form.querySelectorAll('[data-err]').forEach((n) => { n.textContent = errs[n.dataset.err] || ''; }); };
  // An unlabeled last column holds row buttons, so it is headed 'Actions'. Money columns get class 'num' so amounts line up on the right.
  const MONEYCOL = /^(Amount|Paid|Balance|Fee \/ month|Monthly fee|Due after this|Earlier due|Total to collect|Cash|UPI|Bank transfer)$/;
  const table = (head, rows, empty) => {
    if (!rows.length) return h('p', { class: 'empty' }, empty);
    const nums = !obsUI ? [] : head.map((x, i) => (MONEYCOL.test(x) ? i : -1)).filter((i) => i >= 0);
    for (const r of rows) for (const i of nums) { const c = r && r.children && r.children[i]; if (c && c.classList) c.classList.add('num'); }
    return h('div', { class: 'tbl' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((x, i) => h('th', { class: (x === '' ? 'th-act' : '') + (nums.includes(i) ? ' num' : '') || undefined }, x === '' && obsUI ? 'Actions' : x)))), h('tbody', {}, rows)));
  };
  const confirmBox = (message, onYes) => { if (window.confirm(message)) onYes(); };

  // ---------- Receipt ----------
  // ---------- Receipt (Royal Executive, receipt.mjs) ----------
  // Viewing, downloading or printing a receipt again never makes a new receipt or number, and the customer copy carries no duplicate label.
  const showReceipt = (receiptNo, copy = 'duplicate') => openReceipt({ h, api }, { receiptNo, copy });
  // A pending payment gets an acknowledgement, not a receipt: the money is not yet confirmed and the dues are unchanged.
  const showAck = (ackNo) => openReceipt({ h, api }, { ackNo, copy: 'original' });

  // ---------- Dashboard ----------
  async function dashboard() {
    const box = h('div', {}, loading()); body.append(box);
    try {
      const d = await api('tuitionDashboard');
      if (!isCoaching && !isTeacher) { obsidianDashboard(box, d); return; }
      box.replaceChildren(h('p', { style: 'color:var(--mut)' }, monthLabel(d.cycle)),
        h('div', { class: 'grid' },
          card('Active students', d.activeStudents + ' / ' + (d.limits.activeStudents ?? 0)), card('Batches', d.batches + ' / ' + (d.limits.batches ?? 0)), d.maxTeachers ? card('Teachers', (d.teachers ?? 0) + ' / ' + d.maxTeachers) : null,
          card('Expected this month', money(d.expectedPaise)), card('Collected this month', money(d.collectedPaise)), card('Total pending', money(d.pendingPaise)), card('Overdue charges', String(d.overdueCount))),
        h('h2', {}, 'Quick actions'), h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'button', onclick: () => go('Students', 'add') }, 'Add student'),
          h('button', { type: 'button', onclick: () => go('Fees') }, 'Record payment'), h('button', { type: 'button', onclick: () => go('Attendance') }, 'Mark attendance')));
      if (d.batchOverview) box.append(h('h2', {}, 'Batches at a glance' + (d.teachers !== undefined ? ' · ' + d.teachers + ' teacher' + (d.teachers === 1 ? '' : 's') : '')), table(['Batch', 'Class', 'Students', 'Teachers'], d.batchOverview.map((b) => h('tr', {}, h('td', {}, b.name), h('td', {}, b.className), h('td', {}, String(b.students)), h('td', {}, String(b.teachers)))), 'No batches yet.'));
      if (!d.activeStudents) box.append(h('h2', {}, 'Get started'), h('ol', { class: 'todo' }, h('li', {}, 'Create a batch'), h('li', {}, 'Add your first student'), h('li', {}, 'Record the first fee payment')));
    } catch (e) { box.replaceChildren(h('p', { class: 'err' }, failText(e))); }
  }
  // Obsidian Signature Edition (tuition only): the same six numbers and three quick actions, laid out as a 3 x 2 grid.
  // Every value comes from tuitionDashboard exactly as before; the bars under students and batches are drawn from the same counts and limits.
  function obsidianDashboard(box, d) {
    const head = body.querySelector('.ob-pagehead');
    const month = h('div', { class: 'ob-month' }, icon('calendar', 16), h('span', {}, monthLabel(d.cycle)));
    if (head) { head.classList.add('dash'); head.append(month); } else box.append(month);
    const mon = monthLabel(d.cycle);
    const metric = (label, ico, value, opts = {}) => {
      const c = h('div', { class: 'ob-metric' + (opts.tone ? ' ' + opts.tone : '') }, h('div', { class: 'ob-mhead' }, icon(ico, 16), h('small', {}, label)));
      if (opts.limit !== undefined) {
        const used = Number(value) || 0; const lim = Number(opts.limit) || 0; const pct = lim > 0 ? Math.min(100, Math.round((used / lim) * 100)) : 0;
        c.append(h('b', { class: 'ob-val' }, String(used), h('span', { class: 'ob-of' }, ' / ' + lim)),
          h('div', { class: 'ob-cap' + (pct >= 90 ? ' full' : ''), role: 'progressbar', 'aria-label': label + ' used', 'aria-valuemin': '0', 'aria-valuemax': String(lim), 'aria-valuenow': String(used) }, h('i', { style: 'width:' + pct + '%' })),
          h('em', {}, lim > 0 ? (lim - used > 0 ? (lim - used) + ' more allowed on the Free plan' : 'Free plan limit reached') : ''));
      } else c.append(h('b', { class: 'ob-val' }, value), h('em', {}, opts.note || ''));
      return c;
    };
    box.replaceChildren(
      h('div', { class: 'ob-metrics' },
        metric('Active students', 'users', d.activeStudents, { limit: d.limits.activeStudents ?? 0 }),
        metric('Batches', 'layers', d.batches, { limit: d.limits.batches ?? 0 }),
        metric('Expected this month', 'receipt', money(d.expectedPaise), { note: 'Fees due for ' + mon }),
        metric('Collected this month', 'trendUp', money(d.collectedPaise), { tone: d.collectedPaise > 0 ? 'good' : '', note: d.collectedPaise > 0 ? 'Received in ' + mon : 'Nothing received yet this month' }),
        metric('Total pending', 'hourglass', money(d.pendingPaise), { tone: d.pendingPaise > 0 ? 'warn' : '', note: d.pendingPaise > 0 ? 'Still to collect' : 'Nothing pending' }),
        metric('Overdue charges', 'alert', String(d.overdueCount), { tone: d.overdueCount > 0 ? 'bad' : '', note: d.overdueCount > 0 ? 'Past their due date' : 'No overdue charges' })),
      h('section', { class: 'ob-quick', 'aria-labelledby': 'ob-qa' }, h('div', {}, h('h2', { id: 'ob-qa' }, 'Quick actions'), h('p', {}, 'Common tasks, one click away')), h('div', { class: 'actions' },
        h('button', { class: 'gold', type: 'button', onclick: () => go('Students', 'add') }, icon('userPlus', 16), h('span', {}, 'Add student')),
        h('button', { type: 'button', onclick: () => go('Fees') }, icon('wallet', 16), h('span', {}, 'Record payment')),
        h('button', { type: 'button', onclick: () => go('Attendance') }, icon('calendarCheck', 16), h('span', {}, 'Mark attendance')))));
    if (d.batchOverview) box.append(h('h2', {}, 'Batches at a glance'), table(['Batch', 'Class', 'Students', 'Teachers'], d.batchOverview.map((x) => h('tr', {}, h('td', {}, x.name), h('td', {}, x.className), h('td', {}, String(x.students)), h('td', {}, String(x.teachers)))), 'No batches yet.'));
    if (!d.activeStudents) box.append(h('section', { class: 'ob-start' }, h('h2', {}, 'Get started'), h('ol', { class: 'todo' }, h('li', {}, 'Create a batch'), h('li', {}, 'Add your first student'), h('li', {}, 'Record the first fee payment'))));
    // Tuition setup checklist (tuition owners only): each step opens the existing Settings page or the admission form.
    if (inst.type === 'tuition') mountSetupChecklist({ h, api, box, open: (step) => { if (step === 'student' || !SETUP_TARGETS[step]) { go('Students', 'add'); return; } requestSettingsView(SETUP_TARGETS[step]); go('Settings'); } });
  }
  const nextMonth = () => { const d = new Date(Date.now() + 330 * 60000); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 7); };
  const upcomingFee = (s) => { const f = (s.feePlan || []).filter((x) => x.from > today().slice(0, 7)); return f.length ? ' Scheduled: ' + money(f[f.length - 1].monthlyFeePaise) + ' from ' + monthLabel(f[f.length - 1].from) + '.' : ''; };
  const card = (label, value) => h('div', { class: 'card' }, h('small', {}, label), h('b', {}, value));

  // ---------- Batches ----------
  let batchCache = null;
  async function loadBatches(force) { if (force || !batchCache) batchCache = (await api('tuitionBatchList')).items; return batchCache; }
  async function batches() {
    const box = h('div', {}, loading()); body.append(box);
    const draw = async () => {
      let items; try { items = (await loadBatches(true)).filter((b) => b.status === 'active'); } catch (e) { box.replaceChildren(h('p', { class: 'err' }, failText(e))); return; }
      const showFee = isCoaching && !isTeacher;
      box.replaceChildren(isTeacher ? h('p', { class: 'hint' }, 'These are the batches your centre assigned to you.') : h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'button', onclick: () => form(null) }, 'Add batch')),
        table(['Batch', 'Class', 'Subject', 'Days', 'Time', 'Students', ...(showFee ? ['Monthly fee'] : []), ...(isTeacher ? [] : [''])], items.map((b) => h('tr', {}, h('td', {}, b.name), h('td', {}, b.className), h('td', {}, subjectSummary(b)), h('td', {}, b.days.join(', ')), h('td', {}, b.startTime + ' – ' + b.endTime), h('td', {}, String(b.students)), showFee ? h('td', {}, b.feePaise ? money(b.feePaise) : '-') : null,
          isTeacher ? null : h('td', { class: 'row-actions' }, h('button', { type: 'button', onclick: () => form(b) }, 'Edit'), h('button', { type: 'button', class: 'danger', onclick: () => confirmBox('Archive "' + b.name + '"? Students keep their records, but the batch closes.', async () => { try { await api('tuitionBatchArchive', { batchId: b.id }); draw(); } catch (e) { window.alert(failText(e)); } }) }, 'Archive')))),
          'No batches yet. Add your first batch.'));
    };
    const form = (b) => {
      const classSel = choiceSelect('className', 'classes', b?.className, 'Choose a class');
      const f = h('form', { class: 'formcard', novalidate: true, onsubmit: async (e) => {
        e.preventDefault(); const fd = new FormData(f); const msg = f.querySelector('.msg'); say(msg, 'Saving.');
        const values = withOther({ name: fd.get('name'), className: fd.get('className'), classNameOther: fd.get('classNameOther'), subjects: [...fd.getAll('subjects[]'), ...String(fd.get('subjectsOther') || '').split(',')].map((x) => x.trim()).filter(Boolean), days: fd.getAll('days'), startTime: fd.get('startTime'), endTime: fd.get('endTime'), fee: fd.get('fee'), capacity: fd.get('capacity') });
        try { await api('tuitionBatchSave', { batchId: b ? b.id : '', values }); batchCache = null; draw(); } catch (er) { showErrors(f, fieldErrors(er)); say(msg, failText(er)); } } },
        h('h2', {}, b ? 'Edit batch' : 'New batch'),
        field('Batch name', inp('name', 'text', b?.name, { maxlength: 60, placeholder: 'Class 10 Maths – Morning' }), 'name'),
        field('Class', classSel, 'className'), settingsHint('classes or subjects'),
        linkClass(classSel, subjectPicker(subjectsOf(b), true)),
        h('fieldset', {}, h('legend', {}, 'Days'), WEEKDAYS.map((d) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', name: 'days', value: d, checked: b?.days?.includes(d) ? true : undefined }), d)), h('span', { class: 'ferr', 'data-err': 'days' })),
        h('div', { class: 'two' }, field('Starts', inp('startTime', 'time', b?.startTime), 'startTime'), field('Ends', inp('endTime', 'time', b?.endTime), 'endTime')),
        isCoaching ? field('Monthly fee for this batch (₹, optional)', inp('fee', 'text', b?.feePaise ? rupees(b.feePaise) : '', { inputmode: 'decimal', placeholder: 'For example 1500' }), 'fee') : null,
        isCoaching ? field('Seats in the classroom (optional)', inp('capacity', 'text', b?.capacity ? String(b.capacity) : '', { inputmode: 'numeric', placeholder: 'For example 30' }), 'capacity') : null,
        isCoaching ? h('p', { class: 'hint' }, 'New students added to this batch get this fee unless you type a different one. Existing students are not changed.') : null,
        h('p', { class: 'msg err', role: 'alert' }), h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'submit' }, 'Save batch'), h('button', { type: 'button', onclick: draw }, 'Cancel')));
      box.replaceChildren(f);
    };
    draw();
  }
  const datalists = () => [];
  // The teacher's own classes and subjects (chosen in Settings) are the choices in the forms; a value already saved on a record is always kept in its list.
  const choiceSelect = (name, kind, current, blank) => {
    const all = kind === 'classes' ? ALL_CLASSES : ALL_SUBJECTS; const mine = [...new Set([...(profile[kind] || []), ...(current ? [current] : [])])];
    const more = [...(kind === 'subjects' ? ['All subjects'] : []), ...all].filter((x) => !mine.includes(x));
    const opt = (o) => h('option', { value: o, selected: o === current ? true : undefined }, o);
    const other = h('input', { type: 'text', name: name + 'Other', maxlength: 80, placeholder: 'Type it here', 'aria-label': 'Other ' + name, style: 'display:none' });
    const select = h('select', { name, onchange: () => { other.style.display = select.value === '__other' ? 'block' : 'none'; } }, h('option', { value: '' }, blank),
      mine.length ? h('optgroup', { label: 'Your ' + kind }, mine.map(opt)) : null, h('optgroup', { label: 'More ' + kind }, more.map(opt)), h('option', { value: '__other' }, 'Other (type your own)'));
    return h('span', {}, select, other);
  };
  // Many subjects: tick the boxes, or press a group button to tick a set at once (then change any box). Own subjects can be typed.
  const subjectPicker = (current, required) => {
    const mine = profile.subjects || []; const options = [...new Set([...mine, ...ALL_SUBJECTS, ...current])];
    const map = profile.classSubjects || {};
    const box = (o, on) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', name: 'subjects[]', value: o, checked: on ? true : undefined }), o);
    const main = h('div', { class: 'checks' }, options.map((o) => box(o, current.includes(o))));
    const restBox = h('div', { class: 'checks' }); const more = h('details', { style: 'display:none' }, h('summary', {}, 'More subjects'), restBox);
    const note = h('p', { class: 'hint' });
    const wrap = h('fieldset', { 'data-field': 'subjects' }, h('legend', {}, (required ? 'Subjects (tick one or more)' : 'Subjects (optional, tick any)')), note,
      h('div', { class: 'actions' }, GROUPS.map(([label, list]) => h('button', { type: 'button', onclick: () => wrap.querySelectorAll('input[type=checkbox]').forEach((c) => { c.checked = list === null ? (mine.length ? mine.includes(c.value) : true) : list.includes(c.value); }) }, label === 'All subjects' && mine.length ? 'All my subjects' : label)),
        h('button', { type: 'button', onclick: () => wrap.querySelectorAll('input[type=checkbox]').forEach((c) => { c.checked = false; }) }, 'Clear')),
      main, more, h('input', { type: 'text', name: 'subjectsOther', maxlength: 120, placeholder: 'Other subjects, separated by commas', 'aria-label': 'Other subjects' }), h('span', { class: 'ferr', 'data-err': 'subjects' }));
    // Choosing a class fills in the subjects saved for that class in Settings; the rest stay one tap away under "More subjects".
    wrap.useClass = (cls) => {
      const list = Object.prototype.hasOwnProperty.call(map, cls) ? map[cls] : null;
      if (!list || !list.length) { note.textContent = ''; return; }
      const rest = options.filter((o) => !list.includes(o));
      main.replaceChildren(...list.map((o) => box(o, true))); restBox.replaceChildren(...rest.map((o) => box(o, false))); more.style.display = rest.length ? '' : 'none';
      note.textContent = 'Subjects for ' + cls + ' filled in from Settings. Untick any this student does not take.';
    };
    return wrap;
  };
  // Links a class dropdown to a subject picker so a class change refreshes the subjects.
  const linkClass = (classSpan, picker) => { const s = classSpan.querySelector('select'); if (s) s.addEventListener('change', () => picker.useClass(s.value)); return picker; };
  const collectSubjects = (fd, values) => { values.subjects = [...fd.getAll('subjects[]'), ...String(fd.get('subjectsOther') || '').split(',')].map((x) => x.trim()).filter(Boolean); delete values['subjects[]']; delete values.subjectsOther; return values; };
  const withOther = (values) => { for (const k of ['className', 'subject']) { if (values[k] === '__other') values[k] = String(values[k + 'Other'] || '').trim(); delete values[k + 'Other']; } return values; };
  const settingsHint = (what) => h('span', { class: 'hint' }, 'Missing one? Add more ' + what + ' in ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); go('Settings'); } }, 'Settings'), '.');

  // ---------- Students ----------
  async function students(startAdd) {
    const box = h('div', {}, loading(), ...datalists()); body.append(box);
    const state = { q: '', status: 'active', className: '', batchId: '', page: 1 };
    let bl = []; try { bl = (await loadBatches(true)).filter((b) => b.status === 'active'); } catch { bl = []; }
    const draw = async () => {
      const list = h('div', {}, loading());
      const q = inp('q', 'search', state.q, { placeholder: 'Search name, guardian or mobile', 'aria-label': 'Search students' });
      q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { state.q = q.value; state.page = 1; draw(); } });
      const filt = (name, options, blank) => { const s = sel(name, options, state[name], blank); s.addEventListener('change', () => { state[name] = s.value; state.page = 1; draw(); }); return s; };
      const grp = (cls, ...kids) => (obsUI ? [h('div', { class: cls }, ...kids)] : kids);
      box.replaceChildren(h('div', { class: 'toolbar' + (obsUI ? ' ob-stoolbar' : '') }, ...grp('ob-search', q, h('button', { type: 'button', onclick: () => { state.q = q.value; state.page = 1; draw(); } }, 'Search')), ...grp('ob-filters',
        filt('status', [{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }, { value: 'archived', label: 'Archived' }, { value: 'all', label: 'All' }]),
        filt('className', profile.classes || [], 'All classes'), filt('batchId', bl.map((b) => ({ value: b.id, label: b.name })), 'All batches')),
        h('button', { class: 'gold' + (obsUI ? ' ob-primary' : ''), type: 'button', onclick: () => form(null) }, 'Add student')), list, ...datalists());
      try {
        const r = await api('tuitionStudentList', state); const bname = Object.fromEntries(bl.map((b) => [b.id, b.name]));
        list.replaceChildren(table(['Student', 'Class', 'Guardian', 'Batch', 'Fee / month', ...(isTeacher ? [] : ['Fees']), 'Status', ''], r.items.map((s) => h('tr', {}, h('td', {}, h('b', {}, s.name), h('br'), h('small', {}, subjectSummary(s))), h('td', {}, s.className), h('td', {}, s.guardianName, h('br'), h('small', {}, s.guardianMobile)),
          h('td', {}, bname[s.batchId] || '–'), h('td', {}, money(s.monthlyFeePaise)), isTeacher ? null : h('td', {}, feeTag(s.fee)), h('td', {}, h('span', { class: 'pill ' + s.status }, s.status)),
          // Batch 21c: the row keeps the everyday actions (Record payment, Student 360, Edit). Pause, Leave / schedule and Archive are inside Student 360.
          h('td', { class: 'row-actions' }, !isTeacher && s.status !== 'archived' ? h('button', { type: 'button', class: 'gold', onclick: () => { window.__azizPayFor = { tenantId, studentId: s.id }; go('Fees'); } }, 'Record payment') : null,
            h('button', { type: 'button', onclick: () => open360(s) }, 'Student 360'), s.status !== 'archived' ? h('button', { type: 'button', onclick: () => form(s) }, 'Edit') : null,
            !isTeacher ? h('button', { type: 'button', title: 'Open a receipt to download, print or share', 'aria-label': 'Receipts of ' + s.name, onclick: (e) => receiptsOf(s, e.currentTarget) }, '⬇ Receipt') : null,
            s.status !== 'active' ? h('button', { type: 'button', onclick: () => openLifecycle(s, s.status === 'archived' ? 'restore' : 'resume') }, s.status === 'archived' ? 'Restore' : 'Resume') : null))),
          'No students match. Try another search or add a student.'),
          r.pages > 1 ? h('div', { class: 'actions' }, h('button', { type: 'button', disabled: r.page <= 1, onclick: () => { state.page = r.page - 1; draw(); } }, 'Previous'), h('span', {}, 'Page ' + r.page + ' of ' + r.pages + ' · ' + plural(r.total, 'student')),
            h('button', { type: 'button', disabled: r.page >= r.pages, onclick: () => { state.page = r.page + 1; draw(); } }, 'Next')) : h('p', { class: 'ob-count', style: 'color:var(--mut)' }, plural(r.total, 'student')));
      } catch (e) { list.replaceChildren(h('p', { class: 'err' }, failText(e))); }
    };
    const openLifecycle = (s, preset) => import('./lifecycle-ui.mjs?v=lc-4').then((m) => m.openLifecycle({ student: s, api, reload: draw, preset })).catch((e) => window.alert(failText(e)));
    // Student 360 with the less frequent actions of this student (they used to sit on every row).
    const open360 = (s) => { body.replaceChildren(); import('./student360-ui.mjs?v=s3-5').then((m) => m.mountStudent360({ inst, call, body, studentId: s.id, back: () => { body.replaceChildren(); students(false); },
      actions: isTeacher ? null : () => [!isTeacher && s.status !== 'archived' ? ['Record payment', () => { window.__azizPayFor = { tenantId, studentId: s.id }; go('Fees'); }, 'gold'] : null,
        s.status === 'active' ? ['Pause', () => lc(s)] : null, s.status !== 'archived' ? ['Leave / schedule', () => lc(s)] : null,
        s.status !== 'active' ? [s.status === 'archived' ? 'Restore' : 'Resume', () => lc(s, s.status === 'archived' ? 'restore' : 'resume')] : null, s.status !== 'archived' ? ['Archive', () => lc(s, 'archive'), 'danger'] : null] }))
      .catch((e) => body.append(h('p', { class: 'empty' }, 'Student 360 could not open: ' + (e && e.message ? e.message : 'try again.')))); };
    // Batch 21d: ⬇ Receipt opens the receipt viewer (PDF, PNG, JPG, Print, WhatsApp, Email). With several receipts, pick one first; newest on top.
    // Batch 21f: the fee status on each row: Paid (green), Part paid with the amount due (amber), Unpaid with the amount due (red), and Overdue.
    const feeTag = (f) => { if (!f || f.state === 'none') return h('span', { style: 'color:var(--mut)' }, '—');
      const tag = (text, col) => h('span', { style: 'display:inline-block;white-space:nowrap;margin:0 .25rem .2rem 0;padding:.15rem .6rem;border-radius:99px;font-size:.82rem;font-weight:600;border:1px solid ' + col + ';color:' + col + ';background:' + col + '1f' }, text);
      return h('span', {}, f.state === 'paid' ? tag('✓ Paid', '#34D399') : f.state === 'partial' ? tag('Part paid · ' + money(f.dueP) + ' due', '#FBBF24') : tag('Unpaid · ' + money(f.dueP), '#F87171'), f.overdue ? tag('Overdue', '#F87171') : null); };
    const receiptsOf = async (s, btn) => {
      const old = btn.textContent; btn.disabled = true; btn.textContent = 'Opening…';
      try {
        const r = await api('tuitionPayments', { studentId: s.id }); const list = (r.items || []).filter((p) => p.receiptNo && p.status !== 'pending');
        if (!list.length) { window.alert('No receipt yet for ' + s.name + '. Record a payment first.'); return; }
        if (list.length === 1) { showReceipt(list[0].receiptNo); return; }
        const close = () => wrap.remove();
        const wrap = h('div', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Receipts of ' + s.name, style: 'position:fixed;inset:0;z-index:9999;background:rgba(3,6,14,.72);display:flex;align-items:center;justify-content:center;padding:16px', onclick: (e) => { if (e.target === wrap) close(); }, onkeydown: (e) => { if (e.key === 'Escape') close(); } },
          h('div', { style: 'width:min(560px,100%);max-height:80vh;overflow:auto;background:#0f1626;border:1px solid rgba(216,180,95,.45);border-radius:18px;padding:18px 20px;color:#F5F0E6' },
            h('h3', { style: 'margin:0 0 4px' }, 'Receipts of ' + s.name), h('p', { style: 'margin:0 0 12px;color:#94A3B8;font-size:.9rem' }, 'Choose a receipt. It opens with Download PDF, PNG or JPG, Print, WhatsApp and Email.'),
            ...list.map((p) => h('button', { type: 'button', style: 'display:flex;justify-content:space-between;gap:12px;width:100%;text-align:left;margin:0 0 8px;padding:10px 14px;border-radius:12px', onclick: () => { close(); showReceipt(p.receiptNo); } },
              h('span', {}, h('b', {}, p.receiptNo), ' · ' + String(p.paidOn || '').split('-').reverse().join('-') + (p.status === 'reversed' ? ' · reversed' : '')), h('b', {}, money(p.amountPaise)))),
            h('button', { type: 'button', style: 'margin-top:6px', onclick: close }, 'Close')));
        document.body.append(wrap); wrap.querySelector('button')?.focus();
      } catch (e) { window.alert(failText(e)); } finally { btn.disabled = false; btn.textContent = old; }
    };
    const lc = (s, preset) => import('./lifecycle-ui.mjs?v=lc-4').then((m) => m.openLifecycle({ student: s, api, reload: () => { body.replaceChildren(); students(false); }, preset })).catch((e) => window.alert(failText(e))); const change = (s, to) => {
      let reason = '';
      if (to === 'archived') { reason = window.prompt('Why are you archiving ' + s.name + '? (required)') || ''; if (reason.trim().length < 3) return; }
      else if (!window.confirm((to === 'active' ? 'Activate ' : 'Pause ') + s.name + '?')) return;
      api('tuitionStudentStatus', { studentId: s.id, status: to, reason }).then(draw).catch((e) => window.alert(failText(e)));
    };
    // One student's money history: every charge, every payment (with receipts), and what is still due.
    const ledger = async (s) => {
      const out = h('div', {}, loading()); box.replaceChildren(out);
      try {
        const [c, p] = await Promise.all([api('tuitionFees', { studentId: s.id }), api('tuitionPayments', { studentId: s.id })]);
        const charges = [...c.items].sort((a, b) => (a.dueDate < b.dueDate ? 1 : -1)); const due = charges.reduce((t, x) => t + x.balancePaise, 0); const paid = p.items.filter((x) => x.status === 'posted').reduce((t, x) => t + x.amountPaise, 0);
        out.replaceChildren(h('div', { class: 'actions' }, h('button', { type: 'button', onclick: draw }, '← Back to students')), h('h2', {}, s.name + ' · fee history'),
          h('div', { class: 'grid' }, card('Total paid', money(paid)), card('Still due', money(due))),
          h('h2', {}, 'Charges'), table(['For', 'Due date', 'Amount', 'Paid', 'Balance', 'Status'], charges.map((x) => h('tr', {}, h('td', {}, x.kind === 'monthly' ? monthLabel(x.cycle) : x.kind === 'admission' ? 'Admission fee' : 'Opening balance'), h('td', {}, dmy(x.dueDate)), h('td', {}, money(x.amountPaise)), h('td', {}, money(x.paidPaise)), h('td', {}, money(x.balancePaise)), h('td', {}, h('span', { class: 'pill ' + x.status }, statusText(x))))), 'No charges yet.'),
          h('h2', {}, 'Payments'), table(['Date', 'Receipt', 'Amount', 'Method', 'Status', ''], p.items.map((x) => h('tr', {}, h('td', {}, dmy(x.paidOn)), h('td', {}, x.receiptNo || x.ackNo || '—'), h('td', {}, money(x.amountPaise)), h('td', {}, methodText(x)), h('td', {}, h('span', { class: 'pill ' + payPill(x) }, payStatusText(x))),
            h('td', {}, x.receiptNo ? h('button', { type: 'button', onclick: () => showReceipt(x.receiptNo).catch((e) => window.alert(failText(e))) }, 'Receipt') : null))), 'No payments yet.'));
      } catch (e) { out.replaceChildren(h('div', { class: 'actions' }, h('button', { type: 'button', onclick: draw }, '← Back')), h('p', { class: 'err' }, failText(e))); }
    };
    const form = (s) => {
      const classSel = choiceSelect('className', 'classes', s?.className, 'Choose a class');
      const prefs = prefsOf(profile);
      // New students: the month the monthly fee starts from (default: the joining month). Joined late in the month? Start next month.
      const joinBox = inp('joiningDate', 'date', s?.joiningDate || (prefs.autoDate ? today() : ''), { max: '9999-12-31' });
      const addMonth = (ym) => { const [y, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(y, m, 1)); return d.toISOString().slice(0, 7); };
      const joinMonth = () => (joinBox.value || today()).slice(0, 7);
      const startBox = inp('feeStartMonth', 'month', joinMonth()); let touched = false; const startHint = h('p', { class: 'hint ok' });
      const showStart = () => { const m = startBox.value || joinMonth(); startHint.textContent = 'The monthly fee starts from ' + monthLabel(m) + '. Nothing is charged for the days before it.'; };
      joinBox.addEventListener('change', () => { if (!touched) { startBox.value = joinMonth(); } showStart(); });
      startBox.addEventListener('change', () => { touched = true; showStart(); }); showStart();
 const card = subjectsCard({ h, profile, current: subjectsOf(s), editing: !!s, go });
      classSel.querySelector('select').addEventListener('change', (ev) => { card.useClass(ev.target.value); autoFee(); });
      // A new student's monthly fee starts from the batch fee, else the class fee (Settings → Fee Settings). Anything the owner types is never overwritten.
      let lastAuto = ''; const feeBox = inp('monthlyFee', 'text', s ? rupees(s.monthlyFeePaise) : '', { inputmode: 'decimal', placeholder: '500' });
      const batchSel = sel('batchId', bl.map((b) => ({ value: b.id, label: b.name })), s?.batchId || '', 'No batch yet');
      function autoFee() { if (s) return; const cls = classSel.querySelector('select').value; const b = bl.find((x) => x.id === batchSel.value); const p = (b && b.feePaise > 0) ? b.feePaise : ((profile.classFees || {})[cls] || 0);
        if (feeBox.value === '' || feeBox.value === lastAuto) { lastAuto = p ? rupees(p) : ''; feeBox.value = lastAuto; } }
      batchSel.addEventListener('change', autoFee);
      const f = h('form', { class: 'formcard', novalidate: true, onsubmit: async (e) => {
        e.preventDefault(); const fd = new FormData(f); const msg = f.querySelector('.msg'); say(msg, 'Saving.'); const values = collectSubjects(fd, withOther(Object.fromEntries(fd.entries())));
        try { await api('tuitionStudentSave', { studentId: s ? s.id : '', values, feeEffectiveFrom: values.feeEffectiveFrom || '' }); batchCache = null; draw(); } catch (er) { showErrors(f, fieldErrors(er)); say(msg, failText(er)); } } },
        h('h2', {}, s ? 'Edit student' : 'New student'),
        h('h3', { class: 'fsec' }, 'Student information'),
        h('div', { class: 'two' }, field('Student name', inp('name', 'text', s?.name, { maxlength: 80 }), 'name'), field('Class', classSel, 'className')),
        h('div', { class: 'two' }, field('School name (optional)', inp('schoolName', 'text', s?.schoolName, { maxlength: 100 }), 'schoolName'), field('Batch', batchSel, 'batchId')),
        h('h3', { class: 'fsec' }, 'Academic information'), card,
        h('h3', { class: 'fsec' }, 'Guardian information'),
        h('div', { class: 'two' }, field('Guardian name', inp('guardianName', 'text', s?.guardianName, { maxlength: 80 }), 'guardianName'), field('Guardian mobile', inp('guardianMobile', 'tel', s?.guardianMobile, { placeholder: '+91 98300 12345' }), 'guardianMobile')),
        isCoaching ? field('Gender (optional)', sel('gender', [{ value: '', label: 'Not recorded' }, { value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }, { value: 'other', label: 'Other' }], s?.gender || ''), 'gender') : null,
        h('div', { class: 'two' }, field('Student mobile (optional)', inp('studentMobile', 'tel', s?.studentMobile), 'studentMobile'), field('Address (optional)', inp('address', 'text', s?.address, { maxlength: 200 }), 'address')),
        h('h3', { class: 'fsec' }, 'Admission information'),
        h('div', { class: 'two' }, field('Joining date', joinBox, 'joiningDate'), field('Joining time (optional)', inp('joiningTime', 'time', s?.joiningTime || (!s && prefs.autoTime ? nowTime() : '')), 'joiningTime')),
        h('h3', { class: 'fsec' }, 'Fee information'),
        h('div', { class: 'two' }, field('Monthly fee (₹)', feeBox, 'monthlyFee'), field('Fee due day of month (1–31)', inp('dueDay', 'number', s?.dueDay ?? (isCoaching && profile.defaultDueDay ? profile.defaultDueDay : 5), { min: 1, max: 31 }), 'dueDay')),
        isCoaching ? h('div', {}, field('Monthly discount (₹, optional)', inp('monthlyDiscount', 'text', s?.monthlyDiscountPaise ? rupees(s.monthlyDiscountPaise) : '', { inputmode: 'decimal', placeholder: 'For example 100' }), 'monthlyDiscount'), h('p', { class: 'hint' }, 'Taken off every new monthly charge. Charges already made do not change; use Fees & Finance → Discount for those.')) : null,
        !s ? h('div', {}, field('Charge the monthly fee from', startBox, 'feeStartMonth'), h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => { startBox.value = joinMonth(); touched = true; showStart(); } }, 'This month'),
          h('button', { type: 'button', onclick: () => { startBox.value = addMonth(joinMonth()); touched = true; showStart(); } }, 'Next month')), startHint) : null,
        s ? h('div', {}, field('If you change the fee or due day, it starts from (month)', inp('feeEffectiveFrom', 'month', nextMonth(), { min: today().slice(0, 7) }), 'feeEffectiveFrom'), h('p', { class: 'hint' }, 'Months before this keep their old fee. To fix a charge already created, use Fees → Adjust.' + upcomingFee(s))) : h('div', { class: 'two' },
          field('Admission fee (₹, optional)', inp('admissionFee', 'text', '', { inputmode: 'decimal' }), 'admissionFee'), field('Opening balance (₹, optional)', inp('openingBalance', 'text', '', { inputmode: 'decimal' }), 'openingBalance')),
        field('Notes (optional)', inp('notes', 'text', s?.notes, { maxlength: 300 }), 'notes'),
        settingsHint('classes or subjects'), h('p', { class: 'hint' }, 'The first month is charged in full. If you want a different amount, record it later from Fees → Adjust with a reason, or start the fee from next month above.'),
        h('p', { class: 'msg err', role: 'alert' }), h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'submit' }, 'Save student'), h('button', { type: 'button', onclick: draw }, 'Cancel')));
      box.replaceChildren(f, ...datalists());
    };
    startAdd ? form(null) : draw();
  }

  // ---------- Fees and payments ----------
  async function fees() {
    const box = h('div', {}, loading()); body.append(box);
    const state = { tab: 'dues', scope: 'month', cycle: today().slice(0, 7), from: today().slice(0, 8) + '01', to: today() };
    const tabs = () => h('div', { class: 'tabs' }, [['dues', 'Fee dues'], ['payments', 'Payments']].map(([k, l]) => h('button', { type: 'button', ...(state.tab === k ? { 'aria-current': 'true' } : {}), onclick: () => { state.tab = k; draw(); } }, l)));
    const draw = async () => {
      const out = h('div', {}, loading()); box.replaceChildren(tabs(), out);
      try { state.tab === 'dues' ? await dues(out) : await payments(out); } catch (e) { out.replaceChildren(h('p', { class: 'err' }, failText(e))); }
    };
    const dues = async (out) => {
      const r = await api('tuitionFees', { cycle: state.cycle, scope: state.scope });
      const month = inp('cycle', 'month', state.cycle); month.addEventListener('change', () => { if (month.value) { state.cycle = month.value; state.scope = 'month'; draw(); } });
      const scope = sel('scope', [{ value: 'month', label: 'One month' }, { value: 'due', label: 'All unpaid dues' }], state.scope); scope.addEventListener('change', () => { state.scope = scope.value; draw(); });
      const owed = r.items.reduce((t, x) => t + x.balancePaise, 0);
      out.replaceChildren(h('div', { class: 'toolbar' }, scope, state.scope === 'month' ? month : null, h('b', {}, 'Due in view: ' + money(owed))),
        table(['Student', 'For', 'Due date', 'Amount', 'Paid', 'Balance', ...(state.scope === 'month' ? ['Earlier due', 'Total to collect'] : []), 'Status', ''], r.items.map((x) => h('tr', {}, h('td', {}, h('b', {}, x.studentName), h('br'), h('small', {}, x.className + (x.guardianMobile ? ' · ' + x.guardianMobile : ''))),
          h('td', {}, x.kind === 'monthly' ? monthLabel(x.cycle) : x.kind === 'admission' ? 'Admission fee' : 'Opening balance'), h('td', {}, dmy(x.dueDate)), h('td', {}, money(x.amountPaise)), h('td', {}, money(x.paidPaise)), h('td', {}, money(x.balancePaise)),
          ...(state.scope === 'month' ? [h('td', {}, x.prevDuePaise ? money(x.prevDuePaise) : '—'), h('td', {}, h('b', {}, money(x.balancePaise + x.prevDuePaise)))] : []),
          h('td', {}, h('span', { class: 'pill ' + x.status }, statusText(x)), x.pendingPaise ? h('small', { class: 'pm-pend', style: 'display:block;margin-top:.2rem' }, money(x.pendingPaise) + ' pending') : null),
          h('td', { class: 'row-actions' }, x.balancePaise > 0 || x.prevDuePaise > 0 ? h('button', { class: 'gold', type: 'button', onclick: () => payForm(out, x) }, 'Record payment') : null, h('button', { type: 'button', onclick: () => historyView(out, x) }, 'History'), h('button', { type: 'button', onclick: () => adjustForm(out, x) }, 'Adjust')))),
          'Nothing to show. Add students with a monthly fee and their charges appear here.'));
    };
    // Record payment (Batch P1): seven methods, each asking only what that method needs. Cash and a confirmed UPI, bank or card payment
    // reduce the dues and print a receipt. A UPI or bank payment without its UTR, and every cheque, stays pending (acknowledgement only).
    const payForm = (out, x) => {
      payCss(); let key = newKey(); let busy = false; let method = 'cash'; let reviewing = false;
      const carry = (x.prevDuePaise || 0) > 0; const totalDue = x.balancePaise + (x.prevDuePaise || 0);
      const amount = inp('amount', 'text', rupees(carry ? totalDue : x.balancePaise), { inputmode: 'decimal' });
      const applySel = sel('apply', [{ value: 'this', label: 'This item only' }, { value: 'oldest', label: 'Oldest dues first (all items of this student)' }], carry ? 'oldest' : 'this');
      const details = h('div', { class: 'pm-details' }); const summary = h('div', { class: 'pm-summary', 'aria-live': 'polite' }); const review = h('div', { class: 'pm-review' });
      const tiles = h('div', { class: 'pm-tiles', role: 'radiogroup', 'aria-label': 'Payment method' }, PAY_METHODS_UI.map(([v, l, g]) => { const b = h('button', { type: 'button', role: 'radio', 'data-m': v, 'aria-checked': v === method ? 'true' : 'false', onclick: () => pick(v) }, h('span', { class: 'pm-ico' }), h('span', {}, l)); b.firstChild.append(new DOMParser().parseFromString(g.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '), 'image/svg+xml').documentElement); return b; }));
      const d = (k) => (f.querySelector('[name=d_' + k + ']') || {}).value || '';
      const statusSeg = (help) => h('div', {}, h('div', { class: 'pm-seg', role: 'radiogroup' }, [['confirmed', 'Confirmed (money received)'], ['pending', 'Pending verification']].map(([v, l], i) => h('label', {}, h('input', { type: 'radio', name: 'd_status', value: v, ...(i === 0 ? { checked: true } : {}) }), ' ' + l))), help ? h('p', { class: 'hint' }, help) : null);
      const proof = () => field('Screenshot / proof reference (optional)', inp('d_proofNote', 'text', '', { maxlength: 100, placeholder: 'For example: screenshot saved in the office phone' }), 'proofNote');
      const FORMS = {
        cash: () => [field('Received by (optional)', inp('d_receivedBy', 'text', '', { maxlength: 60, placeholder: 'Who took the cash' }), 'receivedBy')],
        upi: () => [h('div', { class: 'two' }, field('UPI app', sel('d_app', [['gpay', 'Google Pay'], ['phonepe', 'PhonePe'], ['paytm', 'Paytm'], ['bhim', 'BHIM'], ['amazonpay', 'Amazon Pay'], ['bank_app', 'Bank app'], ['other', 'Other']].map(([value, label]) => ({ value, label })), 'gpay'), 'app'),
            field('UTR / RRN (12 digits)', inp('d_utr', 'text', '', { maxlength: 30, inputmode: 'numeric', placeholder: '412345678901', autocomplete: 'off' }), 'utr')),
          h('div', { class: 'two' }, field('Payer name (optional)', inp('d_payerName', 'text', '', { maxlength: 60 }), 'payerName'), field('Payer UPI ID (optional)', inp('d_payerUpi', 'text', '', { maxlength: 60, placeholder: 'name@okbank', autocomplete: 'off' }), 'payerUpi')),
          h('div', { class: 'two' }, field('Received in (optional)', inp('d_account', 'text', '', { maxlength: 60, placeholder: 'For example: Centre UPI · SBI' }), 'account'), proof()),
          statusSeg('Confirmed needs the UTR / RRN from the payment screen. Without it, save as Pending verification: the dues do not change until you verify it in Payments.')],
        bank: () => [h('div', { class: 'two' }, field('Transfer type', sel('d_mode', [['neft', 'NEFT'], ['imps', 'IMPS'], ['rtgs', 'RTGS'], ['other', 'Other']].map(([value, label]) => ({ value, label })), 'imps'), 'mode'),
            field('UTR / transaction reference', inp('d_utr', 'text', '', { maxlength: 30, autocomplete: 'off' }), 'utr')),
          h('div', { class: 'two' }, field('Sender name (optional)', inp('d_senderName', 'text', '', { maxlength: 60 }), 'senderName'), field('Sender bank (optional)', inp('d_senderBank', 'text', '', { maxlength: 60 }), 'senderBank')),
          h('div', { class: 'two' }, field('Received in account (optional)', inp('d_account', 'text', '', { maxlength: 60, placeholder: 'For example: HDFC current a/c' }), 'account'), proof()),
          statusSeg('Confirmed needs the UTR. If you have not checked the bank statement yet, save as Pending verification.')],
        cheque: () => [h('div', { class: 'two' }, field('Cheque number (6 digits)', inp('d_chequeNo', 'text', '', { maxlength: 6, inputmode: 'numeric', autocomplete: 'off' }), 'chequeNo'), field('Date on the cheque', inp('d_chequeDate', 'date', today()), 'chequeDate')),
          h('div', { class: 'two' }, field('Bank name', inp('d_bankName', 'text', '', { maxlength: 60, placeholder: 'For example: State Bank of India' }), 'bankName'), field('Account holder (optional)', inp('d_holder', 'text', '', { maxlength: 60 }), 'holder')),
          h('div', { class: 'two' }, field('Branch (optional)', inp('d_branch', 'text', '', { maxlength: 60 }), 'branch'), field('Deposit into account (optional)', inp('d_account', 'text', '', { maxlength: 60 }), 'account')),
          h('div', { class: 'two' }, field('Cheque status now', sel('d_chequeStatus', [{ value: 'received', label: 'Received (not yet deposited)' }, { value: 'deposited', label: 'Deposited in bank' }], 'received'), 'chequeStatus'), proof()),
          h('p', { class: 'hint pm-warn' }, 'A cheque does not reduce the dues until you mark it Cleared in Payments. If it bounces, mark it Bounced with the reason.')],
        debit_card: () => cardForm(), credit_card: () => cardForm(),
        other: () => [h('div', { class: 'two' }, field('How was it paid?', inp('d_description', 'text', '', { maxlength: 60, placeholder: 'For example: Demand draft' }), 'description'), field('Reference (optional)', inp('d_reference', 'text', '', { maxlength: 40 }), 'reference')), proof(), statusSeg('')],
      };
      function cardForm() {
        return [h('p', { class: 'hint pm-warn' }, 'Never write the full card number, CVV, PIN or OTP. Only the last 4 digits and the slip reference are kept.'),
          h('div', { class: 'two' }, field('Card network', sel('d_network', [['visa', 'Visa'], ['mastercard', 'Mastercard'], ['rupay', 'RuPay'], ['amex', 'Amex'], ['other', 'Other']].map(([value, label]) => ({ value, label })), 'rupay'), 'network'),
            field('Last 4 digits (optional)', inp('d_last4', 'text', '', { maxlength: 4, inputmode: 'numeric', pattern: '[0-9]{4}', autocomplete: 'off' }), 'cardLast4')),
          h('div', { class: 'two' }, field('Approval code / POS reference', inp('d_posRef', 'text', '', { maxlength: 30, autocomplete: 'off' }), 'posRef'), field('Card machine (optional)', inp('d_terminal', 'text', '', { maxlength: 40, placeholder: 'For example: Pine Labs counter 1' }), 'terminal')),
          field('Settles into account (optional)', inp('d_account', 'text', '', { maxlength: 60 }), 'account'), statusSeg('')];
      }
      const pendingNow = () => method === 'cheque' || ((method === 'upi' || method === 'bank') && !d('utr').trim()) || (f.querySelector('[name=d_status]:checked') || {}).value === 'pending';
      const label = () => (PAY_METHODS_UI.find((m) => m[0] === method) || [])[1];
      function plan() {
        const paise = Math.round(Number(String(amount.value).replace(/,/g, '')) * 100) || 0; const cap = applySel.value === 'this' ? x.balancePaise : totalDue;
        const pend = pendingNow(); const extra = Math.max(0, paise - cap);
        return { paise, pend, extra, take: paise - extra, left: Math.max(0, cap - paise) };
      }
      function paint() {
        const p = plan(); const rows = [['Amount', money(p.paise)], ['Method', label()]];
        if (p.pend) rows.push(['Result', method === 'cheque' ? 'Pending clearance — acknowledgement only' : 'Pending verification — acknowledgement only'], ['Dues', 'Stay as they are until you ' + (method === 'cheque' ? 'mark the cheque Cleared' : 'verify it')]);
        else { rows.push(['Result', 'Confirmed — receipt now'], ['Taken off dues', money(p.take)], ['Still due after this', money(p.left)]); if (p.extra > 0) rows.push(['Kept as advance credit', money(p.extra)]); }
        summary.replaceChildren(h('h3', {}, 'Summary'), h('dl', {}, rows.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]).flat()));
      }
      function pick(v) {
        method = v; reviewing = false; review.replaceChildren(); tiles.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', b.dataset.m === v ? 'true' : 'false'));
        details.replaceChildren(h('h3', { class: 'fsec' }, label() + ' details'), ...FORMS[v]()); submit.textContent = 'Review'; paint();
      }
      const collect = () => { const o = {}; new FormData(f).forEach((val, k) => { if (k.startsWith('d_')) o[k.slice(2)] = String(val); }); if (method === 'cheque') delete o.status; return o; };
      const submit = h('button', { class: 'gold', type: 'submit' }, 'Review');
      const f = h('form', { class: 'formcard pm-form', novalidate: true, oninput: paint, onchange: paint, onsubmit: async (e) => {
        e.preventDefault(); const msg = f.querySelector('.msg'); showErrors(f, {});
        if (method.endsWith('_card') && /\d(?:[ -]?\d){12,}/.test(Object.values(collect()).join('|') + '|' + (f.querySelector('[name=note]').value || ''))) { showErrors(f, { cardLast4: 'Never type the full card number. Only the last 4 digits.' }); say(msg, 'Remove the card number.'); return; }
        if (!reviewing) { const p = plan(); if (!p.paise || p.paise <= 0) { showErrors(f, { amount: 'Enter an amount above zero.' }); return; }
          reviewing = true; review.replaceChildren(h('h3', {}, 'Check before saving'), h('p', {}, x.studentName + ' · ' + money(p.paise) + ' by ' + label() + ' on ' + dmy(f.querySelector('[name=paidOn]').value) + '. ' + (p.pend ? 'This is saved as PENDING and does not reduce the dues yet.' : 'A receipt will be made now.')));
          submit.textContent = 'Confirm and save'; say(msg, ''); review.scrollIntoView({ block: 'nearest' }); return; }
        if (busy) return; busy = true; submit.disabled = true; say(msg, 'Saving.');
        try { const r = await api('tuitionPaymentRecord', { studentId: x.studentId, chargeId: applySel.value === 'this' ? x.id : '', amount: amount.value, method, details: collect(), paidOn: f.querySelector('[name=paidOn]').value, note: f.querySelector('[name=note]').value, idempotencyKey: key });
          if (r.status === 'pending') { say(msg, (r.duplicate ? 'Already saved. ' : 'Saved as pending. ') + 'Acknowledgement ' + r.ackNo, true); await draw(); showAck(r.ackNo).catch(() => {}); }
          else { say(msg, (r.duplicate ? 'Already saved. Receipt ' : 'Saved. Receipt ') + r.receiptNo, true); await draw(); showReceipt(r.receiptNo, 'original').catch(() => {}); } }
        catch (er) { busy = false; submit.disabled = false; reviewing = false; submit.textContent = 'Review'; review.replaceChildren(); showErrors(f, fieldErrors(er)); say(msg, failText(er)); } } },
        h('h2', {}, 'Record payment'),
        h('div', { class: 'pm-student' }, h('div', {}, h('b', {}, x.studentName), h('small', {}, [x.studentId, x.className, x.kind === 'monthly' ? 'Fee for ' + monthLabel(x.cycle) : x.kind === 'admission' ? 'Admission fee' : (x.title || 'Opening balance')].filter(Boolean).join(' · '))),
          h('dl', {}, h('dt', {}, 'This item'), h('dd', {}, money(x.balancePaise)), ...(carry ? [h('dt', {}, 'Earlier due'), h('dd', {}, money(x.prevDuePaise)), h('dt', {}, 'Total to collect'), h('dd', {}, h('b', {}, money(totalDue)))] : []),
            ...(x.pendingPaise ? [h('dt', {}, 'Pending (not yet confirmed)'), h('dd', {}, money(x.pendingPaise))] : []))),
        h('h3', { class: 'fsec' }, 'How was it paid?'), tiles,
        h('div', { class: 'two' }, field('Amount received (₹)', amount, 'amount'), field('Date received', inp('paidOn', 'date', today(), { max: today() }), 'paidOn')),
        details,
        h('div', { class: 'two' }, h('label', {}, 'Apply to', applySel), field('Note (optional)', inp('note', 'text', '', { maxlength: 100 }), 'note')),
        h('p', { class: 'hint' }, 'A part payment is allowed and the rest stays due and carries forward. If more is paid than is due, the extra is kept as advance credit for the next fees, never lost.'),
        summary, review, h('span', { class: 'ferr', 'data-err': 'method' }),
        h('p', { class: 'msg err', role: 'alert' }), h('div', { class: 'actions' }, submit, h('button', { type: 'button', onclick: draw }, 'Cancel')));
      out.replaceChildren(f); pick('cash');
    };
    // Every payment applied to one fee item: when it came, how much, how, the receipt, and what is left. Unpaid money carries forward.
    const historyView = async (out, x) => {
      out.replaceChildren(loading());
      try {
        const p = await api('tuitionPayments', { studentId: x.studentId });
        const mine = p.items.map((q) => ({ q, part: (q.allocations || []).filter((l) => l.chargeId === x.id).reduce((t, l) => t + l.amountPaise, 0) })).filter((m) => m.part > 0).sort((a, b) => (a.q.paidOn < b.q.paidOn ? -1 : a.q.paidOn > b.q.paidOn ? 1 : a.q.receiptNo < b.q.receiptNo ? -1 : 1));
        const live = mine.filter((m) => m.q.status === 'posted'); let left = x.amountPaise;
        const rows = mine.map((m) => { const ok = m.q.status === 'posted'; if (ok) left -= m.part;
          return h('tr', {}, h('td', {}, dmy(m.q.paidOn)), h('td', {}, money(m.part)), h('td', {}, ok ? money(left) : '—'), h('td', {}, methodText(m.q)), h('td', {}, m.q.receiptNo), h('td', {}, h('span', { class: 'pill ' + (ok ? 'paid' : 'overdue') }, ok ? 'Posted' : 'Reversed')), h('td', {}, m.q.note || (ok ? '' : m.q.reverseReason || '')),
            h('td', {}, h('button', { type: 'button', onclick: () => showReceipt(m.q.receiptNo).catch((e) => window.alert(failText(e))) }, 'Receipt'))); });
        const last = live.length ? live[live.length - 1].q.paidOn : '';
        out.replaceChildren(h('div', { class: 'actions' }, h('button', { type: 'button', onclick: draw }, '← Back to fees')),
          h('h2', {}, x.studentName + ' · ' + (x.kind === 'monthly' ? monthLabel(x.cycle) : x.kind === 'admission' ? 'Admission fee' : 'Opening balance') + ' · payment history'),
          h('div', { class: 'grid' }, card('Fee', money(x.amountPaise)), card('Paid so far', money(x.paidPaise)), card('Still due', money(x.balancePaise)), card('Payments received', String(live.length)), card('Last payment', last ? dmy(last) : 'None yet')),
          x.balancePaise > 0 ? h('p', { class: 'hint' }, 'Status: ' + statusText(x) + '. The ' + money(x.balancePaise) + ' still due carries forward: it is added to next month\'s fee (see "Earlier due" and "Total to collect" on the next month).') : h('p', { class: 'hint' }, 'This item is fully paid.'),
          table(['Date received', 'Amount', 'Due after this', 'Method', 'Receipt', 'Status', 'Note', ''], rows, 'No payment has been recorded for this item yet.'),
          x.balancePaise > 0 ? h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'button', onclick: () => payForm(out, x) }, 'Record payment for the due')) : null);
      } catch (e) { out.replaceChildren(h('div', { class: 'actions' }, h('button', { type: 'button', onclick: draw }, '← Back')), h('p', { class: 'err' }, failText(e))); }
    };
    const adjustForm = (out, x) => {
      const f = h('form', { class: 'formcard', novalidate: true, onsubmit: async (e) => {
        e.preventDefault(); const fd = new FormData(f); const msg = f.querySelector('.msg'); say(msg, 'Saving.');
        try { await api('tuitionChargeAdjust', { chargeId: x.id, amount: fd.get('amount'), reason: fd.get('reason') }); draw(); } catch (er) { say(msg, failText(er)); } } },
        h('h2', {}, 'Adjust amount'), h('p', {}, x.studentName + ' · now ' + money(x.amountPaise) + ', already paid ' + money(x.paidPaise)),
        field('New amount (₹)', inp('amount', 'text', rupees(x.amountPaise), { inputmode: 'decimal' }), 'amount'), field('Reason (required, kept in the audit trail)', inp('reason', 'text', '', { maxlength: 200, placeholder: 'Joined mid-month, half fee' }), 'reason'),
        h('p', { class: 'msg err', role: 'alert' }), h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'submit' }, 'Save change'), h('button', { type: 'button', onclick: draw }, 'Cancel')));
      out.replaceChildren(f);
    };
    const payments = async (out) => {
      payCss();
      const from = inp('from', 'date', state.from); const to = inp('to', 'date', state.to, { max: today() });
      const r = await api('tuitionPayments', { from: state.from, to: state.to });
      const apply = () => { if (from.value && to.value) { state.from = from.value; state.to = to.value; draw(); } };
      const posted = r.items.filter((p) => p.status === 'posted').reduce((t, p) => t + p.amountPaise, 0);
      const pend = r.items.filter((p) => p.status === 'pending'); const pendSum = pend.reduce((t, p) => t + p.amountPaise, 0);
      const fStatus = sel('fstatus', [{ value: '', label: 'All statuses' }, { value: 'posted', label: 'Confirmed' }, { value: 'pending', label: 'Pending' }, { value: 'problem', label: 'Bounced / failed / cancelled' }, { value: 'reversed', label: 'Reversed' }], state.fstatus || '');
      const fMethod = sel('fmethod', [{ value: '', label: 'All methods' }, ...PAY_METHODS_UI.map(([value, label]) => ({ value, label }))], state.fmethod || '');
      const q = inp('q', 'search', state.q || '', { placeholder: 'Search name, receipt, UTR, cheque' });
      const list = h('div'); let shown = [];
      const act = (p, action, ask) => async () => {
        const data = { paymentId: p.id, action };
        if (ask === 'reason') { const reason = window.prompt(action === 'bounce' ? 'Why did the cheque bounce? (required)' : 'Why is this payment ' + (action === 'fail' ? 'failed' : 'cancelled') + '? (required)') || ''; if (reason.trim().length < 5) return; data.reason = reason; }
        if (ask === 'date') { const dt = window.prompt('Date the cheque cleared (YYYY-MM-DD)', today()) || ''; if (!dt) return; data.date = dt.trim(); }
        if (ask === 'utr') { const u = window.prompt('Enter the UTR / RRN you checked in the bank or UPI app (required)') || ''; if (!u.trim()) return; data.utr = u; }
        try { const res = await api('tuitionPaymentUpdate', data); await draw(); if (res.receiptNo) showReceipt(res.receiptNo, 'original').catch(() => {}); } catch (e) { window.alert(failText(e)); }
      };
      const paint = () => {
        state.fstatus = fStatus.value; state.fmethod = fMethod.value; state.q = q.value; const needle = q.value.trim().toLowerCase();
        const rows = shown = r.items.filter((p) => (!fStatus.value || (fStatus.value === 'problem' ? ['bounced', 'failed', 'cancelled'].includes(p.status) : p.status === fStatus.value)) && (!fMethod.value || p.method === fMethod.value)
          && (!needle || [p.studentName, p.receiptNo, p.ackNo, p.reference, p.methodLine].join(' ').toLowerCase().includes(needle)));
        list.replaceChildren(table(['Date', 'Receipt', 'Student', 'Amount', 'Method', 'Status', ''], rows.map((p) => h('tr', {}, h('td', {}, dmy(p.paidOn)), h('td', {}, p.receiptNo || p.ackNo || '—'), h('td', {}, p.studentName), h('td', {}, money(p.amountPaise)),
          h('td', {}, methodText(p)), h('td', {}, h('span', { class: 'pill ' + payPill(p), title: p.closedReason || p.reverseReason || '' }, payStatusText(p))),
          h('td', { class: 'row-actions' }, p.receiptNo ? h('button', { type: 'button', onclick: () => showReceipt(p.receiptNo).catch((e) => window.alert(failText(e))) }, 'Receipt') : p.ackNo ? h('button', { type: 'button', onclick: () => showAck(p.ackNo).catch((e) => window.alert(failText(e))) }, 'Acknowledgement') : null,
            ...(p.status === 'pending' ? (p.method === 'cheque' ? [p.details.chequeStatus === 'received' ? h('button', { type: 'button', onclick: act(p, 'deposit') }, 'Deposited') : null, h('button', { class: 'gold', type: 'button', onclick: act(p, 'clear', 'date') }, 'Cleared'), h('button', { type: 'button', class: 'danger', onclick: act(p, 'bounce', 'reason') }, 'Bounced')]
              : [h('button', { class: 'gold', type: 'button', onclick: act(p, 'verify', (p.method === 'upi' || p.method === 'bank') && !p.details.utr ? 'utr' : '') }, 'Verify'), h('button', { type: 'button', class: 'danger', onclick: act(p, 'fail', 'reason') }, 'Failed')]).concat(h('button', { type: 'button', onclick: act(p, 'cancel', 'reason') }, 'Cancel')) : []),
            p.status === 'posted' && p.kind !== 'advance-use' ? h('button', { type: 'button', class: 'danger', onclick: () => { const reason = window.prompt('Why is this payment being reversed? (required)') || ''; if (reason.trim().length < 5) return; api('tuitionPaymentReverse', { paymentId: p.id, reason }).then(draw).catch((e) => window.alert(failText(e))); } }, 'Reverse') : null))),
          r.items.length ? 'No payment matches these filters.' : 'No payments in this period.'));
      };
      [fStatus, fMethod].forEach((s) => s.addEventListener('change', paint)); q.addEventListener('input', paint);
      out.replaceChildren(h('div', { class: 'toolbar' }, h('label', {}, 'From', from), h('label', {}, 'To', to), h('button', { type: 'button', onclick: apply }, 'Show'), h('b', {}, 'Received: ' + money(posted)), pend.length ? h('b', { class: 'pm-pend' }, 'Pending: ' + money(pendSum) + ' (' + pend.length + ')') : null),
        h('div', { class: 'toolbar' }, fStatus, fMethod, q, h('button', { type: 'button', onclick: async (e) => { const nos = shown.filter((p) => p.receiptNo).map((p) => p.receiptNo); if (!nos.length) { window.alert('No receipts in this list.'); return; }
          const b = e.currentTarget; b.disabled = true; const t = b.textContent; b.textContent = 'Preparing ' + Math.min(50, nos.length) + ' receipts.'; try { await bulkPdf({ h, api }, nos); if (nos.length > 50) window.alert('The first 50 receipts were downloaded. Narrow the dates or filters for the rest.'); } catch (er) { window.alert(failText(er)); } b.disabled = false; b.textContent = t; } }, 'Download receipts (PDF)')),
        pend.length ? h('p', { class: 'hint' }, 'Pending payments are not counted as collected and do not reduce the dues. Verify a UPI or bank payment once you see the money, or mark a cheque Cleared when the bank credits it.') : null, list);
      paint();
    };
    draw();
  }

  // ---------- Attendance ----------
  async function attendance() {
    const box = h('div', {}, loading()); body.append(box);
    let bl = []; try { bl = (await loadBatches(true)).filter((b) => b.status === 'active'); } catch (e) { box.replaceChildren(h('p', { class: 'err' }, failText(e))); return; }
    if (!bl.length) { box.replaceChildren(h('p', { class: 'empty' }, 'Create a batch and assign students to it first. Attendance is taken batch by batch.')); return; }
    const state = { tab: 'mark', batchId: bl[0].id, date: today(), from: today().slice(0, 8) + '01', to: today() };
    const batchSel = () => { const s = sel('batchId', bl.map((b) => ({ value: b.id, label: b.name })), state.batchId); s.addEventListener('change', () => { state.batchId = s.value; state.studentId = ''; draw(); }); return s; };
    const draw = async () => {
      const out = h('div', {}, loading());
      box.replaceChildren(h('div', { class: 'tabs' }, [['mark', 'Mark attendance'], ['history', 'History']].map(([k, l]) => h('button', { type: 'button', ...(state.tab === k ? { 'aria-current': 'true' } : {}), onclick: () => { state.tab = k; draw(); } }, l))), out);
      try { state.tab === 'mark' ? await mark(out) : await history(out); } catch (e) { out.replaceChildren(h('p', { class: 'err' }, failText(e))); }
    };
    const mark = async (out) => {
      const date = inp('date', 'date', state.date, { max: today() }); date.addEventListener('change', () => { if (date.value) { state.date = date.value; draw(); } });
      const r = await api('tuitionAttendanceGet', { batchId: state.batchId, date: state.date }); const picks = {}; r.items.forEach((i) => { picks[i.studentId] = i.status || ''; });
      const msg = h('p', { class: 'msg err', role: 'alert' });
      const rows = r.items.map((i) => h('tr', {}, h('td', {}, i.name), h('td', { class: 'seg' }, [['present', 'P'], ['absent', 'A'], ['late', 'L'], ['excused', 'E']].map(([v, l]) => h('button', { type: 'button', title: v, 'aria-pressed': picks[i.studentId] === v ? 'true' : 'false', onclick: (e) => { picks[i.studentId] = v; e.target.parentNode.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', 'false')); e.target.setAttribute('aria-pressed', 'true'); } }, l)))));
      out.replaceChildren(h('div', { class: 'toolbar' }, batchSel(), date, h('button', { type: 'button', onclick: () => { r.items.forEach((i) => { picks[i.studentId] = 'present'; }); out.querySelectorAll('.seg').forEach((s) => s.querySelectorAll('button').forEach((b, n) => b.setAttribute('aria-pressed', n % 4 === 0 ? 'true' : 'false'))); } }, 'Mark all present')),
        table(['Student', 'P = present · A = absent · L = late · E = excused'], rows, 'No active students are assigned to this batch.'), msg,
        r.items.length ? h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'button', onclick: async () => {
          const entries = r.items.filter((i) => picks[i.studentId]).map((i) => ({ studentId: i.studentId, status: picks[i.studentId] }));
          if (entries.length !== r.items.length) { say(msg, 'Mark every student before saving.'); return; }
          say(msg, 'Saving.'); try { const s = await api('tuitionAttendanceMark', { batchId: state.batchId, date: state.date, entries }); say(msg, 'Saved ' + plural(s.saved, 'student') + (s.corrected ? ' (' + s.corrected + ' corrected, kept in the audit trail).' : '.'), true); } catch (e) { say(msg, failText(e)); } } }, 'Save attendance')) : null);
    };
    const history = async (out) => {
      const from = inp('from', 'date', state.from); const to = inp('to', 'date', state.to, { max: today() });
      const roster = (await api('tuitionAttendanceGet', { batchId: state.batchId, date: today() })).items;
      const pick = sel('studentId', roster.map((x) => ({ value: x.studentId, label: x.name })), state.studentId || '', 'All students'); pick.addEventListener('change', () => { state.studentId = pick.value; draw(); });
      const r = await api('tuitionAttendanceHistory', { batchId: state.batchId, studentId: state.studentId || '', from: state.from, to: state.to });
      const apply = () => { if (from.value && to.value) { state.from = from.value; state.to = to.value; draw(); } };
      out.replaceChildren(h('div', { class: 'toolbar' }, batchSel(), pick, h('label', {}, 'From', from), h('label', {}, 'To', to), h('button', { type: 'button', onclick: apply }, 'Show'), h('b', {}, plural(r.days, 'class day'))),
        state.studentId ? table(['Date', 'Status'], r.items.map((x) => h('tr', {}, h('td', {}, dmy(x.date)), h('td', {}, h('span', { class: 'pill ' + (x.status === 'present' ? 'active' : x.status === 'absent' ? 'overdue' : 'unpaid') }, x.status)))), 'No attendance was marked for this student in this period.') : null,
        table(['Student', 'Present', 'Absent', 'Late', 'Excused'], r.students.map((s) => h('tr', {}, h('td', {}, s.name), h('td', {}, String(s.present)), h('td', {}, String(s.absent)), h('td', {}, String(s.late)), h('td', {}, String(s.excused)))), 'No attendance was marked in this period.'));
    };
    draw();
  }

  // ---------- Reports ----------
  async function reports() {
    const box = h('div', {}, loading()); body.append(box); let cycle = today().slice(0, 7);
    const draw = async () => {
      const month = inp('cycle', 'month', cycle); month.addEventListener('change', () => { if (month.value) { cycle = month.value; draw(); } });
      try {
        const r = await api('tuitionReport', { cycle });
        box.replaceChildren(h('div', { class: 'toolbar' }, h('label', {}, 'Month', month), h('button', { type: 'button', onclick: () => exportCsv(cycle) }, 'Download payments (CSV)')),
          h('div', { class: 'grid' }, card('Billed for ' + monthLabel(cycle), money(r.billedPaise)), card('Received this month', money(r.receiptsPaise)), card('Receipts issued', String(r.receiptCount)), card('Arrears before this month', money(r.arrearsPaise)), card('Outstanding at month end', money(r.outstandingPaise))),
          h('h2', {}, 'Received by method'), table(['Cash', 'UPI', 'Bank transfer'], [h('tr', {}, h('td', {}, money(r.byMethod.cash)), h('td', {}, money(r.byMethod.upi)), h('td', {}, money(r.byMethod.bank)))], ''));
      } catch (e) { box.replaceChildren(h('p', { class: 'err' }, failText(e))); }
    };
    const exportCsv = async (c) => {
      const r = await api('tuitionPayments', { from: c + '-01', to: c + '-31' }); const q = (v) => '"' + String(v ?? '').replace(/"/g, '""').replace(/^([=+\-@])/, "'$1") + '"';
      const lines = [['Date', 'Receipt', 'Student', 'Amount (INR)', 'Method', 'Status'].map(q).join(',')].concat(r.items.map((p) => [p.paidOn, p.receiptNo, p.studentName, rupees(p.amountPaise), p.method, p.status].map(q).join(',')));
      const a = h('a', { href: URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' })), download: 'payments-' + c + '.csv' }); document.body.append(a); a.click(); a.remove();
    };
    draw();
  }

  // ---------- Settings ----------
  // The whole workspace (profile, academic setup, fees, branding, account, privacy) lives in academic-ui.mjs.
  function settings() { mountSettings({ inst, profile, api, h, body, go, say, failText, fieldErrors, showErrors, field, inp, sel, brandingMount: args.brandingMount }); }

  const screens = isTeacher ? { Batches: batches, Attendance: attendance } : { Dashboard: dashboard, Students: () => students(false), Batches: batches, Fees: fees, Attendance: attendance, Reports: reports, Settings: settings };
  if (section === 'Students+add') { students(true); return true; }
  if (!screens[section]) return false;
  screens[section](); return true;
}
