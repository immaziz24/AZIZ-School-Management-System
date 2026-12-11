// Import for tuition and coaching owners: bring in existing students and old dues from a CSV file (Excel can save as CSV), check everything first, import only the good rows.
// The same file can never import twice. Nothing is saved until you press "Import the good rows".
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v); }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
};
const rupees = (p) => '₹' + ((p || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const say = (e) => String((e && (e.message || (e.details && e.details.message))) || 'Something went wrong. Please try again.').replace(/^functions\//, '');
const key = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
const cell = 'padding:.35rem .5rem;border-bottom:1px solid #8883;text-align:left;vertical-align:top';
const STUDENT_COLS = ['name', 'className', 'guardianName', 'guardianMobile', 'studentMobile', 'gender', 'schoolName', 'address', 'subjects', 'joiningDate', 'monthlyFee', 'dueDay', 'batchName', 'status', 'notes', 'previousDues', 'duesSession', 'duesAsOf'];
const DUES_COLS = ['studentId', 'name', 'guardianMobile', 'duesSession', 'amount', 'asOf', 'note'];
const SAMPLE = { students: ['Asha Rao', 'Class 5', 'Ravi Rao', '9876543210', '', 'female', 'City School', 'Main Road', 'Maths; Science', '15-06-2024', '800', '5', '', 'active', '', '1500', '2026', '31-03-2026'], dues: ['', 'Asha Rao', '9876543210', '2026', '1500', '31-03-2026', 'Old register page 4'] };
const NICE = { students: 'Students (with their old dues)', dues: 'Old dues for students already added' };
const ALIAS = { 'student name': 'name', class: 'className', guardian: 'guardianName', 'guardian name': 'guardianName', 'guardian mobile': 'guardianMobile', 'guardian phone': 'guardianMobile', mobile: 'guardianMobile', 'student mobile': 'studentMobile', school: 'schoolName', 'joining date': 'joiningDate', joined: 'joiningDate', 'monthly fee': 'monthlyFee', fee: 'monthlyFee', 'due day': 'dueDay', batch: 'batchName', 'previous dues': 'previousDues', 'old dues': 'previousDues', dues: 'previousDues', session: 'duesSession', 'dues session': 'duesSession', 'dues date': 'duesAsOf', 'balance date': 'duesAsOf', 'student id': 'studentId', id: 'studentId', 'amount owed': 'amount', date: 'asOf', 'as of': 'asOf' };

// A small CSV reader: quotes, commas and line breaks inside quotes, and a leading byte-order mark (Excel adds one).
export function parseCsv(textIn) {
  const t = String(textIn || '').replace(/^﻿/, ''); const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < t.length; i++) { const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { row.push(cur); cur = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some((x) => x.trim() !== '')) rows.push(row); row = []; } else cur += ch; }
  row.push(cur); if (row.some((x) => x.trim() !== '')) rows.push(row); return rows;
}
const csvCell = (v) => { const s = String(v == null ? '' : v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export const toCsv = (rows) => '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
export function rowsFromCsv(textIn, cols) {
  const all = parseCsv(textIn); if (all.length < 2) return { rows: [], unknown: [], missing: cols.slice(0, 3) };
  const map = all[0].map((h) => { const k = String(h).trim(); const low = k.toLowerCase(); return cols.find((c) => c.toLowerCase() === low) || (ALIAS[low] && cols.includes(ALIAS[low]) ? ALIAS[low] : ''); });
  const unknown = all[0].filter((_, i) => !map[i] && String(all[0][i]).trim() && String(all[0][i]).trim().toLowerCase() !== 'problem'); const rows = all.slice(1).map((r) => { const o = {}; map.forEach((c, i) => { if (c) o[c] = (r[i] || '').trim(); }); return o; });
  return { rows, unknown, missing: cols.slice(0, 2).filter((c) => !map.includes(c)) };
}
function download(name, content) { const a = el('a', { href: URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' })), download: name }); document.body.append(a); a.click(); a.remove(); }

export function mountImport({ body, inst, call }) {
  const tenantId = inst.tenantId; const api = (n, d) => call(n, { tenantId, ...(d || {}) });
  const root = el('div', { class: 'importer' }); body.append(root);
  const S = { tab: 'students', rows: null, fileName: '', preview: null, done: null, rec: null, msg: '', bad: false, busy: false, importId: key(), hist: null, one: { mode: 'existing' }, vals: {}, unknown: [], mode: 'existing' };
  const note = (t, bad) => el('p', { role: 'status', 'aria-live': 'polite', style: 'min-height:1.2em;margin:.4rem 0;color:' + (bad ? '#b00020' : '#2e7d32') }, t);
  const guard = async (fn, ok) => { S.busy = true; draw(); try { const r = await fn(); S.msg = typeof r === 'string' ? r : ok || ''; S.bad = false; } catch (e) { S.msg = say(e); S.bad = true; } S.busy = false; draw(); };
  const field = (label, input) => el('label', { style: 'display:block;margin:.4rem 0' }, el('span', { style: 'display:block;font-size:.9em;opacity:.85' }, label), input);
  const card = (k, v, color) => el('div', { style: 'border:1px solid #8884;border-radius:10px;padding:.6rem .8rem;min-width:120px' }, el('div', { style: 'font-size:.85em;opacity:.8' }, k), el('div', { style: 'font-size:1.2em;font-weight:600' + (color ? ';color:' + color : '') }, v));
  const table = (heads, rows) => el('div', { style: 'overflow:auto' }, el('table', { style: 'border-collapse:collapse;width:100%;min-width:520px' }, el('thead', {}, el('tr', {}, heads.map((t) => el('th', { style: cell }, t)))), el('tbody', {}, rows.map((r) => el('tr', {}, r.map((c) => el('td', { style: cell }, c)))))));
  const cols = () => (S.tab === 'dues' ? DUES_COLS : STUDENT_COLS);
  const reset = () => { S.rows = null; S.fileName = ''; S.preview = null; S.done = null; S.rec = null; S.importId = key(); S.unknown = []; };
  const payload = () => ({ kind: S.tab === 'dues' ? 'dues' : 'students', mode: S.mode, rows: S.rows });
  const template = () => download(S.tab === 'dues' ? 'AZIZ-old-dues-template.csv' : 'AZIZ-student-import-template.csv', toCsv([cols(), SAMPLE[S.tab === 'dues' ? 'dues' : 'students']]));
  function load(text, name) { const r = rowsFromCsv(text, cols()); if (r.missing.length && r.rows.length === 0) { S.msg = 'This file has no rows, or its first line is not the heading row from the template.'; S.bad = true; return; }
    if (r.missing.length) { S.msg = 'The file is missing the column ' + r.missing.join(', ') + '. Download the template and copy your data into it.'; S.bad = true; return; }
    reset(); S.rows = r.rows; S.fileName = name; S.unknown = r.unknown; S.msg = r.rows.length + ' rows read. Press "Check the file" to see what will happen. Nothing is saved yet.'; S.bad = false; }

  function reportCsv(rows, onlyBad) {
    const src = S.rows || []; const head = [...cols(), 'problem']; const out = [head];
    for (const r of rows) { if (onlyBad && (r.status === 'ok' || r.status === 'imported')) continue; const o = src[r.n - 1] || {}; out.push([...cols().map((c) => o[c] || ''), (r.errors && r.errors.join(' ')) || r.reason || (r.dup ? 'Already exists: ' + r.dup.name + ' (' + r.dup.id + ')' : '')]); }
    return out;
  }
  const STAT = { ok: ['Will import', '#2e7d32'], duplicate: ['Already exists', '#8a5a00'], error: ['Fix this row', '#b00020'], imported: ['Imported', '#2e7d32'] };

  function summaryCards(s, done) {
    return el('div', { style: 'display:flex;gap:.7rem;flex-wrap:wrap;margin:.6rem 0' }, card('Rows in file', s.total), card(done ? 'Imported' : 'Ready', done ? s.imported : s.ok, '#2e7d32'), card('Already exist', s.duplicate, s.duplicate ? '#8a5a00' : ''), card('Need fixing', s.error + (s.failed || 0), s.error ? '#b00020' : ''),
      s.fileDuesPaise ? card('Old dues in file', rupees(s.fileDuesPaise)) : null, s.fileDuesPaise ? card(done ? 'Dues booked' : 'Dues to book', rupees(done ? s.importedDuesPaise : s.acceptedDuesPaise)) : null, s.notImportedDuesPaise ? card('Dues left out', rupees(s.notImportedDuesPaise), '#b00020') : null);
  }
  function rowsTable(rows, done) {
    return table(['Row', 'Name', 'Class', 'Result', 'Old dues', 'Why'], rows.slice(0, 300).map((r) => { const st = STAT[r.status] || [r.status, '']; return [r.n, r.name, r.className, el('span', { style: 'color:' + st[1] + ';font-weight:600' }, st[0]), r.duesPaise || r.expectedPaise ? rupees(done ? r.bookedPaise : r.duesPaise) + (r.duesSession ? ' · ' + r.duesSession : '') : '', (r.errors && r.errors.join(' ')) || r.reason || (r.dup ? 'Same as ' + r.dup.name + ' (' + r.dup.id + ')' : '')]; }));
  }

  function importer() {
    const file = el('input', { type: 'file', accept: '.csv,text/csv', 'aria-label': 'Choose the CSV file' }); file.addEventListener('change', async () => { const f = file.files[0]; if (!f) return; load(await f.text(), f.name); draw(); });
    const paste = el('textarea', { rows: '4', placeholder: 'Or paste rows copied from Excel here (include the heading row)', style: 'width:100%;max-width:640px' });
    const modeSel = S.tab === 'students' ? el('select', { 'aria-label': 'Registration mode' }, [['existing', 'Existing students (already studying; keep their joining date)'], ['new', 'New students (joining today)']].map(([v, t]) => el('option', { value: v, ...(v === S.mode ? { selected: 'selected' } : {}) }, t))) : null;
    if (modeSel) modeSel.addEventListener('change', () => { S.mode = modeSel.value; S.preview = null; });
    return el('div', {}, el('p', { style: 'opacity:.85;max-width:680px' }, S.tab === 'dues' ? 'For students who are already in the system. Match each row by the student ID, or by name plus guardian phone. Each dues row needs the session it belongs to and the balance date.' : 'Fill the template (open it in Excel, then Save As CSV). Old dues go in the same row with their session and balance date. Identical names alone are not treated as duplicates: the same name with the same guardian phone is.'),
      el('div', { style: 'display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0' }, el('button', { type: 'button', onclick: template }, 'Download the template'), file), modeSel ? field('Registration mode', modeSel) : null, paste,
      el('div', { style: 'margin:.4rem 0' }, el('button', { type: 'button', onclick: () => { if (!paste.value.trim()) { S.msg = 'Paste some rows first.'; S.bad = true; draw(); return; } const tsv = paste.value.includes('\t') ? paste.value.split(/\r?\n/).map((l) => l.split('\t').map(csvCell).join(',')).join('\n') : paste.value; load(tsv, 'pasted rows'); draw(); } }, 'Use pasted rows')),
      S.unknown.length ? el('p', { style: 'color:#8a5a00' }, 'These columns were not recognised and are ignored: ' + S.unknown.join(', ')) : null,
      S.rows ? el('div', { style: 'margin:.6rem 0' }, el('b', {}, S.fileName + ': ' + S.rows.length + ' rows'), ' ', el('button', { type: 'button', class: 'gold', disabled: S.busy, onclick: () => guard(async () => { S.preview = await api('tuitionImportPreview', payload()); S.done = null; return 'Checked. Nothing is saved yet. Read the table, fix any red rows in your file if you want them in, then import.'; }) }, 'Check the file')) : null,
      S.preview ? previewBlock() : null, S.done ? doneBlock() : null);
  }
  function previewBlock() {
    const p = S.preview, s = p.summary; return el('div', {}, el('h3', {}, 'What will happen'), summaryCards(s, false), rowsTable(p.rows, false),
      el('div', { style: 'display:flex;gap:.5rem;flex-wrap:wrap;margin:.8rem 0' }, el('button', { type: 'button', class: 'gold', disabled: S.busy || !s.ok, onclick: () => guard(async () => { S.done = await api('tuitionImportCommit', { ...payload(), importId: S.importId }); S.preview = null; return S.done.duplicate ? 'This file was already imported. Nothing was added twice.' : 'Imported ' + S.done.summary.imported + ' row(s).'; }) }, s.ok ? 'Import the ' + s.ok + ' good row(s)' : 'Nothing to import'),
        (s.error || s.duplicate) ? el('button', { type: 'button', onclick: () => download('AZIZ-rows-to-fix.csv', toCsv(reportCsv(p.rows, true))) }, 'Download the rows that need fixing') : null));
  }
  function doneBlock() {
    const d = S.done, s = d.summary; return el('div', {}, el('h3', {}, 'Import summary'), summaryCards(s, true), rowsTable(d.rows, true),
      el('div', { style: 'display:flex;gap:.5rem;flex-wrap:wrap;margin:.8rem 0' }, d.rows.some((r) => r.status !== 'imported') ? el('button', { type: 'button', onclick: () => download('AZIZ-import-errors.csv', toCsv(reportCsv(d.rows, true))) }, 'Download the error report (fix and upload again)') : null,
        s.fileDuesPaise ? el('button', { type: 'button', class: 'gold', onclick: () => guard(async () => { S.rec = await api('tuitionImportReconcile', { importId: d.importId }); return ''; }) }, 'Check the dues add up') : null, el('button', { type: 'button', onclick: () => { reset(); draw(); } }, 'Import another file')),
      S.rec ? recBlock(S.rec) : null);
  }
  function recBlock(r) {
    return el('div', { style: 'border:1px solid ' + (r.balanced ? '#2e7d32' : '#b00020') + ';border-radius:10px;padding:.8rem 1rem;margin:.6rem 0' }, el('b', {}, r.balanced ? 'The dues add up.' : 'The dues do not add up. See the lines below.'),
      table(['Total', 'Amount'], [['Old dues in your file', rupees(r.fileDuesPaise)], ['Accepted rows (expected to be booked)', rupees(r.acceptedDuesPaise)], ['Left out (error or duplicate rows)', rupees(r.rejectedDuesPaise)], ['Actually booked in the system now', rupees(r.bookedPaise)], ['Difference (expected minus booked)', rupees(r.differencePaise)]]),
      r.mismatches ? table(['Row', 'Student', 'In file', 'Booked now'], r.lines.filter((x) => !x.match).map((x) => [x.n, x.name, rupees(x.expectedPaise), rupees(x.bookedPaise)])) : null, el('button', { type: 'button', onclick: () => download('AZIZ-reconciliation.csv', toCsv([['Row', 'Student', 'In file', 'Booked now', 'Balance now', 'Match'], ...r.lines.map((x) => [x.n, x.name, x.expectedPaise / 100, x.bookedPaise / 100, x.balancePaise / 100, x.match ? 'yes' : 'NO'])])) }, 'Download the reconciliation'));
  }

  function one() {
    const f = {}; const inp = (name, label, attrs) => { const i = el('input', { maxlength: '80', ...(attrs || {}) }); if (S.vals[name] != null) i.value = S.vals[name]; i.addEventListener('input', () => { S.vals[name] = i.value; }); f[name] = i; return field(label, i); };
    const existing = S.one.mode === 'existing'; const mode = el('select', { 'aria-label': 'Registration mode' }, [['existing', 'Existing student (already studying)'], ['new', 'New student (joins today)']].map(([v, t]) => el('option', { value: v, ...(v === S.one.mode ? { selected: 'selected' } : {}) }, t))); mode.addEventListener('change', () => { S.one.mode = mode.value; draw(); });
    const run = () => { const row = {}; for (const [k, i] of Object.entries(f)) row[k] = i.value; S.mode = S.one.mode; S.rows = [row]; S.importId = key(); guard(async () => { S.preview = await api('tuitionImportPreview', payload()); S.done = null; return 'Checked. Press the green button below to save.'; }); };
    return el('div', {}, el('p', { style: 'opacity:.85;max-width:640px' }, 'Add one student. An existing student keeps their original joining date, is not charged an admission fee, and is billed from this month. Add any old dues with their session and date.'), field('Registration mode', mode),
      inp('name', 'Student name'), inp('className', 'Class'), inp('guardianName', 'Guardian name'), inp('guardianMobile', 'Guardian mobile', { inputmode: 'tel' }), existing ? inp('joiningDate', 'Original joining date (like 15-06-2024)') : null, inp('monthlyFee', 'Monthly fee (₹)', { inputmode: 'decimal' }), inp('dueDay', 'Fee due day (1 to 31)', { value: '1' }), inp('batchName', 'Batch name (optional)'),
      inp('previousDues', 'Old dues (₹, optional)', { inputmode: 'decimal' }), inp('duesSession', 'Session of the old dues (like 2026)'), inp('duesAsOf', 'Balance date of the old dues (like 31-03-2026)'),
      el('button', { type: 'button', class: 'gold', onclick: run }, 'Check this student'), S.preview && S.rows && S.rows.length === 1 ? previewBlock() : null, S.done && S.rows && S.rows.length === 1 ? doneBlock() : null);
  }

  function history() {
    if (!S.hist) { api('tuitionImportList').then((r) => { S.hist = r.items; draw(); }).catch((e) => { S.msg = say(e); S.bad = true; S.hist = []; draw(); }); return el('p', {}, 'Loading…'); }
    return S.hist.length ? table(['Date', 'Kind', 'Rows', 'Imported', 'Left out', 'Dues booked', ''], S.hist.map((h) => [h.date, h.kind === 'dues' ? 'Old dues' : 'Students', h.total, h.imported, h.total - h.imported, h.fileDuesPaise ? rupees(h.importedDuesPaise) : '', el('button', { type: 'button', onclick: () => guard(async () => { S.rec = await api('tuitionImportReconcile', { importId: h.id }); S.tab = 'history'; return ''; }) }, 'Reconcile')])) : el('p', { style: 'opacity:.75' }, 'No imports yet.');
  }

  const TABS = [['students', 'Import students'], ['dues', 'Import old dues'], ['one', 'Add one student'], ['history', 'Past imports']];
  function draw() {
    const kids = [el('h2', {}, 'Import'), S.busy ? el('p', {}, 'Please wait…') : null, note(S.msg, S.bad),
      el('div', { role: 'tablist', style: 'display:flex;gap:.3rem;flex-wrap:wrap;margin:.6rem 0' }, TABS.map(([k, t]) => el('button', { type: 'button', role: 'tab', 'aria-selected': String(S.tab === k), class: S.tab === k ? 'gold' : '', onclick: () => { if (S.tab !== k) { S.tab = k; reset(); S.hist = null; S.msg = ''; draw(); } } }, t)))];
    kids.push(S.tab === 'one' ? one() : S.tab === 'history' ? el('div', {}, history(), S.rec ? recBlock(S.rec) : null) : importer());
    root.replaceChildren(...kids.filter(Boolean));
  }
  draw();
}
