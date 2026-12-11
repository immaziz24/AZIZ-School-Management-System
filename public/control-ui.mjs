// Control Centre for tuition and coaching owners: money health check, audit log, teacher permissions, optional-feature status.
// Plain words, loading and error states on every part, big tap targets, tables scroll sideways on a phone. Nothing here changes a rupee.
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v); }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
};
const say = (e) => String((e && (e.message || (e.details && e.details.message))) || 'Something went wrong. Please try again.').replace(/^functions\//, '');
const CSS = `.c10 button,.c10 select,.c10 input{min-height:44px;font:inherit}.c10 button:focus-visible,.c10 select:focus-visible,.c10 input:focus-visible,.c10 a:focus-visible{outline:3px solid #1565c0;outline-offset:2px}
.c10 .c10card{border:1px solid #8886;border-radius:10px;padding:.9rem;margin:0 0 1rem}.c10 .c10scroll{overflow-x:auto;-webkit-overflow-scrolling:touch}.c10 table{border-collapse:collapse;min-width:520px;width:100%}
.c10 th,.c10 td{padding:.4rem .55rem;border-bottom:1px solid #8883;text-align:left;vertical-align:top}.c10 .c10row{display:flex;gap:.6rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}
.c10 .c10err{color:#b00020}.c10 .c10ok{color:#2e7d32}.c10 .c10warn{color:#9a6a00}.c10 .c10muted{opacity:.75}
@media (max-width:640px){.c10 .c10row>*{flex:1 1 100%}.c10 .c10card{padding:.7rem}}`;
const csvCell = (v) => { const s = String(v == null ? '' : v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
function download(name, rows) { const a = el('a', { href: URL.createObjectURL(new Blob(['﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' })), download: name }); document.body.append(a); a.click(); a.remove(); }
const when = (ms) => { if (!ms) return ''; const d = new Date(ms + 19800000); return d.toISOString().slice(8, 10) + '-' + d.toISOString().slice(5, 7) + '-' + d.toISOString().slice(0, 4) + ' ' + d.toISOString().slice(11, 16); };
const CATNAME = { money: 'Money', students: 'Students', access: 'Access and permissions', messages: 'Messages', other: 'Other' };
const wrap = (t) => el('div', { class: 'c10scroll' }, t);

export function mountControl({ body, inst, call }) {
  const root = el('div', { class: 'c10' }); root.append(el('style', {}, CSS)); body.replaceChildren(root);
  root.append(el('h2', {}, 'Control Centre'), el('p', { class: 'c10muted' }, 'Check your records, see who did what, and decide what your teachers can do.'));
  const busy = (box, msg) => box.replaceChildren(el('p', { role: 'status', class: 'c10muted' }, msg || 'Loading…'));
  const fail = (box, e, retry) => box.replaceChildren(el('p', { class: 'c10err', role: 'alert' }, say(e)), retry ? el('button', { type: 'button', onclick: retry }, 'Try again') : null);

  // 099 money health check
  const hBox = el('div', { 'aria-live': 'polite' }); let last = null;
  async function runCheck() {
    busy(hBox, 'Checking your fee records…');
    try {
      const r = await call('tuitionIntegrityCheck', {}); last = r;
      hBox.replaceChildren(el('p', { class: r.ok ? 'c10ok' : (r.counts.error ? 'c10err' : 'c10warn'), role: 'status' }, r.ok ? 'All good. ' + r.checked.charges + ' fees and ' + r.checked.payments + ' payments checked, nothing wrong found.' : r.counts.error + ' problem(s) and ' + r.counts.warning + ' warning(s) found in ' + r.checked.charges + ' fees and ' + r.checked.payments + ' payments.'), el('p', { class: 'c10muted' }, r.note),
        r.issues.length ? wrap(el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'Level'), el('th', {}, 'What is wrong'), el('th', {}, 'Student'))), el('tbody', {}, r.issues.map((i) => el('tr', {}, el('td', { class: i.severity === 'error' ? 'c10err' : 'c10warn' }, i.severity === 'error' ? 'Problem' : 'Warning'), el('td', {}, i.message), el('td', {}, i.studentId || '')))))) : null,
        r.issues.length ? el('button', { type: 'button', onclick: () => download('money-check.csv', [['Level', 'Code', 'Message', 'Student', 'Fee', 'Payment'], ...last.issues.map((i) => [i.severity, i.code, i.message, i.studentId || '', i.chargeId || '', i.paymentId || ''])]) }, 'Download as CSV') : null);
    } catch (e) { fail(hBox, e, runCheck); }
  }
  root.append(el('section', { class: 'c10card', 'aria-labelledby': 'c10h' }, el('h3', { id: 'c10h' }, 'Money health check'), el('p', {}, 'Looks for fees that do not add up, receipts that do not match, and records that point to nothing. It only reads, it never changes anything.'), el('button', { type: 'button', onclick: runCheck }, 'Run the check'), hBox));

  // 097 audit log
  const cat = el('select', { 'aria-label': 'Kind of action' }, el('option', { value: 'all' }, 'Everything'), ...Object.entries(CATNAME).map(([k, v]) => el('option', { value: k }, v)));
  const sens = el('input', { type: 'checkbox', id: 'c10s' }); const aBox = el('div', { 'aria-live': 'polite' }); let rows = [];
  async function loadAudit() {
    busy(aBox);
    try {
      const r = await call('tuitionAuditList', { category: cat.value, sensitiveOnly: sens.checked }); rows = r.rows;
      aBox.replaceChildren(el('p', { class: 'c10muted' }, r.note), rows.length ? wrap(el('table', {}, el('thead', {}, el('tr', {}, ['When', 'Kind', 'What', 'Student', 'Note'].map((h) => el('th', {}, h)))), el('tbody', {}, rows.map((x) => el('tr', {}, el('td', {}, when(x.at)), el('td', {}, CATNAME[x.category] || x.category), el('td', {}, (x.sensitive ? '⚠ ' : '') + x.action), el('td', {}, x.studentId), el('td', {}, x.detail)))))) : el('p', {}, 'Nothing recorded for this choice.'),
        rows.length ? el('button', { type: 'button', onclick: () => download('audit-log.csv', [['When', 'Kind', 'Action', 'Sensitive', 'Student', 'Note'], ...rows.map((x) => [when(x.at), x.category, x.action, x.sensitive ? 'yes' : '', x.studentId, x.detail])]) }, 'Download as CSV') : null);
    } catch (e) { fail(aBox, e, loadAudit); }
  }
  root.append(el('section', { class: 'c10card', 'aria-labelledby': 'c10a' }, el('h3', { id: 'c10a' }, 'Audit log'), el('div', { class: 'c10row' }, cat, el('label', {}, sens, ' Only sensitive actions (refunds, waivers, exits, imports, permission changes)'), el('button', { type: 'button', onclick: loadAudit }, 'Show')), aBox));

  // 095 permissions + 093 feature status
  const pBox = el('div', { 'aria-live': 'polite' });
  async function loadPerms() {
    busy(pBox);
    try {
      const r = await call('tuitionPermsGet', {});
      const teach = r.mode !== 'coaching' ? el('p', {}, 'In a tuition account you teach your own students yourself, so you control everything. Teacher permissions apply to coaching institutions.')
        : !r.teachers.length ? el('p', {}, 'No teachers added yet.')
        : el('div', {}, r.teachers.map((t) => { const boxes = Object.entries(r.keys).map(([k, label]) => { const c = el('input', { type: 'checkbox', id: 'p-' + t.id + k }); c.checked = t.permissions[k] !== false; return { k, c, label }; }); const msg = el('span', { role: 'status', class: 'c10muted' });
          return el('div', { class: 'c10card' }, el('b', {}, t.name), el('p', { class: 'c10muted' }, 'A teacher only ever sees students in the batches assigned to them. Fees and private notes stay owner-only.'), boxes.map((b) => el('div', { class: 'c10row' }, el('label', { for: b.c.id }, b.c, ' ' + b.label))),
            el('button', { type: 'button', onclick: async (ev) => { ev.target.disabled = true; msg.textContent = 'Saving…'; try { const permissions = {}; boxes.forEach((b) => { permissions[b.k] = b.c.checked; }); await call('tuitionPermsSave', { teacherId: t.id, permissions }); msg.textContent = 'Saved.'; } catch (e) { msg.textContent = say(e); } ev.target.disabled = false; } }, 'Save'), ' ', msg); }));
      pBox.replaceChildren(teach, el('h4', {}, 'Optional features'), el('p', { class: 'c10muted' }, 'The Super Admin can switch these on or off for your institution.'), el('ul', {}, r.features.map((f) => el('li', {}, f.label + ': ' + (f.on ? 'On' : 'Off')))), el('h4', {}, 'Always on, never switched off'), el('p', {}, r.essentials.join(', ') + '.'));
    } catch (e) { fail(pBox, e, loadPerms); }
  }
  root.append(el('section', { class: 'c10card', 'aria-labelledby': 'c10p' }, el('h3', { id: 'c10p' }, 'Teacher permissions and features'), pBox));
  loadPerms();
}
