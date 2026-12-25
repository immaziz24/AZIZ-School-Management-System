// Student 360 profile for tuition and coaching: one page per student with Overview, Academics, Fees, Attendance, History, Documents, Guardian, Notes and Reports.
// Everything is read from the real records, nothing is copied. Teachers see no money, private notes, documents or guardian log. Printing uses the browser's "Save as PDF".
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v); }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
};
const rupees = (p) => (p == null ? '—' : '₹' + (p / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 }));
const say = (e) => String((e && (e.message || (e.details && e.details.message))) || 'Something went wrong. Please try again.').replace(/^functions\//, '');
const todayIST = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const dmy = (s) => (s ? String(s).split('-').reverse().join('-') : '');
const key = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
const cell = 'padding:.35rem .5rem;border-bottom:1px solid #8883;text-align:left;vertical-align:top';
const TABS = ['Overview', 'Academics', 'Fees', 'Attendance', 'History', 'Documents', 'Guardian', 'Notes', 'Reports'];
const TEACHER_TABS = ['Overview', 'Academics', 'Attendance', 'History', 'Notes', 'Reports'];
const STATUS = { present: 'Present', absent: 'Absent', late: 'Late', excused: 'Excused' };
const CHANNEL = [['call', 'Phone call'], ['whatsapp', 'WhatsApp'], ['sms', 'SMS'], ['email', 'Email'], ['visit', 'Visit'], ['other', 'Other']];

export function mountStudent360({ body, inst, call, studentId, back, actions }) {
  const tenantId = inst.tenantId; const api = (n, d) => call(n, { tenantId, ...(d || {}) });
  const root = el('div', { class: 'student360' }); body.append(root);
  const S = { q: '', found: null, p: null, tab: 'Overview', msg: '', bad: false, busy: false, form: '', cert: null };
  const note = (t, bad) => el('p', { role: 'status', 'aria-live': 'polite', style: 'min-height:1.2em;margin:.4rem 0;color:' + (bad ? '#b00020' : '#2e7d32') }, t);
  const guard = async (fn, ok) => { S.busy = true; draw(); try { const r = await fn(); S.msg = typeof r === 'string' ? r : ok || ''; S.bad = false; } catch (e) { S.msg = say(e); S.bad = true; } S.busy = false; draw(); };
  const field = (label, input) => el('label', { style: 'display:block;margin:.4rem 0' }, el('span', { style: 'display:block;font-size:.9em;opacity:.85' }, label), input);
  const sel = (opts, value, onchange) => { const s = el('select', {}, opts.map(([v, t]) => el('option', { value: v, ...(v === value ? { selected: 'selected' } : {}) }, t))); s.addEventListener('change', () => onchange(s.value)); return s; };
  const card = (k, v) => el('div', { style: 'border:1px solid #8884;border-radius:10px;padding:.6rem .8rem;min-width:130px' }, el('div', { style: 'font-size:.85em;opacity:.8' }, k), el('div', { style: 'font-size:1.2em;font-weight:600' }, v));
  const table = (heads, rows) => el('div', { style: 'overflow:auto' }, el('table', { style: 'border-collapse:collapse;width:100%;min-width:480px' }, el('thead', {}, el('tr', {}, heads.map((t) => el('th', { style: cell }, t)))), el('tbody', {}, rows.map((r) => el('tr', {}, r.map((c) => el('td', { style: cell }, c)))))));
  const empty = (t) => el('p', { style: 'opacity:.75' }, t);
  const pct = (v) => (v == null ? 'No data yet' : v + '%');

  const open = async (id) => { S.p = await api('tuitionStudent360Get', { studentId: id }); S.tab = 'Overview'; S.form = ''; S.cert = null; };
  const reload = async () => { S.p = await api('tuitionStudent360Get', { studentId: S.p.student.id }); S.form = ''; };

  function finder() {
    const q = el('input', { value: S.q, placeholder: 'Student name, guardian name or ID', maxlength: '60', 'aria-label': 'Find a student', style: 'min-width:260px' });
    const go = () => guard(async () => { S.q = q.value; S.found = (await api('tuitionStudentFind', { q: S.q })).items; });
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    if (S.found === null && !S.auto) { S.auto = true; setTimeout(go, 0); } // Batch 21s: opening lists every student you may see (a teacher: those in their classes and batches)
    return el('div', {}, el('div', { style: 'display:flex;gap:.5rem;flex-wrap:wrap;align-items:center' }, q, el('button', { type: 'button', class: 'gold', onclick: go }, 'Find')),
      S.found && (S.found.length ? table(['Name', 'Class', 'Status', ''], S.found.map((s) => [s.name, s.className, s.status, el('button', { type: 'button', onclick: () => guard(() => open(s.id)) }, 'Open profile')])) : empty(S.q ? 'No student found.' : 'No students in your classes or batches yet.')));
  }

  function header() {
    const p = S.p, s = p.student;
    return el('div', { style: 'margin:.6rem 0' }, el('div', { style: 'display:flex;gap:.6rem;align-items:center;flex-wrap:wrap' }, back ? null : el('button', { type: 'button', onclick: () => { S.p = null; draw(); } }, '← Find another student'), el('h2', { style: 'margin:0' }, s.name), el('span', { style: 'opacity:.8' }, s.id + ' · ' + (s.className || '') + (s.batch !== 'No batch' ? ' · ' + s.batch : '') + ' · ' + s.status + (s.lifecycleKind ? ' (' + s.lifecycleKind + ')' : ''))),
      p.duplicates.length ? el('p', { style: 'color:#8a5a00;margin:.4rem 0' }, 'Another student with the same name and guardian phone exists: ' + p.duplicates.map((d) => d.name + ' (' + d.id + ', ' + d.className + ')').join(', ') + '. Check that this is not a double entry.') : null);
  }

  function overview() {
    const p = S.p, s = p.student, k = p.key;
    return el('div', {}, el('div', { style: 'display:flex;gap:.7rem;flex-wrap:wrap;margin:.6rem 0' }, card('Attendance', pct(k.attendancePercent)), card('Exam average', k.examAverage == null ? 'No exams yet' : k.examAverage + '%'),
      !p.restricted && card('Paid so far', rupees(k.lifetimePaidPaise)), !p.restricted && card('Outstanding', rupees(k.outstandingPaise)), !p.restricted && k.advancePaise > 0 && card('Advance', rupees(k.advancePaise))),
      table(['Detail', 'Value'], [['Student ID (never changes)', s.id], ['Class', s.className], ['Batch', s.batch], ['Subjects', (s.subjects || []).join(', ') || '—'], ['Joined', dmy(s.joiningDate) || '—'], ['School', s.schoolName || '—'], ['Address', s.address || '—'], ['Guardian', s.guardianName || '—'], ['Guardian phone', s.guardianMobile || (p.restricted ? 'Hidden for teachers' : '—')], ['Student phone', s.studentMobile || '—'], ['Notes on the record', s.notes || '—']]),
      el('p', { style: 'opacity:.8;margin-top:.8rem' }, 'Joined as ' + (p.joinedAs.className || '—') + ' in ' + p.joinedAs.batch + '. ' + (p.reminders ? p.reminders + ' fee reminder(s) sent' + (p.lastReminderOn ? ', last on ' + dmy(p.lastReminderOn) : '') + '.' : '')));
  }

  function academics() {
    const p = S.p;
    return el('div', {}, el('h3', {}, 'Sessions'), p.enrollments.length ? table(['Session', 'Class', 'Batch', 'Result'], p.enrollments.map((e) => [e.session, e.className, e.batch, e.outcome || e.status || ''])) : empty('No session records yet. They are made when the student is enrolled or promoted.'),
      el('h3', {}, 'Class, batch and subject history'), p.classHistory.length ? table(['Date', 'What', 'Class', 'Batch', 'Subjects', 'Session'], p.classHistory.map((c) => [dmy(c.on), c.what + (c.status === 'reversed' ? ' (reversed)' : ''), c.fromClass === c.toClass ? c.toClass : c.fromClass + ' → ' + c.toClass, c.fromBatch === c.toBatch ? c.toBatch : c.fromBatch + ' → ' + c.toBatch, (c.subjectsTo || []).join(', '), c.session])) : empty('No class changes yet. Joined as ' + (p.joinedAs.className || '—') + '.'),
      el('h3', {}, 'Exams' + (p.exams.average != null ? ' · average ' + p.exams.average + '%' : '')), p.exams.items.length ? table(['Date', 'Exam', 'Subject', 'Marks', '%'], p.exams.items.map((e) => [dmy(e.date), e.name, e.subject, e.marks == null ? 'Absent' : e.marks + ' / ' + e.maxMarks, e.percent == null ? '' : e.percent + '%'])) : empty('No exam marks yet. Exams are available in coaching centres.'));
  }

  function fees() {
    const f = S.p.fees; if (!f) return empty('Fees are not shown to teachers.'); const t = f.totals;
    return el('div', {}, el('div', { style: 'display:flex;gap:.7rem;flex-wrap:wrap;margin:.6rem 0' }, card('Billed', rupees(t.billedPaise)), card('Paid', rupees(t.paidPaise)), card('Outstanding', rupees(t.outstandingPaise)), t.discountPaise ? card('Discount', rupees(t.discountPaise)) : null, t.waivedPaise ? card('Waived', rupees(t.waivedPaise)) : null),
      el('h3', {}, 'By session'), f.sessions.length ? table(['Session', 'Billed', 'Paid', 'Outstanding'], f.sessions.map((x) => [x.name, rupees(x.billedPaise), rupees(x.paidPaise), rupees(x.outstandingPaise)])) : empty('No fees yet.'),
      el('h3', {}, 'Payments'), f.payments.length ? table(['Date', 'Receipt', 'Amount', 'Paid by', 'Status'], f.payments.map((x) => [dmy(x.paidOn), x.receiptNo, rupees(x.amountPaise), x.method, x.status])) : empty('No payments yet.'),
      el('h3', {}, 'Corrections'), f.adjustments.length ? table(['Type', 'Reason'], f.adjustments.map((a) => [a.kind, a.reason])) : empty('No discounts, waivers or corrections.'),
      el('p', {}, 'To collect money or make corrections, open Fee Centre.'));
  }

  function attendance() {
    const a = S.p.attendance;
    return el('div', {}, el('div', { style: 'display:flex;gap:.7rem;flex-wrap:wrap;margin:.6rem 0' }, card('Attendance', pct(a.percent)), card('Present', a.present), card('Late', a.late), card('Absent', a.absent), card('Excused', a.excused)),
      el('p', { style: 'opacity:.8' }, 'Excused days are not counted against the percentage.'), el('h3', {}, 'By month'), a.months.length ? table(['Month', 'Present', 'Late', 'Absent', 'Excused'], a.months.map((m) => [m.month, m.present, m.late, m.absent, m.excused])) : empty('No attendance marked yet.'),
      el('h3', {}, 'Latest days'), a.recent.length ? table(['Date', 'Status', 'Batch'], a.recent.map((r) => [dmy(r.date), STATUS[r.status] || r.status, r.batch])) : null);
  }

  function history() {
    const p = S.p;
    return el('div', {}, el('h3', {}, 'Timeline'), el('p', { style: 'opacity:.8' }, '“Date” is when it took effect. “Recorded” is when it was entered.'),
      p.timeline.length ? table(['Date', 'Recorded', 'What happened', 'Details', 'By'], p.timeline.map((x) => [dmy(x.on), dmy(x.recorded), x.title, x.detail, x.actor])) : empty('Nothing recorded yet.'),
      el('h3', {}, 'Pause, resume and withdrawal'), p.lifecycle.length ? table(['Date', 'Recorded', 'What', 'Reason', 'By'], p.lifecycle.map((x) => [dmy(x.on), dmy(x.recorded), x.what + (x.status === 'cancelled' ? ' (cancelled)' : ''), [x.reason, x.note].filter(Boolean).join(' · '), x.actor])) : empty('No pause, leave or withdrawal.'));
  }

  function simpleForm(title, fields, submitText, onSubmit) {
    const err = note('', true); const go = el('button', { type: 'button', class: 'gold', onclick: async () => { go.disabled = true; try { await onSubmit(); } catch (e) { err.textContent = say(e); go.disabled = false; } } }, submitText);
    return el('div', { style: 'border:1px solid #b8892b;border-radius:10px;padding:.8rem 1rem;margin:.8rem 0;max-width:560px' }, el('b', {}, title), ...fields, err, el('div', { style: 'display:flex;gap:.5rem' }, go, el('button', { type: 'button', onclick: () => { S.form = ''; draw(); } }, 'Cancel')));
  }

  function documents() {
    const p = S.p; const sid = p.student.id;
    const docForm = () => { let type = p.docTypes[0], status = 'received'; const title = el('input', { maxlength: '100', placeholder: 'For example: Class 4 marksheet' }), on = el('input', { type: 'date', value: todayIST() }), nt = el('input', { maxlength: '200', placeholder: 'Optional' });
      return simpleForm('Note a document', [el('p', { style: 'opacity:.8;margin:.3rem 0' }, 'This is a register of what you received. Do not type ID or phone numbers.'), field('Type', sel(p.docTypes.map((x) => [x, x]), type, (v) => { type = v; })), field('Title', title), field('Status', sel([['received', 'Received'], ['pending', 'Pending'], ['returned', 'Returned']], status, (v) => { status = v; })), field('Date', on), field('Note', nt)], 'Save',
        async () => { await api('tuitionStudentDocSave', { studentId: sid, type, title: title.value, status, receivedOn: on.value, note: nt.value }); await reload(); S.msg = 'Document noted.'; S.bad = false; draw(); }); };
    const certForm = () => { let type = 'bonafide'; const d = el('input', { type: 'date', value: todayIST() }), rm = el('input', { maxlength: '200', placeholder: 'Optional remark' }); const k = key();
      return simpleForm('Issue a certificate', [field('Certificate', sel(Object.entries(p.certTypes), type, (v) => { type = v; })), field('Date to print (leaving or completion)', d), field('Remark', rm)], 'Issue and number it',
        async () => { const r = await api('tuitionCertificateIssue', { studentId: sid, type, leavingDate: d.value, remarks: rm.value, idempotencyKey: k }); await reload(); S.msg = 'Issued ' + r.number + '. Open it below to print.'; S.bad = false; draw(); }); };
    return el('div', {}, el('div', { style: 'display:flex;gap:.5rem;flex-wrap:wrap' }, el('button', { type: 'button', class: 'gold', onclick: () => { S.form = 'doc'; draw(); } }, 'Note a document'), el('button', { type: 'button', class: 'gold', onclick: () => { S.form = 'cert'; draw(); } }, 'Issue a certificate')),
      S.form === 'doc' ? docForm() : null, S.form === 'cert' ? certForm() : null,
      el('h3', {}, 'Documents received'), p.docs.length ? table(['Type', 'Title', 'Status', 'Date', 'Note'], p.docs.map((d) => [d.type, d.title, d.status, dmy(d.receivedOn), d.note])) : empty('No documents noted yet.'),
      el('h3', {}, 'Certificates issued'), p.certificates.length ? table(['Number', 'Certificate', 'Date', ''], p.certificates.map((c) => [c.number, c.title, dmy(c.issuedOn), el('button', { type: 'button', onclick: () => { S.cert = c; S.tab = 'Reports'; draw(); } }, 'Open to print')])) : empty('No certificates issued yet.'));
  }

  function guardian() {
    const p = S.p; const sid = p.student.id;
    const form = () => { let channel = 'call', direction = 'out'; const sm = el('textarea', { rows: '3', maxlength: '300', placeholder: 'What was said or agreed', style: 'width:100%' }), on = el('input', { type: 'date', value: todayIST(), max: todayIST() });
      return simpleForm('Note a guardian contact', [field('How', sel(CHANNEL, channel, (v) => { channel = v; })), field('Direction', sel([['out', 'We contacted them'], ['in', 'They contacted us']], direction, (v) => { direction = v; })), field('Date', on), field('Summary', sm)], 'Save',
        async () => { await api('tuitionStudentCommAdd', { studentId: sid, channel, direction, summary: sm.value, on: on.value }); await reload(); S.msg = 'Contact noted.'; S.bad = false; draw(); }); };
    return el('div', {}, el('p', {}, 'Guardian: ' + (p.student.guardianName || '—') + ' · ' + (p.student.guardianMobile || '—')), el('button', { type: 'button', class: 'gold', onclick: () => { S.form = 'comm'; draw(); } }, 'Note a contact'), S.form === 'comm' ? form() : null,
      el('h3', {}, 'Contact history'), p.comms.length ? table(['Date', 'How', 'Summary', 'By'], p.comms.map((c) => [dmy(c.on), (CHANNEL.find((x) => x[0] === c.channel) || [0, c.channel])[1] + (c.direction === 'in' ? ' (received)' : ''), c.summary, c.actor])) : empty('No contacts noted yet.'),
      p.reminders ? el('p', { style: 'opacity:.8' }, p.reminders + ' automatic fee reminder(s) sent' + (p.lastReminderOn ? ', last on ' + dmy(p.lastReminderOn) : '') + '.') : null);
  }

  function notes() {
    const p = S.p; const sid = p.student.id;
    const form = () => { let kind = 'observation'; const tx = el('textarea', { rows: '4', maxlength: '1000', style: 'width:100%', placeholder: 'Write the note' });
      return simpleForm('Add a note', [p.canWritePrivate ? field('Who can see it', sel([['observation', 'Teacher observation (owner and teachers of this batch)'], ['private', 'Private (owner only)']], kind, (v) => { kind = v; })) : el('p', { style: 'opacity:.8' }, 'Visible to the owner and teachers of this batch.'), field('Note', tx)], 'Save note',
        async () => { await api('tuitionStudentNoteAdd', { studentId: sid, kind, text: tx.value }); await reload(); S.msg = 'Note saved.'; S.bad = false; draw(); }); };
    const live = p.notes.filter((n) => n.status !== 'hidden'), hidden = p.notes.filter((n) => n.status === 'hidden');
    return el('div', {}, el('button', { type: 'button', class: 'gold', onclick: () => { S.form = 'note'; draw(); } }, 'Add a note'), S.form === 'note' ? form() : null,
      live.length ? live.map((n) => el('div', { style: 'border:1px solid #8883;border-radius:10px;padding:.6rem .8rem;margin:.6rem 0' }, el('div', { style: 'font-size:.85em;opacity:.8' }, dmy(n.on) + ' · ' + (n.kind === 'private' ? 'Private' : 'Observation') + ' · ' + n.actor), el('div', { style: 'white-space:pre-wrap;margin:.3rem 0' }, n.text),
        el('button', { type: 'button', onclick: () => guard(async () => { await api('tuitionStudentNoteHide', { studentId: sid, noteId: n.id }); await reload(); return 'Note hidden. It stays in the record for audit.'; }) }, 'Hide'))) : empty('No notes yet.'),
      hidden.length ? el('p', { style: 'opacity:.7' }, hidden.length + ' hidden note(s) are kept for audit.') : null);
  }

  // Printable pages: only the .s360-print block is printed.
  function printBlock(title, ...kids) { return el('div', { class: 's360-print', style: 'background:#fff;color:#000;padding:1rem;border:1px solid #8884;border-radius:10px;margin:.8rem 0' }, el('h2', { style: 'margin:0' }, S.p.institutionName || 'Institution'), el('h3', { style: 'margin:.2rem 0 .8rem' }, title), ...kids); }
  const printBtn = () => el('button', { type: 'button', class: 'gold', onclick: () => { document.body.classList.add('s360-printing'); window.print(); setTimeout(() => document.body.classList.remove('s360-printing'), 500); } }, 'Print or save as PDF');
  function certificate(c) {
    const x = c.snapshot, he = x.gender === 'female' ? 'she' : 'he'; const who = x.name + (x.guardianName ? ', ward of ' + x.guardianName : '');
    const line = c.type === 'bonafide' ? 'This is to certify that ' + who + ' is a bonafide student of this institution, studying in ' + x.className + (x.joiningDate ? ', joined on ' + dmy(x.joiningDate) : '') + '.'
      : c.type === 'leaving' ? 'This is to certify that ' + who + ' studied in this institution' + (x.joiningDate ? ' from ' + dmy(x.joiningDate) : '') + ' until ' + dmy(x.leavingDate) + ', last in ' + x.className + '.'
      : c.type === 'completion' ? 'This is to certify that ' + who + ' has completed the course in ' + x.className + ' on ' + dmy(x.leavingDate) + '.' : 'This is to certify that ' + who + ' of ' + x.className + ' has no fees due to this institution as on ' + dmy(c.issuedOn) + '.';
    return el('div', {}, el('button', { type: 'button', onclick: () => { S.cert = null; draw(); } }, '← Back to reports'), printBtn(), printBlock(c.title, el('p', { style: 'text-align:right' }, 'No. ' + c.number + ' · Date ' + dmy(c.issuedOn)), el('p', { style: 'font-size:1.1em;line-height:1.7;margin:2rem 0' }, line), x.remarks ? el('p', {}, 'Remark: ' + x.remarks) : null, el('p', { style: 'margin-top:4rem;text-align:right' }, 'Signature of the principal')));
  }
  function reports() {
    const p = S.p, s = p.student; if (S.cert) return certificate(S.cert);
    const blocks = [el('p', {}, 'Printed on ' + dmy(todayIST()) + '. ' + s.name + ' (' + s.id + '), ' + s.className + ' · ' + s.batch + ' · ' + s.status), table(['Measure', 'Value'], [['Attendance', pct(p.key.attendancePercent)], ['Exam average', p.key.examAverage == null ? '—' : p.key.examAverage + '%'], ...(p.restricted ? [] : [['Paid so far', rupees(p.key.lifetimePaidPaise)], ['Outstanding', rupees(p.key.outstandingPaise)]])]),
      el('h3', {}, 'Class history'), p.classHistory.length ? table(['Date', 'What', 'Class'], p.classHistory.map((c) => [dmy(c.on), c.what, c.fromClass === c.toClass ? c.toClass : c.fromClass + ' → ' + c.toClass])) : el('p', {}, 'Joined as ' + (p.joinedAs.className || '—') + '. No changes since.'),
      p.exams.items.length ? [el('h3', {}, 'Exams'), table(['Date', 'Exam', 'Marks'], p.exams.items.map((e) => [dmy(e.date), e.name + (e.subject ? ' (' + e.subject + ')' : ''), e.marks == null ? 'Absent' : e.marks + ' / ' + e.maxMarks]))] : null,
      el('h3', {}, 'Timeline'), table(['Date', 'What happened', 'Details'], p.timeline.slice(0, 80).map((x) => [dmy(x.on), x.title, x.detail]))];
    return el('div', {}, el('p', { style: 'opacity:.8' }, p.restricted ? 'This report leaves out money, guardian contacts, documents and private notes.' : 'This report has the full history including payments. Private notes are not included.'), printBtn(), printBlock('Student history: ' + s.name, ...blocks.flat()));
  }

  const BODY = { Overview: overview, Academics: academics, Fees: fees, Attendance: attendance, History: history, Documents: documents, Guardian: guardian, Notes: notes, Reports: reports };
  function draw() {
    const st = document.getElementById('s360-style') || document.head.appendChild(el('style', { id: 's360-style' }, '@media print{body.s360-printing *{visibility:hidden!important}body.s360-printing .s360-print,body.s360-printing .s360-print *{visibility:visible!important}body.s360-printing .s360-print{position:absolute;left:0;top:0;width:100%;border:0!important}}'));
    void st;
    const kids = [back ? el('button', { type: 'button', onclick: back }, '← Back to students') : null, el('h2', {}, 'Student 360'), S.busy ? el('p', {}, 'Please wait…') : null, note(S.msg, S.bad)];
    if (!S.p) kids.push(finder());
    else { const tabs = S.p.restricted ? TEACHER_TABS : TABS; kids.push(header(), actions ? el('div', { class: 'row-actions', style: 'display:flex;gap:.4rem;flex-wrap:wrap;margin:.6rem 0', 'aria-label': 'Manage this student' }, actions().filter(Boolean).map(([t, fn, c]) => el('button', { type: 'button', class: c || '', onclick: fn }, t))) : null, el('div', { role: 'tablist', style: 'display:flex;gap:.3rem;flex-wrap:wrap;margin:.6rem 0' }, tabs.map((t) => el('button', { type: 'button', role: 'tab', 'aria-selected': String(S.tab === t), class: S.tab === t ? 'gold' : '', onclick: () => { S.tab = t; S.form = ''; S.cert = null; draw(); } }, t))), (BODY[S.tab] || overview)()); }
    root.replaceChildren(...kids.filter(Boolean));
  }
  draw();
  if (studentId) guard(() => open(studentId));
}
