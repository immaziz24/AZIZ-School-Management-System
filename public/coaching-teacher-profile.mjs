// Batch 100: a coaching owner opens a teacher's full profile, the same way a school owner does (People > Teacher profiles).
// Tabs: Overview, Classes and batches, Timetable, Payroll (payslips: Download or Print), Added by this centre.
// Download PDF saves the whole profile straight to Downloads with its name set ("Arjun Prasad Singh - Teacher profile - <centre>.pdf").
// Everything comes from calls the owner already has: the teacher list row, coachingSessionList and coachingSalaryLedger.
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v == null || v === false) continue; if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat()) if (c != null && c !== false && c !== '') n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const mLabel = (m) => { const x = /^(\d{4})-(\d{2})$/.exec(String(m || '')); return x ? MONTHS[Number(x[2]) - 1] + ' ' + x[1] : String(m || ''); };
const dmy = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s)) ? String(s).split('-').reverse().join('-') : String(s || ''));
const rs = (paise) => '₹' + Math.round((Number(paise) || 0) / 100).toLocaleString('en-IN');
const safe = (t) => String(t || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
const say = (e) => String((e && e.message) || 'Something went wrong. Please try again.').replace(/^functions\//, '');

const CSS = '.ctp-veil{position:fixed;inset:0;z-index:80;background:rgba(3,6,14,.78);display:grid;place-items:center;padding:16px}'
  + '.ctp-pop{width:min(1100px,100%);max-height:92vh;overflow:auto;background:#0F1626;border:1px solid rgba(216,180,95,.5);border-radius:20px;padding:1.2rem 1.4rem;box-shadow:0 30px 80px rgba(0,0,0,.6);color:#F4F0E6}'
  + '.ctp-bar{display:flex;gap:.5rem;flex-wrap:wrap;justify-content:space-between;align-items:center}.ctp-bar span{display:inline-flex;gap:.5rem;flex-wrap:wrap}.ctp-pop button{width:auto;margin:0}'
  + '.ctp-head{display:flex;gap:1.1rem;align-items:center;flex-wrap:wrap;padding:1rem;border:1px solid #2a3556;border-radius:18px;background:#0e1730;margin:.8rem 0 1rem}.ctp-head h3{margin:0;font:600 1.5rem Georgia,serif}'
  + '.ctp-av{width:84px;height:84px;border-radius:50%;display:grid;place-items:center;background:radial-gradient(circle at 30% 30%,#f2d89a,#b8893a);color:#1a1306;font:700 2rem Georgia,serif;overflow:hidden;flex:none}.ctp-av img{width:100%;height:100%;object-fit:cover}'
  + '.ctp-chips{display:flex;gap:.4rem;flex-wrap:wrap;margin-top:.45rem}.ctp-chip{font-size:.8rem;padding:.2rem .6rem;border-radius:99px;border:1px solid #6b7690;color:#c9d1e3}.ctp-chip.ok{border-color:#3fbf7f;color:#7ee0ad}.ctp-chip.warn{border-color:#d4a03a;color:#f0c76a}.ctp-chip.off{border-color:#c05555;color:#f1a3a3}'
  + '.ctp-tabs{display:flex;gap:.5rem;flex-wrap:wrap;margin:.2rem 0 1rem}.ctp-tabs button{border-radius:99px;padding:.55rem 1rem}.ctp-tabs button.on{background:linear-gradient(135deg,#e9c977,#b98d3c)!important;color:#15110a!important;border-color:transparent}'
  + '.ctp-kv{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:.6rem}.ctp-kv div{padding:.7rem .9rem;border:1px solid #2a3556;border-radius:12px;background:#0f1729}.ctp-kv b{display:block;color:#C6A45D;font-size:.72rem;letter-spacing:.1em;text-transform:uppercase;margin-bottom:.2rem;font-weight:600}'
  + '.ctp-sec h4{margin:.8rem 0 .5rem;font:600 1.05rem Georgia,serif;color:#EACB80}.ctp-sec h4.ctp-ph{display:none}.ctp-empty{color:#9ca7c0}.ctp-st{width:100%;border-collapse:collapse}.ctp-st th{text-align:left;color:#C6A45D;font-weight:600;padding:.6rem;border-bottom:1px solid #2A3550}.ctp-st td{padding:.6rem;border-bottom:1px solid #1d2638}'
  + '.ctp-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:.7rem;margin:.2rem 0 1rem}.ctp-cards div{padding:.9rem 1rem;border:1px solid #2A3550;border-radius:14px;background:#111a2e;display:flex;flex-direction:column;gap:.15rem}.ctp-cards div.hero{background:linear-gradient(135deg,#1a2442,#2a2414);border-color:rgba(216,180,95,.55)}'
  + '.ctp-cards span{color:#C6A45D;font-size:.72rem;letter-spacing:.12em;text-transform:uppercase}.ctp-cards b{font-size:1.45rem;font-variant-numeric:tabular-nums}.ctp-cards .hero b{color:#EACB80;font-size:1.7rem}.ctp-cards b.warn{color:#f0c76a}.ctp-cards small{color:#9ca7c0}'
  + '.ctp-pbar{display:flex;justify-content:space-between;align-items:center;gap:.6rem;flex-wrap:wrap;margin:.2rem 0 .3rem}.ctp-btns{display:inline-flex;gap:.45rem;flex-wrap:wrap}'
  + '.ctp-slip{display:grid;grid-template-columns:minmax(120px,1fr) 2.2fr minmax(110px,.9fr) auto;gap:.8rem;align-items:center;padding:.75rem 1rem;border:1px solid #2A3550;border-radius:12px;background:#0f1729;margin-bottom:.55rem}'
  + '.ctp-slip .m b{display:block;margin-bottom:.25rem}.ctp-slip .f{display:flex;gap:1.1rem;flex-wrap:wrap;color:#9ca7c0;font-size:.85rem}.ctp-slip .f b{display:block;color:#F4F0E6;font-weight:500}.ctp-slip .n span{display:block;color:#9ca7c0;font-size:.75rem}.ctp-slip .n b{color:#EACB80;font-size:1.15rem}'
  + '@media(max-width:640px){.ctp-slip{grid-template-columns:1fr 1fr}.ctp-slip .f{grid-column:1/-1;order:3}}'
  + '@media print{body.ctp-printing>*:not(.ctp-veil){display:none!important}body.ctp-printing .ctp-veil{position:static;background:none;padding:0;display:block}body.ctp-printing .ctp-pop{max-height:none;overflow:visible;border:0;box-shadow:none;background:#fff!important;color:#000!important;width:100%;padding:0}'
  + 'body.ctp-printing .ctp-pop *{color:#000!important;background:#fff!important;border-color:#999!important;-webkit-text-fill-color:#000!important;box-shadow:none!important}body.ctp-printing .ctp-bar,body.ctp-printing .ctp-tabs,body.ctp-printing .ctp-pop button{display:none!important}'
  + 'body.ctp-printall .ctp-sec{display:block!important}body.ctp-printall .ctp-sec h4.ctp-ph{display:block!important}body.ctp-printing .ctp-printhead{display:block!important;font:700 18px Georgia,serif;margin:0 0 8px}}';

// t: one row of coachingTeacherList. api(name, data): the centre's callable. centre: the centre's name. photo(): a data URL or ''.
export function openCoachingTeacherProfile({ t, api, centre = '', photo, logo, onEdit }) {
  if (!document.getElementById('ctp-style')) document.head.append(el('style', { id: 'ctp-style' }, CSS));
  const opener = document.activeElement; const fileName = safe((t.name || 'Teacher') + ' - Teacher profile' + (centre ? ' - ' + centre : ''));
  const close = () => { veil.remove(); document.removeEventListener('keydown', esc); try { opener && opener.focus(); } catch { /* gone */ } };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  const pop = el('div', { class: 'ctp-pop', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Teacher profile of ' + (t.name || 'teacher') });
  const veil = el('div', { class: 'ctp-veil', onclick: (e) => { if (e.target === veil) close(); } }, pop);
  document.body.append(veil); document.addEventListener('keydown', esc);

  const m = t.main || {}; const main = (k, v) => (m[k] !== undefined && m[k] !== '' && m[k] !== null ? m[k] : v);
  const qual = [t.highestQualification ? t.highestQualification + (t.qualificationSubject ? ' in ' + t.qualificationSubject : '') : '', t.bed ? 'B.Ed' : '', t.deled ? 'D.El.Ed' : '', t.med ? 'M.Ed' : '', t.tet ? 'TET' : '', t.otherQualifications].filter(Boolean).join(', ');
  const kv = (pairs) => el('div', { class: 'ctp-kv' }, ...pairs.filter(([, v]) => v !== '' && v != null && !(Array.isArray(v) && !v.length)).map(([k, v]) => el('div', {}, el('b', {}, k), Array.isArray(v) ? v.join(', ') : String(v))));
  const table = (head, rows, empty) => (rows.length ? el('table', { class: 'ctp-st' }, el('thead', {}, el('tr', {}, ...head.map((x) => el('th', {}, x)))), el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((c) => el('td', {}, c == null ? '' : c))))))
    : el('p', { class: 'ctp-empty' }, empty));
  const status = t.status === 'inactive' ? ['Switched off', 'off'] : ['Active', 'ok'];
  const av = el('span', { class: 'ctp-av' }, (t.name || '?').trim()[0].toUpperCase());
  if (t.hasPhoto && photo) photo().then((src) => { if (src) av.replaceChildren(el('img', { src, alt: '' })); }).catch(() => {});
  const head = el('div', { class: 'ctp-head' }, av, el('div', {}, el('h3', {}, t.name || 'Teacher'),
    el('div', { style: 'color:#9ca7c0' }, ['Teacher', t.auid, (t.subjects || []).join(', ')].filter(Boolean).join(' · ')),
    el('div', { class: 'ctp-chips' }, el('span', { class: 'ctp-chip ' + status[1] }, status[0]), t.auid ? el('span', { class: 'ctp-chip' + (m.verified ? ' ok' : '') }, m.verified ? '✓ Verified by AZIZ' : 'AZIZ ID ' + t.auid) : el('span', { class: 'ctp-chip warn' }, 'Not linked to an AZIZ ID'),
      t.joiningDate ? el('span', { class: 'ctp-chip' }, 'Joined ' + dmy(t.joiningDate)) : null)));

  const parts = [
    ['overview', 'Overview', () => kv([['Name', t.name], ['AZIZ ID', t.auid || 'Not linked'], ['Email', t.email], ['Mobile', t.mobile], ['Qualification', qual], ['Subjects', t.subjects], ['Experience (years)', main('experienceYears', t.experienceYears)], ['Address', t.address], ['Joined on', dmy(t.joiningDate)], ['Status', status[0]]])],
    ['classes', 'Classes and batches', () => el('div', {}, kv([['Classes', t.classes], ['Subjects', t.subjects]]), el('h4', {}, 'Batches'),
      table(['Batch'], (t.batches || []).map((b) => [b.name]), 'Not assigned to a batch yet. Use Assign to batches.'))],
    ['timetable', 'Timetable', () => { const box = el('div', {}, el('p', { class: 'ctp-empty' }, 'Loading the timetable.'));
      api('coachingSessionList', {}).then((r) => { const mine = (r.items || []).filter((x) => x.teacherId === t.id);
        box.replaceChildren(table(['Day', 'Time', 'Batch', 'Subject'], mine.map((x) => [x.weekday, [x.startTime, x.endTime].filter(Boolean).join(' – '), x.batchName, x.subject || '']), 'No classes in the timetable for this teacher yet.')); })
        .catch((e) => box.replaceChildren(el('p', { class: 'ctp-empty' }, say(e)))); return box; }],
    ['payroll', 'Payroll', () => payroll()],
    ['added', 'Added by this centre', () => el('div', {}, el('p', { class: 'ctp-empty' }, 'Details your centre added. Only your centre and the teacher (inside your centre) see them; they never go to the teacher\'s main AZIZ profile.'),
      (t.extra || []).length || t.notes ? kv([...(t.notes ? [['Notes', t.notes]] : []), ...(t.extra || []).map((x) => [x.label, x.value])]) : el('p', { class: 'ctp-empty' }, 'Nothing added yet.'),
      onEdit ? el('p', {}, el('button', { type: 'button', onclick: () => { close(); onEdit(t); } }, t.linked ? 'View / add details' : 'Edit details')) : null)],
  ];

  function payroll() {
    const box = el('div', {}, el('p', { class: 'ctp-empty' }, 'Loading salary.'));
    api('coachingSalaryLedger', { teacherId: t.id }).then((L) => {
      const dues = (L.dues || []).filter((x) => x.amountPaise || x.basePaise);
      if (!dues.length) { box.replaceChildren(el('p', { class: 'ctp-empty' }, 'No salary has been set for this teacher yet. Set it in Fees & Finance > Salaries.')); return; }
      const paidOnOf = (c) => (L.payments || []).filter((p) => p.status === 'posted' && (p.cycles || []).includes(c)).map((p) => p.paidOn).sort().pop() || '';
      const year = String(new Date().getFullYear()); const due = dues.filter((x) => x.balancePaise > 0); const last = dues[0];
      const msg = el('p', { class: 'ctp-empty', role: 'status', style: 'margin:.4rem 0' });
      const args = (ps, list) => ({ org: { name: centre || 'Coaching centre', kind: 'Coaching centre', logo: L.centreLogo || '' }, person: { name: t.name, role: 'Teacher', id: t.auid || '' }, slips: list.map((x) => ps.coachingSlip({ ...x, lastPaidOn: paidOnOf(x.cycle) })) });
      const dl = (list, btn) => { const lb = btn.textContent; btn.disabled = true; btn.textContent = 'Preparing…'; import('./payslip.mjs?v=ps3').then((ps) => ps.downloadPayslips(args(ps, list)))
        .then((n) => { msg.textContent = n ? 'Saved to your Downloads as "' + n + '".' : ''; }).catch((e) => { msg.textContent = say(e); }).finally(() => { btn.disabled = false; btn.textContent = lb; }); };
      const pr = (list) => import('./payslip.mjs?v=ps3').then((ps) => { const n = ps.printPayslips(args(ps, list)); msg.textContent = n ? 'In the print window set Destination to "Save as PDF" (not Microsoft Print to PDF): the name "' + n + '" then fills itself. Or use Download.' : ''; }).catch((e) => { msg.textContent = say(e); });
      const chip = (x) => el('span', { class: 'ctp-chip ' + (x.balancePaise ? 'warn' : 'ok') }, x.balancePaise ? (x.paidPaise ? 'Part paid' : 'Pending') : 'Paid' + (paidOnOf(x.cycle) ? ' ' + dmy(paidOnOf(x.cycle)) : ''));
      box.replaceChildren(
        el('div', { class: 'ctp-cards' },
          el('div', { class: 'hero' }, el('span', {}, 'Latest net pay'), el('b', {}, rs(last.amountPaise)), el('small', {}, mLabel(last.cycle) + ' · ' + (last.balancePaise ? 'Pending' : 'Paid'))),
          el('div', {}, el('span', {}, 'Paid in ' + year), el('b', {}, rs(dues.filter((x) => paidOnOf(x.cycle).startsWith(year)).reduce((a, x) => a + x.paidPaise, 0))), el('small', {}, dues.filter((x) => !x.balancePaise).length + ' month(s) paid in all')),
          el('div', {}, el('span', {}, 'Pending'), el('b', { class: due.length ? 'warn' : '' }, due.length ? rs(due.reduce((a, x) => a + x.balancePaise, 0)) : 'Nothing'), el('small', {}, due.length ? due.length + ' month(s) not fully paid' : 'All months paid')),
          el('div', {}, el('span', {}, 'Monthly salary'), el('b', {}, rs((L.teacher || {}).salaryPaise || last.basePaise)), el('small', {}, 'Bonus and deductions are per month'))),
        el('div', { class: 'ctp-pbar' }, el('h4', { style: 'margin:0' }, 'Payslips'), el('span', { class: 'ctp-btns' },
          el('button', { type: 'button', class: 'gold', onclick: (e) => dl(dues, e.currentTarget) }, '⬇ Download all payslips (' + dues.length + ')'), el('button', { type: 'button', onclick: () => pr(dues) }, '🖨 Print all'))), msg,
        ...dues.map((x) => el('div', { class: 'ctp-slip' }, el('div', { class: 'm' }, el('b', {}, mLabel(x.cycle)), chip(x)),
          el('div', { class: 'f' }, el('span', {}, 'Salary', el('b', {}, rs(x.basePaise))), el('span', {}, 'Bonus', el('b', {}, '+' + rs(x.bonusPaise))), el('span', {}, 'Deduction', el('b', {}, '−' + rs(x.deductionPaise)))),
          el('div', { class: 'n' }, el('span', {}, 'Net pay'), el('b', {}, rs(x.amountPaise))),
          el('span', { class: 'ctp-btns' }, el('button', { type: 'button', 'aria-label': 'Download the payslip for ' + mLabel(x.cycle), onclick: (e) => dl([x], e.currentTarget) }, '⬇ Download'),
            el('button', { type: 'button', 'aria-label': 'Print the payslip for ' + mLabel(x.cycle), onclick: () => pr([x]) }, '🖨 Print')))));
    }).catch((e) => box.replaceChildren(el('p', { class: 'ctp-empty' }, say(e))));
    return box;
  }

  let cur = 'overview'; const bar = el('div', { class: 'ctp-tabs', role: 'tablist' }); const body = el('div', {});
  const secs = parts.map(([k, l, fn]) => [k, el('section', { class: 'ctp-sec ph-sec', 'data-k': k }, el('h4', { class: 'ctp-ph ph-noprint', style: 'display:none' }, l), fn())]);
  body.append(...secs.map(([, s]) => s));
  const draw = () => { bar.replaceChildren(...parts.map(([k, l]) => el('button', { type: 'button', role: 'tab', class: k === cur ? 'on' : '', 'aria-selected': String(k === cur), onclick: () => { cur = k; draw(); } }, l)));
    for (const [k, s] of secs) s.style.display = k === cur ? '' : 'none'; };
  draw();
  const printHead = el('p', { class: 'ctp-printhead print-only', style: 'display:none' }, [centre, 'Teacher profile', new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })].filter(Boolean).join(' - '));
  const printNow = (all) => { const before = document.title; document.title = fileName; document.body.classList.add('ctp-printing'); if (all) document.body.classList.add('ctp-printall');
    const done = () => { document.title = before; document.body.classList.remove('ctp-printing', 'ctp-printall'); removeEventListener('afterprint', done); }; addEventListener('afterprint', done); window.print(); setTimeout(done, 1500); };
  const saveNow = (btn) => { const lb = btn.textContent; btn.disabled = true; btn.textContent = 'Preparing…';
    import('./pdf-save.mjs?v=pd2').then((x) => x.elementToPdf(pop, fileName, { all: true })).catch((e) => window.alert(say(e))).finally(() => { btn.disabled = false; btn.textContent = lb; }); };
  pop.append(el('div', { class: 'ctp-bar no-print' }, el('button', { type: 'button', onclick: close }, '✕ Close'),
    el('span', {}, el('button', { type: 'button', class: 'gold', onclick: (e) => saveNow(e.currentTarget) }, '⬇ Download PDF'), el('button', { type: 'button', onclick: () => printNow(true) }, '🖨 Print'), el('button', { type: 'button', onclick: () => printNow(false) }, '🖨 Print this tab'))),
  printHead, head, bar, body);
  try { pop.querySelector('button').focus(); } catch { /* ignore */ }
  return close;
}
