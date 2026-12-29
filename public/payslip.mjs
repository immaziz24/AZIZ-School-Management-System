// One payslip design for every place a payslip is printed or saved as a PDF: the school owner's Payroll screen, a teacher's profile
// (People > Teacher profiles > Payroll), a school teacher's "My payslips", the coaching owner's salary ledger and a coaching teacher's
// own payslips. Premium A4 (navy and gold), one page per month, net pay in words (Indian numbering).
// The file name is automatic: the print document's title is "Payslip - <name> - <Month Year>" (or "Payslips - <name> - <first> to <last>"),
// which Chrome and Edge use as the suggested PDF name, so nobody has to type it. Plain text only: every value is set with textContent.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthLabel = (m) => { const x = /^(\d{4})-(\d{2})$/.exec(String(m || '')); return x ? MONTHS[Number(x[2]) - 1] + ' ' + x[1] : String(m || ''); };
const dmy = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d)) ? String(d).split('-').reverse().join('-') : String(d || ''));
export const rupees = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const two = (n) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : ''));
const three = (n) => (n >= 100 ? ONES[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' + two(n % 100) : '') : two(n));
// 51215 -> "Fifty One Thousand Two Hundred Fifteen Rupees Only" (crore, lakh, thousand: the Indian way)
export function inWords(amount) {
  let n = Math.round(Math.abs(Number(amount) || 0)); if (!n) return 'Zero Rupees Only';
  const parts = []; const cr = Math.floor(n / 10000000); n %= 10000000; const lk = Math.floor(n / 100000); n %= 100000; const th = Math.floor(n / 1000); n %= 1000;
  if (cr) parts.push(three(cr) + ' Crore'); if (lk) parts.push(two(lk) + ' Lakh'); if (th) parts.push(two(th) + ' Thousand'); if (n) parts.push(three(n));
  return parts.join(' ') + ' Rupees Only';
}
// The file name a person would expect, with characters Windows does not allow taken out.
export function fileTitle(person, slips, org) {
  const people = new Set(slips.map((s) => (s.person && s.person.name) || (person && person.name) || ''));
  if (people.size > 1) { const ms = [...new Set(slips.map((s) => s.month))].sort(); const o = String((org && org.name) || '').replace(/[\\/:*?"<>|]+/g, ' ').trim();
    return ['Payslips', ms.length === 1 ? monthLabel(ms[0]) : monthLabel(ms[0]) + ' to ' + monthLabel(ms[ms.length - 1]), people.size + ' staff', o].filter(Boolean).join(' - '); }
  if (slips[0] && slips[0].person) person = slips[0].person;
  const name = String((person && person.name) || 'Staff').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  const months = slips.map((s) => s.month).filter(Boolean).sort();
  if (slips.length === 1) return 'Payslip - ' + name + ' - ' + monthLabel(slips[0].month);
  return 'Payslips - ' + name + ' - ' + monthLabel(months[0]) + ' to ' + monthLabel(months[months.length - 1]);
}

const CSS = `@page{size:A4;margin:12mm}*{box-sizing:border-box}html,body{margin:0;background:#fff;color:#1b2233;font:14px/1.45 'Inter',system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.slip{max-width:186mm;margin:0 auto;border:1px solid #e7dcc0;border-radius:14px;overflow:hidden;page-break-after:always;break-after:page}.slip:last-child{page-break-after:auto;break-after:auto}
.band{background:linear-gradient(120deg,#0a101f,#16213a);color:#fff;padding:22px 26px;display:flex;justify-content:space-between;gap:18px;align-items:center;border-bottom:4px solid #c9a24a}
.org{display:flex;gap:14px;align-items:center}.org img{width:58px;height:58px;object-fit:contain;background:#fbf7ee;border-radius:10px;padding:4px}.org b{display:block;font:700 22px/1.2 Georgia,'Times New Roman',serif;color:#eacb80}.org small{color:#b8c3da;font-size:12px}
.tag{text-align:right}.tag i{display:block;font-style:normal;letter-spacing:.32em;color:#c9a24a;font-size:12px;font-weight:600}.tag b{display:block;font-size:22px;margin-top:4px}.tag small{color:#b8c3da;font-size:12px}
.who{display:grid;grid-template-columns:repeat(4,1fr);gap:0;background:#fbf7ee;border-bottom:1px solid #efe4c8}.who div{padding:12px 16px;border-right:1px solid #efe4c8}.who div:last-child{border-right:0}
.who span{display:block;color:#7a6a45;font-size:10.5px;letter-spacing:.12em;text-transform:uppercase}.who b{display:block;margin-top:3px;font-size:14px}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:18px;padding:18px 22px}.col h4{margin:0 0 6px;font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#7a6a45}
table{width:100%;border-collapse:collapse}td{padding:8px 0;border-bottom:1px dashed #e7dcc0}td:last-child{text-align:right;font-variant-numeric:tabular-nums}tr.t td{border-bottom:0;border-top:1.5px solid #c9a24a;font-weight:700;padding-top:10px}
.net{margin:0 22px 18px;border-radius:12px;background:linear-gradient(120deg,#0d1424,#1a2540);color:#fff;padding:16px 20px;display:flex;justify-content:space-between;align-items:center;gap:14px}
.net span{color:#b8c3da;font-size:11px;letter-spacing:.16em;text-transform:uppercase}.net b{font-size:28px;color:#eacb80;font-variant-numeric:tabular-nums}.net em{display:block;font-style:normal;color:#dfe5f2;font-size:12.5px;margin-top:3px}
.who .state,.state{display:inline-block;padding:3px 10px;border-radius:99px;font-size:12px;font-weight:600;letter-spacing:0;text-transform:none;white-space:nowrap;margin-top:2px}.state.paid{background:#e4f6ec;color:#11683a}.state.due{background:#fff1dc;color:#8a5300}
.foot{display:flex;justify-content:space-between;gap:12px;padding:12px 22px 16px;color:#6b7387;font-size:11.5px;border-top:1px solid #efe4c8}
@media screen{body{background:#eef0f4;padding:20px}.slip{margin-bottom:20px;box-shadow:0 10px 30px rgba(10,16,31,.12)}}`;

function el(doc, tag, cls, text) { const x = doc.createElement(tag); if (cls) x.className = cls; if (text !== undefined) x.textContent = text; return x; }
function slipNode(doc, org, person, s) {
  const earn = (s.earnings || []).filter(([, v]) => Number(v)); const ded = (s.deductions || []).filter(([, v]) => Number(v));
  const gross = earn.reduce((a, [, v]) => a + Number(v), 0); const totalDed = ded.reduce((a, [, v]) => a + Number(v), 0); const net = s.net !== undefined ? Number(s.net) : gross - totalDed;
  const root = el(doc, 'section', 'slip');
  const band = el(doc, 'div', 'band'); const o = el(doc, 'div', 'org'); if (org.logo) { const im = el(doc, 'img'); im.src = org.logo; im.alt = ''; o.append(im); }
  const on = el(doc, 'div'); on.append(el(doc, 'b', '', org.name || 'AZIZ'), el(doc, 'small', '', [org.kind, org.address].filter(Boolean).join(' · '))); o.append(on);
  const tag = el(doc, 'div', 'tag'); tag.append(el(doc, 'i', '', 'PAYSLIP'), el(doc, 'b', '', monthLabel(s.month)), el(doc, 'small', '', s.ref ? 'Ref ' + s.ref : 'Pay period ' + monthLabel(s.month)));
  band.append(o, tag);
  const who = el(doc, 'div', 'who'); for (const [k, v] of [['Employee', person.name || '—'], ['Role', person.role || '—'], ['ID', person.id || '—'], ['Status', '']]) {
    const d = el(doc, 'div'); d.append(el(doc, 'span', '', k)); if (k === 'Status') { const st = el(doc, 'b'); const paid = !!s.paidOn; st.append(el(doc, 'span', 'state ' + (paid ? 'paid' : 'due'), paid ? 'Paid on ' + dmy(s.paidOn) : s.statusText || 'Not paid yet')); d.append(st); } else d.append(el(doc, 'b', '', v)); who.append(d); }
  const col = (title, rows, totalLabel, total) => { const c = el(doc, 'div', 'col'); c.append(el(doc, 'h4', '', title)); const t = el(doc, 'table');
    for (const [k, v] of rows.length ? rows : [['—', 0]]) { const tr = el(doc, 'tr'); tr.append(el(doc, 'td', '', k), el(doc, 'td', '', rows.length ? rupees(v) : '—')); t.append(tr); }
    const tr = el(doc, 'tr', 't'); tr.append(el(doc, 'td', '', totalLabel), el(doc, 'td', '', rupees(total))); t.append(tr); c.append(t); return c; };
  const cols = el(doc, 'div', 'cols'); cols.append(col('Earnings', earn, 'Gross earnings', gross), col('Deductions', ded, 'Total deductions', totalDed));
  const n = el(doc, 'div', 'net'); const nl = el(doc, 'div'); nl.append(el(doc, 'span', '', 'Net pay'), el(doc, 'em', '', inWords(net))); n.append(nl, el(doc, 'b', '', rupees(net)));
  const extra = s.paidAmount !== undefined && s.paidAmount !== net ? ' · Paid so far ' + rupees(s.paidAmount) : '';
  const f = el(doc, 'div', 'foot'); f.append(el(doc, 'span', '', 'This is a computer-generated payslip and needs no signature.' + extra), el(doc, 'span', '', 'Generated ' + new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) + ' · AZIZ'));
  root.append(band, who, cols, n, f);
  return root;
}

// The slips in their own little page (an iframe), so the payslip styles never touch the app's styles.
function slipFrame({ org, person, slips }, forDownload) {
  const list = slips.filter((s) => s && s.month).slice().sort((a, b) => (a.month < b.month ? -1 : a.month > b.month ? 1 : String((a.person || {}).name || '').localeCompare(String((b.person || {}).name || ''))));
  if (!list.length) return null;
  const title = fileTitle(person, list, org);
  const frame = document.createElement('iframe'); frame.setAttribute('aria-hidden', 'true'); frame.title = title; frame.tabIndex = -1;
  frame.style.cssText = forDownload ? 'position:fixed;left:-12000px;top:0;width:794px;height:1200px;border:0' : 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.append(frame);
  const doc = frame.contentDocument; doc.open(); doc.write('<!doctype html><html lang="en"><head><meta charset="utf-8"><title></title></head><body></body></html>'); doc.close();
  doc.title = title; const st = doc.createElement('style'); st.textContent = CSS + (forDownload ? 'html,body{background:#fff!important;padding:0!important}.slip{box-shadow:none!important;margin:0 0 24px!important}*{font-family:"Segoe UI",Arial,Helvetica,sans-serif!important;font-variant-ligatures:none!important;font-feature-settings:"liga" 0,"kern" 0!important;font-kerning:none!important;word-spacing:1px}.org b{font-family:Georgia,"Times New Roman",serif!important}' : ''); doc.head.append(st);
  for (const s of list) doc.body.append(slipNode(doc, org, s.person || person, s));
  const ready = Promise.all([...doc.images].map((i) => (i.complete ? 1 : new Promise((r) => { i.onload = r; i.onerror = r; setTimeout(r, 2500); }))));
  return { frame, doc, title, ready };
}
// Print one or more payslips (the browser's print window). The page title is the file name Chrome and Edge suggest with "Save as PDF".
export function printPayslips({ org = {}, person = {}, slips = [] }) {
  const f = slipFrame({ org, person, slips }, false); if (!f) return false;
  const before = document.title; document.title = f.title;
  const done = () => { document.title = before; setTimeout(() => f.frame.remove(), 500); };
  f.ready.then(() => { try { f.frame.contentWindow.focus(); f.frame.contentWindow.print(); } finally { setTimeout(done, 1500); } });
  return f.title;
}
// Download payslips as a PDF file, saved straight to Downloads with its name set ("Payslip - Arjun Nair - October 2026.pdf").
// One A4 page per month.
export async function downloadPayslips({ org = {}, person = {}, slips = [] }) {
  const f = slipFrame({ org, person, slips }, true); if (!f) return false;
  try { await f.ready; await new Promise((r) => setTimeout(r, 80)); const { pagesToPdf } = await import('./pdf-save.mjs?v=pd2');
    return await pagesToPdf([...f.doc.querySelectorAll('.slip')], f.title); }
  finally { f.frame.remove(); }
}
// Rows from a school payroll record (schools/<id>/payroll: basic, allowances, deductions, paidOn, month), as the payslip needs them.
export const schoolSlip = (x) => ({ month: x.month, earnings: [['Basic pay', x.basic], ['Allowances', x.allowances]], deductions: [['Deductions', x.deductions]], paidOn: x.paidOn || '' });
// Rows from a coaching salary month (salaryDues: basePaise, bonusPaise, deductionPaise, paidPaise, balancePaise, cycle), in rupees.
export const coachingSlip = (x) => ({ month: x.cycle, earnings: [['Salary', (x.basePaise || 0) / 100], ['Bonus', (x.bonusPaise || 0) / 100]], deductions: [['Deduction', (x.deductionPaise || 0) / 100]],
  paidOn: x.balancePaise === 0 && x.paidPaise ? x.lastPaidOn || x.paidOn || '' : '', paidAmount: (x.paidPaise || 0) / 100, statusText: x.paidPaise ? 'Part paid (' + rupees((x.paidPaise || 0) / 100) + ')' : 'Not paid yet' });
// The school or centre the app is showing (set by the school and coaching apps), for the payslip header.
export const currentOrg = () => (typeof window !== 'undefined' && window.__azizOrg) || { name: (document.querySelector('#school-name') || {}).textContent || 'AZIZ', kind: 'School' };

// A coaching teacher's "My payslips" card (Dashboard). load() returns coachingMySalary: { found, name, subjects, centre, logo, dues }.
const MY_CSS = '.psm h3{margin:0 0 .2rem}.psm .hint{color:var(--mut,#9ca7c0);margin:.1rem 0 .8rem}.psm-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:.6rem;margin-bottom:.8rem}'
  + '.psm-cards div{padding:.8rem 1rem;border:1px solid #2A3550;border-radius:14px;background:#111a2e;display:flex;flex-direction:column}.psm-cards div:first-child{background:linear-gradient(135deg,#1a2442,#2a2414);border-color:rgba(216,180,95,.55)}'
  + '.psm-cards span{color:#C6A45D;font-size:.72rem;letter-spacing:.12em;text-transform:uppercase}.psm-cards b{font-size:1.4rem;font-variant-numeric:tabular-nums}.psm-cards div:first-child b{color:#EACB80}.psm-cards small{color:#9ca7c0}'
  + '.psm-row{display:grid;grid-template-columns:110px auto 1fr auto auto;gap:.8rem;align-items:center;padding:.7rem 1rem;border:1px solid #2A3550;border-radius:12px;background:#0f1729;margin-bottom:.5rem}.psm-row button{width:auto;margin:0}'
  + '.psm-f{color:#9ca7c0;font-size:.88rem}.psm-net{color:#EACB80;font-size:1.1rem;font-variant-numeric:tabular-nums}.psm-chip{font-size:.78rem;padding:.18rem .6rem;border-radius:99px;border:1px solid}.psm-chip.ok{border-color:#3fbf7f;color:#7ee0ad}.psm-chip.due{border-color:#d4a03a;color:#f0c76a}'
  + '.psm-bar{display:flex;justify-content:space-between;align-items:center;gap:.6rem;flex-wrap:wrap;margin:.3rem 0 .5rem}.psm-bar button{width:auto;margin:0}.psm-btns{display:inline-flex;gap:.4rem;flex-wrap:wrap}.psm-btns button{width:auto;margin:0}@media(max-width:640px){.psm-row{grid-template-columns:1fr auto}.psm-f{grid-column:1/-1}}';
export async function mountMyPayslips({ box, load }) {
  if (!document.getElementById('psm-style')) { const st = document.createElement('style'); st.id = 'psm-style'; st.textContent = MY_CSS; document.head.append(st); }
  const d = document; const mk = (t, c, x) => el(d, t, c, x); box.classList.add('psm');
  box.replaceChildren(mk('h3', '', 'My payslips'), mk('p', 'hint', 'Loading.'));
  let r; try { r = await load(); } catch { box.replaceChildren(mk('h3', '', 'My payslips'), mk('p', 'hint', 'Your payslips could not load. Please try again later.')); return; }
  if (!r || !r.found) { box.remove(); return; }
  const dues = (r.dues || []).filter((x) => x.amountPaise || x.basePaise); const P = (x) => (x || 0) / 100;
  const person = { name: r.name || 'Teacher', role: 'Teacher', id: (r.subjects || []).join(', ') }; const org = { name: r.centre || 'Coaching centre', kind: 'Coaching centre', logo: r.logo || '' };
  const open = (list) => printPayslips({ org, person, slips: list.map(coachingSlip) });
  const save = (list, btn) => { const t = btn.textContent; btn.disabled = true; btn.textContent = 'Preparing…'; downloadPayslips({ org, person, slips: list.map(coachingSlip) }).catch((e) => window.alert(e.message || 'The PDF could not be made. Please try again.')).finally(() => { btn.disabled = false; btn.textContent = t; }); };
  const kids = [mk('h3', '', 'My payslips'), mk('p', 'hint', 'Your month-wise salary at ' + org.name + '. Download any month as a PDF; the file is named for you.')];
  if (!dues.length) { kids.push(mk('p', 'hint', 'No salary has been set for you yet.')); box.replaceChildren(...kids); return; }
  const yr = String(new Date().getFullYear()); const due = dues.filter((x) => x.balancePaise > 0); const L = dues[0];
  const cards = mk('div', 'psm-cards');
  for (const [k, v, s] of [['Latest net pay', rupees(P(L.amountPaise)), monthLabel(L.cycle) + (L.balancePaise ? ' · pending' : ' · paid')], ['Paid in ' + yr, rupees(P(dues.filter((x) => String(x.lastPaidOn).startsWith(yr)).reduce((t, x) => t + x.paidPaise, 0))), dues.filter((x) => !x.balancePaise).length + ' month(s) paid'], ['Pending', due.length ? rupees(P(due.reduce((t, x) => t + x.balancePaise, 0))) : 'Nothing', due.length ? due.length + ' month(s)' : 'All paid']]) {
    const c = mk('div'); c.append(mk('span', '', k), mk('b', '', v), mk('small', '', s)); cards.append(c); }
  const bar = mk('div', 'psm-bar'); const all = mk('button', 'gold', '⬇ Download all my payslips (' + dues.length + ')'); all.type = 'button'; all.addEventListener('click', () => save(dues, all));
  const allP = mk('button', '', '🖨 Print all'); allP.type = 'button'; allP.addEventListener('click', () => open(dues)); const grp = mk('span', 'psm-btns'); grp.append(all, allP); bar.append(mk('b', '', 'Month-wise'), grp);
  kids.push(cards, bar);
  for (const x of dues) {
    const row = mk('div', 'psm-row'); const b = mk('button', '', '⬇ Download'); b.type = 'button'; b.setAttribute('aria-label', 'Download the payslip for ' + monthLabel(x.cycle)); b.addEventListener('click', () => save([x], b));
    const pb = mk('button', '', '🖨 Print'); pb.type = 'button'; pb.setAttribute('aria-label', 'Print the payslip for ' + monthLabel(x.cycle)); pb.addEventListener('click', () => open([x])); const g2 = mk('span', 'psm-btns'); g2.append(b, pb);
    row.append(mk('b', '', monthLabel(x.cycle)), mk('span', 'psm-chip ' + (x.balancePaise ? 'due' : 'ok'), x.balancePaise ? (x.paidPaise ? 'Part paid' : 'Pending') : 'Paid' + (x.lastPaidOn ? ' ' + dmy(x.lastPaidOn) : '')),
      mk('span', 'psm-f', 'Salary ' + rupees(P(x.basePaise)) + (x.bonusPaise ? ' · bonus +' + rupees(P(x.bonusPaise)) : '') + (x.deductionPaise ? ' · deduction −' + rupees(P(x.deductionPaise)) : '')), mk('b', 'psm-net', rupees(P(x.amountPaise))), g2);
    kids.push(row);
  }
  box.replaceChildren(...kids);
}
