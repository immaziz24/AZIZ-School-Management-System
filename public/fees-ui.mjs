// Fees & Finance for a coaching centre or a tuition teacher (owner only): Overview, Class-wise Fees, Payments, Expenses, Profit & Loss, Reports, Fee Settings.
// Every number comes from the server (coachingFeesByClass, coachingStudentLedger, tuitionPayments, tuitionReport). This file only draws screens.
import { pdfFromJpegs } from './coaching-ui.mjs?v=tc-17';
import { accountsTab } from './accounts-ui.mjs?v=ac-1';
import { insightTab } from './insight-ui.mjs?v=in-1';
import { controlsTab, reportCentre, refundsPanel, refundForm, accessCard, openReminder } from './controls-ui.mjs?v=ct-2';
import { xlsxBlob } from './reports-ui.mjs?v=rp-1';

const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const money = (p) => '₹' + (Number(p || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: Number(p || 0) % 100 ? 2 : 0, maximumFractionDigits: 2 });
const rupees = (p) => (Number(p || 0) / 100).toFixed(2).replace(/\.00$/, '');
const dmy = (s) => (s ? String(s).split('-').reverse().join('-') : '');
const monthLabel = (c) => new Date(c + '-01T00:00:00Z').toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const shiftMonth = (c, n) => { const [y, m] = c.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
const METHODS = [['cash', 'Cash'], ['upi', 'UPI'], ['bank', 'Bank transfer'], ['cheque', 'Cheque'], ['other', 'Other']];
const methodName = (m) => (m === 'advance' ? 'Advance credit' : (METHODS.find((x) => x[0] === m) || [0, m || ''])[1]);
const TABS = ['Overview', 'Class-wise Fees', 'Payments', 'Daily Register', 'Salaries', 'Expenses', 'Other Income', 'Profit & Loss', 'Reminders', 'Reports', 'Audit History', 'Fee Settings'];
const STATUS = { paid: ['Paid', 'paid'], partial: ['Partially paid', 'partial'], unpaid: ['Unpaid', 'partial'], overdue: ['Overdue', 'overdue'], waived: ['Waived', 'paid'], none: ['No charge', 'archived'] };
const kindLabel = (c) => (c.kind === 'monthly' ? monthLabel(c.cycle) : c.kind === 'admission' ? 'Admission fee' : c.kind === 'opening' ? 'Opening balance' : c.title || (c.kind === 'exam' ? 'Examination fee' : 'Other fee'));
const pctChange = (now, before) => (before > 0 ? Math.round(((now - before) / before) * 1000) / 10 : null);
const compareRows = (a, b) => ['feesPaise', 'otherIncomePaise', 'incomePaise', 'salariesPaise', 'expensesPaise', 'refundsPaise', 'outPaise', 'surplusPaise'].map((key) => ({ key, nowPaise: a[key] || 0, beforePaise: b[key] || 0, changePaise: (a[key] || 0) - (b[key] || 0), pct: pctChange(a[key] || 0, b[key] || 0) }));
const S = { tenant: '', tab: 'Overview', cycle: today().slice(0, 7), cls: '', q: '', filter: 'all', sort: 'name', mode: 'cards', stClass: '', ledger: '', from: today().slice(0, 8) + '01', to: today(), pq: '', pm: '', ps: 'all', data: null };

// ---------- receipt drawing (own canvas, nothing leaves the browser) ----------
const SERIF = "'Cormorant Garamond','Playfair Display',Georgia,'Times New Roman','Noto Serif Bengali','Nirmala UI',serif";
const SANS = "Inter,'DM Sans','Segoe UI',Arial,'Noto Sans Bengali','Nirmala UI',sans-serif";
const loadImage = (src) => new Promise((res) => { if (!src) { res(null); return; } const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
const ist = (ms) => { const d = new Date(Number(ms) + 330 * 60000).toISOString(); return d.slice(8, 10) + '-' + d.slice(5, 7) + '-' + d.slice(0, 4) + ' ' + d.slice(11, 16); };
const lineText = (l) => String(l.label).replace(/^Fee (\d{4}-\d{2})$/, (m, c) => 'Fee for ' + monthLabel(c));
export async function paintReceipt(r, scale = 2) {
  const W = 1240; const H = 877; const cv = document.createElement('canvas'); cv.width = W * scale; cv.height = H * scale; const g = cv.getContext('2d'); g.scale(scale, scale);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  const logo = await loadImage(r.logo);
  const NAVY = '#0D1424'; const GOLD = '#C9A24A'; const LGOLD = '#EACB80'; const INK = '#1B2233'; const MUTE = '#5C667A';
  g.fillStyle = '#FBF7EE'; g.fillRect(0, 0, W, H);
  const band = g.createLinearGradient(0, 0, W, 190); band.addColorStop(0, '#0A101F'); band.addColorStop(1, '#16213A'); g.fillStyle = band; g.fillRect(0, 0, W, 190);
  const gl = g.createLinearGradient(0, 0, W, 0); gl.addColorStop(0, '#9C7A2B'); gl.addColorStop(0.5, LGOLD); gl.addColorStop(1, '#9C7A2B'); g.fillStyle = gl; g.fillRect(0, 190, W, 5);
  let tx = 64;
  if (logo && logo.width) { const k = Math.min(130 / logo.height, 220 / logo.width); const lw = logo.width * k; const lh = logo.height * k; g.fillStyle = '#FBF7EE'; g.beginPath(); g.roundRect ? g.roundRect(54, 30, lw + 20, lh + 20, 14) : g.rect(54, 30, lw + 20, lh + 20); g.fill(); g.drawImage(logo, 64, 40, lw, lh); tx = 64 + lw + 44; }
  g.textBaseline = 'alphabetic'; g.fillStyle = LGOLD; let cp = 46; g.font = '700 ' + cp + 'px ' + SERIF; const name = String(r.institutionName || 'Coaching Centre'); const maxW = 700 - (tx - 64);
  while (g.measureText(name).width > maxW && cp > 26) { cp -= 2; g.font = '700 ' + cp + 'px ' + SERIF; } g.fillText(name, tx, 84);
  g.fillStyle = '#B8C3DA'; g.font = '400 19px ' + SANS; const c = r.centre || {}; let y = 116;
  if (c.address) { const words = String(c.address).split(' '); let line = ''; const lines = []; for (const w of words) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; } if (line) lines.push(line); lines.slice(0, 2).forEach((ln) => { g.fillText(ln, tx, y); y += 26; }); }
  const contact = [c.mobile, c.email].filter(Boolean).join('   ·   '); if (contact) g.fillText(contact, tx, y);
  g.textAlign = 'right'; g.fillStyle = GOLD; g.font = '600 20px ' + SANS; if ('letterSpacing' in g) g.letterSpacing = '4px'; g.fillText('FEE RECEIPT', W - 64, 70); if ('letterSpacing' in g) g.letterSpacing = '0px';
  g.fillStyle = '#FFFFFF'; g.font = '700 40px ' + SANS; g.fillText(r.receiptNo, W - 64, 122); g.fillStyle = '#B8C3DA'; g.font = '400 18px ' + SANS; g.fillText(r.createdAt ? ist(r.createdAt) : dmy(r.paidOn), W - 64, 154); g.textAlign = 'left';
  const label = (t, x, yy) => { g.fillStyle = GOLD; g.font = '600 15px ' + SANS; if ('letterSpacing' in g) g.letterSpacing = '2px'; g.fillText(t.toUpperCase(), x, yy); if ('letterSpacing' in g) g.letterSpacing = '0px'; };
  const value = (t, x, yy, size = 25, w = 520) => { g.fillStyle = INK; let s = size; g.font = '600 ' + s + 'px ' + SANS; let txt = String(t || '—'); while (g.measureText(txt).width > w && s > 15) { s -= 1; g.font = '600 ' + s + 'px ' + SANS; } if (g.measureText(txt).width > w) { while (txt.length > 3 && g.measureText(txt + '…').width > w) txt = txt.slice(0, -1); txt += '…'; } g.fillText(txt, x, yy); };
  const cls = /^class\b/i.test(r.className || '') ? r.className : 'Class ' + (r.className || '');
  const periods = (r.lines || []).filter((l) => /^Fee \d{4}-\d{2}$/.test(l.label)).map((l) => monthLabel(l.label.slice(4))); const period = periods.length ? periods.join(', ') : (r.lines || []).map((l) => l.label).slice(0, 2).join(', ');
  label('Student', 64, 240); value(r.studentName, 64, 274, 30, 520); label('Student ID', 64, 316); value(r.studentCode || '', 64, 346, 23, 260);
  label('Class & batch', 340, 316); value(cls + (r.batchName ? '  ·  ' + r.batchName : ''), 340, 346, 23, 300); label('Guardian', 64, 388); value(r.guardianName || '', 64, 418, 23, 260);
  label('Billing period', 340, 388); value(period, 340, 418, 23, 300);
  label('Payment method', 700, 240); value(methodName(r.method), 700, 274, 28, 480); label('Transaction reference', 700, 316); value(r.reference || '—', 700, 346, 23, 480);
  label('Payment date', 700, 388); value(dmy(r.paidOn), 700, 418, 23, 220);
  // fee lines
  const rowsTop = 456; g.fillStyle = 'rgba(13,20,36,0.06)'; g.fillRect(64, rowsTop, 700, 36); g.fillStyle = MUTE; g.font = '600 15px ' + SANS; g.fillText('PAID FOR', 80, rowsTop + 24); g.textAlign = 'right'; g.fillText('AMOUNT', 748, rowsTop + 24); g.textAlign = 'left';
  const lines = (r.lines || []).slice(0, 5); const more = (r.lines || []).length - lines.length; let ly = rowsTop + 68;
  g.font = '500 21px ' + SANS; lines.forEach((l) => { g.fillStyle = INK; let t = lineText(l); while (g.measureText(t).width > 560 && t.length > 4) t = t.slice(0, -1); g.fillText(t, 80, ly); g.textAlign = 'right'; g.fillText(money(l.amountPaise), 748, ly); g.textAlign = 'left'; g.strokeStyle = 'rgba(13,20,36,0.1)'; g.beginPath(); g.moveTo(64, ly + 12); g.lineTo(764, ly + 12); g.stroke(); ly += 40; });
  if (more > 0) { g.fillStyle = MUTE; g.fillText('and ' + more + ' more item' + (more === 1 ? '' : 's'), 80, ly); }
  // totals
  const bx = 800; g.fillStyle = NAVY; g.beginPath(); g.roundRect ? g.roundRect(bx, 456, 376, 250, 18) : g.rect(bx, 456, 376, 250); g.fill();
  const payable = r.payableBeforePaise != null ? r.payableBeforePaise : (r.amountPaise || 0) + (r.balanceAfterPaise || 0); const adv = r.advancePaise || 0;
  const tot = (t, v, yy, big) => { g.fillStyle = big ? LGOLD : '#B8C3DA'; g.font = (big ? '600 18px ' : '500 18px ') + SANS; g.fillText(t, bx + 26, yy); g.textAlign = 'right'; g.fillStyle = big ? '#FFFFFF' : '#E7ECF7'; g.font = (big ? '700 44px ' : '600 24px ') + SANS; g.fillText(v, bx + 350, big ? yy + 46 : yy, 330); g.textAlign = 'left'; };
  tot('Total payable', money(payable), 500); tot('AMOUNT RECEIVED', money(r.amountPaise), 548, true);
  tot('Remaining balance', money(r.balanceAfterPaise || 0), 650); if (adv > 0) { g.fillStyle = '#8FE0A5'; g.font = '600 17px ' + SANS; g.fillText('Includes advance credit ' + money(adv), bx + 26, 686); }
  // footer
  g.strokeStyle = 'rgba(13,20,36,0.35)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(900, 790); g.lineTo(1176, 790); g.stroke(); g.fillStyle = MUTE; g.font = '500 16px ' + SANS; g.textAlign = 'center'; g.fillText('Authorised signature', 1038, 814); g.textAlign = 'left';
  g.fillStyle = MUTE; g.font = '400 16px ' + SANS; if (r.note) g.fillText('Note: ' + String(r.note).slice(0, 80), 64, 760); g.fillText('Powered by AZIZ School Management System  ·  azizschoolmanagementsystem.com', 64, 828);
  g.strokeStyle = GOLD; g.lineWidth = 2; g.strokeRect(22, 22, W - 44, H - 44);
  if (r.status === 'reversed') { g.save(); g.translate(W / 2, H / 2 + 60); g.rotate(-0.4); g.font = '800 150px ' + SANS; g.fillStyle = 'rgba(220,38,38,0.22)'; g.textAlign = 'center'; g.fillText('REVERSED', 0, 0); g.restore(); }
  return cv;
}
const blobOf = (cv, type, q) => new Promise((res) => cv.toBlob(res, type, q));
const saveBlob = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
const safe = (t) => String(t || 'student').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
export const receiptPdf = async (cv) => { const b = await blobOf(cv, 'image/jpeg', 0.95); const bytes = new Uint8Array(await b.arrayBuffer()); return new Blob([pdfFromJpegs([{ jpeg: bytes, w: cv.width, h: cv.height }], 595.28, 420.94)], { type: 'application/pdf' }); };
function printCanvas(cv) {
  const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.append(f); const d = f.contentWindow.document; d.open();
  d.write('<!doctype html><title>Receipt</title><style>@page{size:A5 landscape;margin:0}html,body{margin:0}img{width:100%;display:block}</style><img alt="Receipt" src="' + cv.toDataURL('image/png') + '">'); d.close();
  const img = d.querySelector('img'); const go = () => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 4000); }; if (img.complete) go(); else img.onload = go;
}

export function mountFees({ inst, call, h, body, go, section }) {
  const tenantId = inst.tenantId; const profile = inst.profile || {}; const centre = inst.name || profile.centreName || (inst.type === 'tuition' ? 'our tuition' : 'our coaching centre');
  if (S.tenant !== tenantId) { S.tenant = tenantId; S.data = null; S.ledger = ''; S.cls = ''; S.tab = 'Overview'; try { const t = sessionStorage.getItem('azFeesTabNow-' + tenantId); if (t) S.tab = t; } catch { /* no storage */ } } // Batch 50: a refresh keeps the tab
  // Batch 21c: "Record payment" on the Students page opens this student's payment box here.
  const hint = window.__azizPayFor; if (hint && hint.tenantId === tenantId) { window.__azizPayFor = null; S.ledger = hint.studentId; S.pay = { open: true }; }
  // Salaries and day-to-day expenses live in their own sidebar section (Expenses); everything else stays in Fees & Finance.
  // A tuition teacher has no Expenses section and no staff: Expenses stays inside Fees & Finance and Salaries is left out.
  const tuition = inst.type === 'tuition';
  const EXP_TABS = ['Salaries', 'Expenses']; const tabs = tuition ? TABS.filter((t) => t !== 'Salaries') : section === 'Expenses' ? EXP_TABS : TABS.filter((t) => !EXP_TABS.includes(t));
  try { const want = sessionStorage.getItem('azFeesTab'); if (want) { sessionStorage.removeItem('azFeesTab'); if (tabs.includes(want)) { S.tab = want; S.ledger = ''; } } } catch { /* no storage */ } /* Batch 44 */
  if (!tabs.includes(S.tab)) { S.tab = tabs[0]; S.ledger = ''; }
  if (section === 'Expenses') S.ledger = '';
  const api = (name, data) => call(name, { tenantId, ...(data || {}) });
  const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and try again.');
  const say = (el, text, ok) => { el.textContent = text; el.style.color = ok ? '#34D399' : ''; };
  const loading = () => h('p', { class: 'empty' }, 'Loading.');
  const inp = (name, type = 'text', value = '', extra = {}) => h('input', { name, type, value: value ?? '', ...extra });
  const sel = (name, options, value = '') => h('select', { name }, options.map((o) => h('option', { value: o[0], selected: o[0] === value ? true : undefined }, o[1])));
  const field = (label, input) => h('label', {}, label, input);
  const card = (label, value, tone, sub) => h('div', { class: 'card fx-card' + (tone ? ' ' + tone : '') }, h('small', {}, label), h('b', {}, value), sub ? h('em', {}, sub) : null);
  const table = (head, rows, empty) => (rows.length ? h('div', { class: 'tbl' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((x) => h('th', {}, x)))), h('tbody', {}, rows))) : h('p', { class: 'empty' }, empty));
  const bar = (pct, tone) => h('div', { class: 'fx-bar', role: 'progressbar', 'aria-valuenow': String(pct), 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('i', { class: tone || '', style: 'width:' + Math.max(0, Math.min(100, pct)) + '%' }));
  const pill = (status, overdue) => { const [t, k] = STATUS[status] || STATUS.none; return h('span', {}, h('span', { class: 'pill ' + k }, t), overdue && status !== 'paid' && status !== 'waived' ? h('span', { class: 'pill overdue', style: 'margin-left:.3rem' }, 'Overdue') : null); };
  const put = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
  const dl = (name, text) => saveBlob(new Blob([text], { type: 'text/csv' }), name);
  const q = (v) => '"' + String(v ?? '').replace(/"/g, '""').replace(/^([=+\-@])/, "'$1") + '"';
  const csv = (head, rows) => [head.map(q).join(',')].concat(rows.map((r) => r.map(q).join(','))).join('\n');
  const root = h('div', { class: 'fx' }); body.append(root);
  let content;
  const draw = () => {
    put(root, h('div', { class: 'fx-tabs', role: 'tablist', style: 'display:flex;flex-wrap:wrap;overflow:visible;gap:.45rem' }, tabs.map((t) => h('button', { type: 'button', role: 'tab', ...(S.tab === t ? { 'aria-current': 'true' } : {}), onclick: () => { S.tab = t; S.ledger = ''; try { sessionStorage.setItem('azFeesTabNow-' + S.tenant, t); } catch { /* no storage */ } draw(); } }, t))), content = h('div', {}, loading()));
    run();
  };
  const run = async () => {
    const out = content;
    try {
      if (S.ledger) await ledger(out, S.ledger);
      else if (['Salaries', 'Expenses', 'Other Income'].includes(S.tab)) await accountsTab(kit, S.tab, out);
      else if (['Reminders', 'Audit History'].includes(S.tab)) await controlsTab(kit, S.tab, out);
      else if (['Daily Register', 'Profit & Loss'].includes(S.tab)) await insightTab(kit, S.tab, out);
      else await ({ 'Overview': overview, 'Class-wise Fees': classWise, 'Student Fees': studentFees, 'Payments': payments, 'Reports': reports, 'Fee Settings': feeSettings })[S.tab](out);
    } catch (e) { put(out, h('p', { class: 'err' }, failText(e))); }
  };
  const load = async (force) => { if (force || !S.data || S.data.cycle !== S.cycle) S.data = await api('coachingFeesByClass', { cycle: S.cycle }); if (S.data && Array.isArray(S.data.classes)) S.data.classes.sort((x, y) => String(x.className).localeCompare(String(y.className), 'en', { numeric: true })); return S.data; };
  const monthBar = (extra) => { const m = inp('cycle', 'month', S.cycle); m.addEventListener('change', () => { if (m.value) { S.cycle = m.value; S.data = null; run(); } });
    return h('div', { class: 'toolbar' }, h('button', { type: 'button', 'aria-label': 'Previous month', onclick: () => { S.cycle = shiftMonth(S.cycle, -1); S.data = null; run(); } }, '‹'), h('label', {}, 'Billing month', m), h('button', { type: 'button', 'aria-label': 'Next month', onclick: () => { S.cycle = shiftMonth(S.cycle, 1); S.data = null; run(); } }, '›'), extra || null); };

  // ---------- receipt viewer ----------
  // Batch 21e: every receipt uses the one premium design with the QR code (receipt.mjs). The older drawing below is kept only for history.
  async function showReceipt(receiptNo) { const m = await import('./receipt.mjs?v=rx-4'); await m.openReceipt({ h, api }, { receiptNo, copy: 'duplicate' }); }
  async function showReceiptOld(receiptNo) {
    const r = await api('tuitionReceipt', { receiptNo }); const cv = await paintReceipt(r); const base = 'receipt-' + r.receiptNo + '-' + safe(r.studentName);
    const sheet = h('div', { class: 'receipt-sheet fx-modal', role: 'dialog', 'aria-label': 'Fee receipt ' + r.receiptNo });
    const busy = async (btn, work) => { if (btn.disabled) return; const t = btn.textContent; btn.disabled = true; btn.textContent = 'Preparing…'; try { await work(); } catch (e) { window.alert('Could not make the file (' + failText(e) + ').'); } btn.disabled = false; btn.textContent = t; };
    const share = async () => { const png = new File([await blobOf(cv, 'image/png')], base + '.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [png] })) { try { await navigator.share({ files: [png], title: 'Fee receipt ' + r.receiptNo, text: 'Fee receipt from ' + r.institutionName }); } catch { /* cancelled */ } return; }
      const mobile = String(r.guardianMobile || '').replace(/\D/g, ''); const text = 'Fee receipt ' + r.receiptNo + ' from ' + r.institutionName + '\nStudent: ' + r.studentName + '\nReceived: ' + money(r.amountPaise) + ' on ' + dmy(r.paidOn) + '\nBalance: ' + money(r.balanceAfterPaise || 0) + '\n\nPowered by AZIZ School Management System';
      window.open('https://wa.me/' + (mobile.length === 10 ? '91' + mobile : mobile) + '?text=' + encodeURIComponent(text), '_blank', 'noopener'); };
    cv.style.cssText = 'width:100%;height:auto;display:block;border-radius:10px;background:#fff'; cv.setAttribute('aria-label', 'Receipt preview');
    sheet.append(h('div', { class: 'fx-rc' }, cv, h('div', { class: 'rc-actions actions' },
      h('button', { class: 'gold', type: 'button', onclick: (e) => busy(e.target, async () => saveBlob(await receiptPdf(cv), base + '.pdf')) }, 'Download PDF'),
      h('button', { type: 'button', onclick: (e) => busy(e.target, async () => saveBlob(await blobOf(cv, 'image/png'), base + '.png')) }, 'Download image'),
      h('button', { type: 'button', onclick: () => printCanvas(cv) }, 'Print'), h('button', { type: 'button', onclick: (e) => busy(e.target, share) }, 'Share'), h('button', { type: 'button', onclick: () => sheet.remove() }, 'Close'))));
    document.body.append(sheet);
  }
  const openReceipt = (no) => showReceipt(no).catch((e) => window.alert(failText(e)));

  // ---------- WhatsApp reminder (the owner confirms and sends it; nothing is sent automatically) ----------
  const remind = (row) => openReminder(kit, { ...row, studentId: row.studentId || '' }, () => { S.data = null; });

  // ---------- student table (used by Class details and Student Fees) ----------
  const FILTERS = [['all', 'All'], ['paid', 'Paid'], ['partial', 'Partial'], ['unpaid', 'Unpaid'], ['overdue', 'Overdue']];
  const SORTS = [['name', 'Name'], ['due', 'Highest due'], ['class', 'Class']];
  const keep = (rows) => rows.filter((r) => (!S.q || (r.name + ' ' + r.studentId + ' ' + r.guardianMobile).toLowerCase().includes(S.q)) && (S.filter === 'all' || (S.filter === 'overdue' ? r.overdue : S.filter === 'paid' ? r.status === 'paid' || r.status === 'waived' : r.status === S.filter)))
    .sort((a, b) => (S.sort === 'due' ? (b.balancePaise + b.prevDuePaise) - (a.balancePaise + a.prevDuePaise) : S.sort === 'class' ? (String(a.className).localeCompare(String(b.className), 'en', { numeric: true }) || String(a.name).localeCompare(String(b.name))) : (a.name < b.name ? -1 : 1)));
  const filterBar = (rows, repaint, withClass, classes) => {
    const search = inp('q', 'search', S.q, { placeholder: 'Search name, ID or mobile', 'aria-label': 'Search students' }); search.addEventListener('input', () => { S.q = search.value.trim().toLowerCase(); repaint(); });
    const sort = sel('sort', SORTS, S.sort); sort.setAttribute('aria-label', 'Sort'); sort.addEventListener('change', () => { S.sort = sort.value; repaint(); });
    const cs = withClass ? sel('cls', [['', 'All classes'], ...classes.map((c) => [c, c])], S.stClass) : null; if (cs) { cs.setAttribute('aria-label', 'Class'); cs.addEventListener('change', () => { S.stClass = cs.value; repaint(); }); }
    return h('div', { class: 'toolbar' }, search, cs, sort, h('span', { class: 'seg' }, FILTERS.map(([k, l]) => h('button', { type: 'button', 'aria-pressed': S.filter === k ? 'true' : 'false', onclick: () => { S.filter = k; repaint(); } }, l))));
  };
  const rowTable = (rows) => table(['Student', 'Monthly fee', 'This month', 'Earlier due', 'Total payable', 'Paid', 'Remaining', 'Status', 'Last payment', 'Next due', ''], rows.map((r) => {
    const owe = r.balancePaise + r.prevDuePaise;
    return h('tr', {}, h('td', {}, h('b', {}, r.name), h('br'), h('small', {}, r.studentId + ' · ' + r.className + (r.batchName ? ' · ' + r.batchName : ''))),
      h('td', {}, money(r.monthlyFeePaise), r.monthlyDiscountPaise ? h('small', { class: 'fx-sub' }, 'after ' + money(r.monthlyDiscountPaise) + ' discount') : null), h('td', {}, money(r.billedPaise)), h('td', {}, r.prevDuePaise ? money(r.prevDuePaise) : '—'),
      h('td', {}, money(r.billedPaise + r.prevDuePaise)), h('td', {}, money(r.paidPaise)), h('td', {}, h('b', {}, money(owe)), r.advancePaise ? h('small', { class: 'fx-sub ok' }, 'Advance ' + money(r.advancePaise)) : null), h('td', {}, pill(r.status, r.overdue)),
      h('td', {}, r.lastPaidOn ? dmy(r.lastPaidOn) : '—'), h('td', {}, owe > 0 && r.nextDue ? dmy(r.nextDue) : '—'),
      h('td', { class: 'row-actions' }, h('button', { class: 'gold', type: 'button', onclick: () => { S.ledger = r.studentId; S.pay = { open: true }; run(); } }, 'Record payment'), h('button', { type: 'button', onclick: () => { S.ledger = r.studentId; S.pay = null; run(); } }, 'Ledger'),
        owe > 0 ? h('button', { type: 'button', disabled: !r.guardianMobile, title: r.guardianMobile ? 'Opens WhatsApp with the message ready. You press send.' : 'No guardian mobile saved', onclick: () => remind(r) }, 'Remind') : null));
  }), 'No student matches.');
  const exportRows = (rows) => csv(['Student ID', 'Student', 'Class', 'Batch', 'Monthly fee (INR)', 'Billed this month (INR)', 'Paid (INR)', 'Earlier due (INR)', 'Remaining (INR)', 'Status', 'Overdue', 'Advance credit (INR)', 'Last payment', 'Next due', 'Guardian', 'Guardian mobile'],
    rows.map((r) => [r.studentId, r.name, r.className, r.batchName, rupees(r.monthlyFeePaise), rupees(r.billedPaise), rupees(r.paidPaise), rupees(r.prevDuePaise), rupees(r.balancePaise + r.prevDuePaise), r.status, r.overdue ? 'Yes' : 'No', rupees(r.advancePaise), r.lastPaidOn, r.nextDue, r.guardianName, r.guardianMobile]));

  // ---------- Overview ----------
  async function overview(out) {
    const [d, r] = await Promise.all([load(), api('tuitionReport', { cycle: S.cycle })]); const t = d.totals; const billing = d.rows.filter((x) => x.status !== 'none'); const expected = billing.reduce((a, x) => a + x.monthlyFeePaise, 0);
    const ag = d.ageing; const agTotal = ag.current + ag.d30 + ag.d60 + ag.d90 + ag.d90p; const empty = !t.students;
    put(out, monthBar(), empty ? h('p', { class: 'empty' }, 'No active students yet. Add students with a monthly fee and their charges appear here automatically.') : null,
      h('div', { class: 'grid fx-grid' }, card('Expected monthly fees', money(expected), '', 'Agreed fees of billed students'), card('Fees billed', money(t.billedPaise), '', 'After discounts, with exam and other fees'), card('Collected against these fees', money(t.collectedPaise), 'good'),
        card('Pending this month', money(t.pendingPaise), 'warn'), card('Previous outstanding', money(t.prevDuePaise), 'bad', 'From earlier months'), card('Students with overdue fees', String(t.overdueStudents), t.overdueStudents ? 'bad' : ''),
        card('Advance credit held', money(t.advancePaise), 'info'), card('Cash received in ' + monthLabel(S.cycle), money(r.receiptsPaise), 'good', r.receiptCount + ' receipt' + (r.receiptCount === 1 ? '' : 's'))),
      h('div', { class: 'fx-panel' }, h('div', { class: 'fx-row' }, h('b', {}, 'Collection efficiency'), h('b', { class: 'gold-t' }, t.percent + '%')), bar(t.percent, 'good'), h('p', { class: 'hint' }, money(t.collectedPaise) + ' collected of ' + money(t.billedPaise) + ' billed for ' + monthLabel(S.cycle) + '. Billed fees are what students owe; cash received is what was actually collected on payment dates.')),
      h('div', { class: 'fx-two' },
        h('div', { class: 'fx-panel' }, h('h3', {}, 'Outstanding fees by age'), agTotal ? [['Not yet due', ag.current, 'info'], ['1–30 days overdue', ag.d30, 'warn'], ['31–60 days', ag.d60, 'warn'], ['61–90 days', ag.d90, 'bad'], ['Over 90 days', ag.d90p, 'bad']].map(([l, v, tone]) => h('div', { class: 'fx-line' }, h('span', {}, l), h('b', {}, money(v)), bar(agTotal ? Math.round(v * 100 / agTotal) : 0, tone))) : h('p', { class: 'empty' }, 'Nothing outstanding.')),
        h('div', { class: 'fx-panel' }, h('h3', {}, 'Received by method in ' + monthLabel(S.cycle)), r.receiptsPaise ? METHODS.map(([k, l]) => (r.byMethod[k] ? h('div', { class: 'fx-line' }, h('span', {}, l), h('b', {}, money(r.byMethod[k])), bar(Math.round(r.byMethod[k] * 100 / r.receiptsPaise), 'info')) : null)) : h('p', { class: 'empty' }, 'No payments received in this month.'))),
      h('div', { class: 'fx-panel' }, h('h3', {}, 'Class-wise collection'), d.classes.some((c) => c.billedPaise) ? d.classes.filter((c) => c.billedPaise).map((c) => h('div', { class: 'fx-line' }, h('span', {}, c.className), h('b', {}, money(c.collectedPaise) + ' of ' + money(c.billedPaise)), bar(c.percent, c.percent >= 80 ? 'good' : c.percent >= 40 ? 'warn' : 'bad'))) : h('p', { class: 'empty' }, 'Nothing billed in this month.')),
      h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'button', onclick: () => { S.tab = 'Class-wise Fees'; S.cls = ''; draw(); } }, 'Record payment'), h('button', { type: 'button', onclick: () => { S.tab = 'Class-wise Fees'; draw(); } }, 'Class-wise fees'), h('button', { type: 'button', onclick: () => { S.tab = 'Reports'; draw(); } }, 'Reports')),
      h('p', { class: 'hint' }, 'Teacher salaries, other expenses and profit arrive in the next phases. Until they are recorded nothing is estimated here, so no figure on this page is a guess.'));
  }

  // ---------- Class-wise Fees ----------
  async function classWise(out) {
    const d = await load();
    if (S.cls) {
      const c = d.classes.find((x) => x.className === S.cls) || { className: S.cls, students: 0, billedPaise: 0, collectedPaise: 0, pendingPaise: 0, prevDuePaise: 0, percent: 0 };
      const paint = () => { const rows = keep(d.rows.filter((r) => r.className === S.cls)); put(list, filterBar(rows, paint), rowTable(rows)); }; const list = h('div', {});
      put(out, monthBar(h('button', { type: 'button', onclick: () => dl('student-fees-' + S.cls.replace(/[^A-Za-z0-9]+/g, '-') + '-' + S.cycle + '.csv', exportRows(keep(d.rows.filter((r) => r.className === S.cls)))) }, 'Download list (CSV)')), h('div', { class: 'crumb' }, h('button', { type: 'button', onclick: () => { S.cls = ''; run(); } }, '← All classes'), h('b', {}, S.cls + ' · ' + c.students + ' students · ' + monthLabel(S.cycle))),
        h('div', { class: 'grid fx-grid' }, card('Billed', money(c.billedPaise)), card('Collected', money(c.collectedPaise), 'good'), card('Pending', money(c.pendingPaise), 'warn'), card('Earlier dues', money(c.prevDuePaise), 'bad')), bar(c.percent, 'good'), list); paint(); return;
    }
    const view = h('span', { class: 'seg' }, [['cards', 'Cards'], ['table', 'Table']].map(([k, l]) => h('button', { type: 'button', 'aria-pressed': S.mode === k ? 'true' : 'false', onclick: () => { S.mode = k; run(); } }, l)));
    const open = (name) => { S.cls = name; S.filter = 'all'; S.q = ''; run(); };
    const cards = h('div', { class: 'fx-classes' }, d.classes.map((c) => h('div', { class: 'fx-class' }, h('div', { class: 'fx-row' }, h('b', { class: 'fx-name' }, c.className), h('span', { class: 'hint' }, c.students + (c.students === 1 ? ' student' : ' students'))),
      h('div', { class: 'hint' }, 'Monthly default fee: ' + (c.classFeePaise ? money(c.classFeePaise) : 'not set')), h('div', { class: 'fx-nums' }, h('span', {}, h('small', {}, 'Billed'), money(c.billedPaise)), h('span', {}, h('small', {}, 'Collected'), money(c.collectedPaise)), h('span', {}, h('small', {}, 'Pending'), money(c.pendingPaise)), h('span', {}, h('small', {}, 'Earlier dues'), money(c.prevDuePaise))),
      h('div', { class: 'fx-row' }, h('small', {}, 'Collection'), h('b', {}, c.percent + '%')), bar(c.percent, c.percent >= 80 ? 'good' : c.percent >= 40 ? 'warn' : 'bad'),
      h('div', { class: 'chips' }, h('span', { class: 'chip ok' }, c.paid + ' paid'), h('span', { class: 'chip' }, c.partial + ' partial'), h('span', { class: 'chip' }, c.unpaid + ' unpaid'), h('span', { class: 'chip bad' }, c.overdue + ' overdue')),
      h('button', { class: 'gold', type: 'button', onclick: () => open(c.className) }, 'View details'))));
    const tbl = table(['Class', 'Students', 'Monthly fee', 'Billed', 'Collected', 'Pending', 'Earlier dues', 'Paid', 'Partial', 'Unpaid', 'Overdue', 'Collection', ''], d.classes.map((c) => h('tr', {}, h('td', {}, h('b', {}, c.className)), h('td', {}, String(c.students)), h('td', {}, c.classFeePaise ? money(c.classFeePaise) : '—'), h('td', {}, money(c.billedPaise)), h('td', {}, money(c.collectedPaise)), h('td', {}, money(c.pendingPaise)), h('td', {}, money(c.prevDuePaise)),
      h('td', {}, String(c.paid)), h('td', {}, String(c.partial)), h('td', {}, String(c.unpaid)), h('td', {}, String(c.overdue)), h('td', {}, c.percent + '%'), h('td', {}, h('button', { type: 'button', onclick: () => open(c.className) }, 'Details')))), 'No classes yet.');
    put(out, monthBar([view, h('button', { type: 'button', onclick: () => dl('student-fees-all-classes-' + S.cycle + '.csv', exportRows(d.rows)) }, 'Download list (CSV)')]), d.classes.length ? (S.mode === 'cards' ? cards : tbl) : h('p', { class: 'empty' }, 'No classes yet. Choose your classes in Settings → Academic Setup, then set their fees in Fee Settings.'));
    try { const b = await api('coachingFeesByBatch', { cycle: S.cycle }); if (b.items.length) out.append(h('h2', {}, 'By batch'), table(['Batch', 'Students', 'Batch fee', 'Billed', 'Collected', 'Pending'], b.items.map((x) => h('tr', {}, h('td', {}, x.name), h('td', {}, String(x.students)), h('td', {}, x.feePaise ? money(x.feePaise) : '—'), h('td', {}, money(x.billedPaise)), h('td', {}, money(x.collectedPaise)), h('td', {}, money(x.pendingPaise)))), '')); } catch { /* the batch table is optional */ }
  }

  // ---------- Student Fees ----------
  async function studentFees(out) {
    const d = await load(); const classes = [...new Set(d.rows.map((r) => r.className))].sort((x, y) => String(x).localeCompare(String(y), 'en', { numeric: true })); const list = h('div', {});
    const paint = () => { const rows = keep(d.rows.filter((r) => !S.stClass || r.className === S.stClass)); put(list, filterBar(rows, paint, true, classes), rowTable(rows), h('p', { class: 'hint' }, rows.length + ' of ' + d.rows.length + ' students')); };
    put(out, monthBar(h('button', { type: 'button', onclick: () => dl('student-fees-' + S.cycle + '.csv', exportRows(keep(d.rows))) }, 'Download list (CSV)')), list); paint();
  }

  // ---------- one student's ledger ----------
  async function ledger(out, studentId) {
    const L = await api('coachingStudentLedger', { studentId }); const s = L.student; const t = L.totals; const open = L.charges.filter((c) => c.balancePaise > 0);
    const back = h('button', { type: 'button', onclick: () => { S.ledger = ''; S.pay = null; run(); } }, '← Back');
    const header = h('div', { class: 'fx-panel' }, h('div', { class: 'fx-row' }, h('div', {}, h('h2', { style: 'margin:.1rem 0' }, s.name), h('small', {}, s.id + ' · ' + s.className + (s.batchName ? ' · ' + s.batchName : '') + ' · ' + (s.status === 'active' ? 'Active' : s.status))),
      h('div', { class: 'row-actions' }, h('button', { class: 'gold', type: 'button', onclick: () => { S.pay = { open: true }; ledger(out, studentId); } }, 'Record payment'), h('button', { type: 'button', onclick: () => feeForm(out, L) }, 'Add exam / other fee'), (t.advancePaise > 0 || L.charges.some((c) => c.paidPaise > 0)) ? h('button', { type: 'button', onclick: () => refundForm(kit, out, L, () => ledger(out, studentId)) }, 'Refund') : null,
      open.length ? h('button', { type: 'button', disabled: !s.guardianMobile, onclick: () => remind({ studentId: s.id, lastReminderOn: s.lastReminderOn, reminderCount: s.reminderCount, guardianName: s.guardianName, name: s.name, className: s.className, guardianMobile: s.guardianMobile, balancePaise: t.outstandingPaise, prevDuePaise: 0, nextDue: t.nextDue, status: 'unpaid', overdue: open.some((c) => c.status === 'overdue') }) }, 'WhatsApp reminder') : null)),
      h('p', { class: 'hint' }, 'Guardian: ' + (s.guardianName || '—') + ' · ' + (s.guardianMobile || 'no mobile') + ' · Joined ' + dmy(s.joiningDate) + (s.joiningTime ? ' at ' + s.joiningTime : '')));
    const stats = h('div', { class: 'grid fx-grid' }, card('Agreed monthly fee', money(s.monthlyFeePaise), '', s.monthlyDiscountPaise ? 'Discount ' + money(s.monthlyDiscountPaise) + ' a month' : 'Due on day ' + s.dueDay), card('Lifetime billed', money(t.billedPaise), '', t.discountPaise || t.waivedPaise ? 'Discounts ' + money(t.discountPaise) + ' · waived ' + money(t.waivedPaise) : ''), card('Lifetime paid', money(t.paidPaise), 'good'),
      card('Outstanding', money(t.outstandingPaise), t.outstandingPaise ? 'bad' : 'good'), card('Advance credit', money(t.advancePaise), 'info'), card('Last payment', t.lastPaidOn ? dmy(t.lastPaidOn) : '—'), card('Next due date', t.outstandingPaise && t.nextDue ? dmy(t.nextDue) : '—'));
    const chargeRows = L.charges.map((c) => h('tr', {}, h('td', {}, kindLabel(c)), h('td', {}, money(c.originalAmountPaise)), h('td', {}, c.discountPaise || c.waivedPaise ? '−' + money(c.discountPaise + c.waivedPaise) : '—'), h('td', {}, money(c.amountPaise)), h('td', {}, money(c.paidPaise)), h('td', {}, money(c.balancePaise)), h('td', {}, dmy(c.dueDate)),
      h('td', {}, pill(c.status === 'unpaid' && c.paidPaise > 0 ? 'partial' : c.status, false)),
      h('td', { class: 'row-actions' }, c.balancePaise > 0 ? [h('button', { class: 'gold', type: 'button', onclick: () => { S.pay = { open: true, chargeId: c.id }; ledger(out, studentId); } }, 'Pay'), h('button', { type: 'button', onclick: () => reliefForm(out, L, c, 'discount') }, 'Discount'), h('button', { type: 'button', onclick: () => reliefForm(out, L, c, 'waiver') }, 'Waive'), h('button', { type: 'button', onclick: () => adjustForm(out, L, c) }, 'Adjust')] : h('button', { type: 'button', onclick: () => adjustForm(out, L, c) }, 'Adjust'))));
    const payRows = L.payments.map((p) => { const ok = p.status === 'posted'; return h('tr', {}, h('td', {}, dmy(p.paidOn)), h('td', {}, p.kind === 'advance-use' ? '—' : p.receiptNo), h('td', {}, money(p.amountPaise), p.advancePaise ? h('small', { class: 'fx-sub ok' }, money(p.advancePaise) + ' kept as advance') : null), h('td', {}, methodName(p.method)), h('td', {}, p.reference || '—'), h('td', {}, h('span', { class: 'pill ' + (ok ? 'paid' : 'overdue') }, ok ? 'Posted' : 'Reversed')), h('td', {}, p.note || p.reverseReason || ''),
      h('td', { class: 'row-actions' }, p.receiptNo ? h('button', { type: 'button', onclick: () => openReceipt(p.receiptNo) }, 'Receipt') : null, ok ? h('button', { type: 'button', onclick: () => { const reason = window.prompt('Why is this payment being reversed? (required, kept in the audit trail)') || ''; if (reason.trim().length < 5) return; api('tuitionPaymentReverse', { paymentId: p.id, reason }).then(() => { S.data = null; ledger(out, studentId); }).catch((e) => window.alert(failText(e))); } }, 'Reverse') : null)); });
    put(out, back, header, stats, S.pay ? h('div', { id: 'fx-form' }) : null,
      h('h2', {}, 'Month-wise fees'), table(['For', 'Original', 'Discount / waiver', 'Payable', 'Paid', 'Balance', 'Due date', 'Status', ''], chargeRows, 'No fees have been billed to this student yet.'),
      h('h2', {}, 'Payments and receipts'), table(['Date', 'Receipt', 'Amount', 'Method', 'Reference', 'Status', 'Note', ''], payRows, 'No payment has been recorded yet.'));
    if (S.pay) { const box = out.querySelector('#fx-form'); const pay = S.pay; S.pay = null; payForm(box, out, L, pay.chargeId); box.scrollIntoView && box.scrollIntoView({ block: 'nearest' }); }
  }
  const again = (out, L) => { S.data = null; return ledger(out, L.student.id); };
  function payForm(box, out, L, chargeId) {
    const key = newKey(); const open = L.charges.filter((c) => c.balancePaise > 0); const one = chargeId ? open.find((c) => c.id === chargeId) : null; const owe = open.reduce((a, c) => a + c.balancePaise, 0);
    const msg = h('p', { class: 'msg err', role: 'alert' }); const preview = h('p', { class: 'hint ok' });
    const amount = inp('amount', 'text', rupees(one ? one.balancePaise : owe), { inputmode: 'decimal' }); const apply = sel('apply', [['oldest', 'Oldest dues first (all items)'], ...(one ? [['this', 'Only ' + kindLabel(one)]] : [])], one ? 'this' : 'oldest');
    const showPreview = () => { const a = Math.round(Number(String(amount.value).replace(/[₹,\s]/g, '')) * 100); const due = apply.value === 'this' && one ? one.balancePaise : owe; if (!Number.isFinite(a) || a <= 0) { preview.textContent = ''; return; }
      preview.textContent = a > due ? money(due) + ' settles the dues and ' + money(a - due) + ' is kept as advance credit for the next fees.' : a < due ? money(a) + ' is a part payment. ' + money(due - a) + ' stays due.' : 'This clears the dues.'; };
    amount.addEventListener('input', showPreview); apply.addEventListener('change', showPreview); showPreview();
    const f = h('form', { class: 'formcard fx-form', novalidate: true, onsubmit: async (e) => { e.preventDefault(); const fd = new FormData(f); const btn = f.querySelector('button[type=submit]'); if (btn.disabled) return; btn.disabled = true; say(msg, 'Saving.');
      try { const r = await api('tuitionPaymentRecord', { studentId: L.student.id, chargeId: fd.get('apply') === 'this' && one ? one.id : '', amount: fd.get('amount'), method: fd.get('method'), paidOn: fd.get('paidOn'), reference: fd.get('reference'), note: fd.get('note'), idempotencyKey: key });
        S.data = null; await ledger(out, L.student.id); openReceipt(r.receiptNo); } catch (er) { btn.disabled = false; const errs = (er && er.details && er.details.errors) || {}; say(msg, Object.values(errs)[0] || failText(er)); } } },
      h('h2', {}, 'Record payment'), h('p', {}, L.student.name + ' · total due ' + money(owe) + (one ? ' · ' + kindLabel(one) + ' ' + money(one.balancePaise) : '')),
      h('div', { class: 'two' }, field('Amount received (₹)', amount), field('Payment method', sel('method', METHODS, 'cash'))), h('div', { class: 'two' }, field('Date received', inp('paidOn', 'date', today(), { max: today() })), field('Reference (cheque no. / UPI ref., optional)', inp('reference', 'text', '', { maxlength: 40 }))),
      field('Apply to', apply), field('Remarks (optional)', inp('note', 'text', '', { maxlength: 100 })), preview, msg,
      h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'submit' }, 'Save and get receipt'), h('button', { type: 'button', onclick: () => put(box, ) }, 'Cancel')));
    put(box, f);
  }
  function reliefForm(out, L, c, type) {
    const msg = h('p', { class: 'msg err', role: 'alert' }); const w = type === 'waiver';
    const f = h('form', { class: 'formcard fx-form', novalidate: true, onsubmit: async (e) => { e.preventDefault(); const fd = new FormData(f); say(msg, 'Saving.');
      try { await api('coachingChargeRelief', { chargeId: c.id, type, amount: fd.get('amount'), reason: fd.get('reason') }); await again(out, L); } catch (er) { say(msg, failText(er)); } } },
      h('h2', {}, w ? 'Waive fee' : 'Give discount'), h('p', {}, kindLabel(c) + ' · balance ' + money(c.balancePaise)),
      field(w ? 'Amount to waive (₹, leave empty to waive the whole balance)' : 'Discount amount (₹)', inp('amount', 'text', '', { inputmode: 'decimal' })), field('Reason (required, kept in the audit trail)', inp('reason', 'text', '', { maxlength: 200, placeholder: w ? 'Fee waived for a scholarship student' : 'Sibling discount' })), msg,
      h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'submit' }, w ? 'Waive' : 'Apply discount'), h('button', { type: 'button', onclick: () => ledger(out, L.student.id) }, 'Cancel')));
    put(out, f);
  }
  function adjustForm(out, L, c) {
    const msg = h('p', { class: 'msg err', role: 'alert' });
    const f = h('form', { class: 'formcard fx-form', novalidate: true, onsubmit: async (e) => { e.preventDefault(); const fd = new FormData(f); say(msg, 'Saving.'); try { await api('tuitionChargeAdjust', { chargeId: c.id, amount: fd.get('amount'), reason: fd.get('reason') }); await again(out, L); } catch (er) { say(msg, failText(er)); } } },
      h('h2', {}, 'Adjust amount'), h('p', {}, kindLabel(c) + ' · now ' + money(c.amountPaise) + ', already paid ' + money(c.paidPaise)), field('New payable amount (₹)', inp('amount', 'text', rupees(c.amountPaise), { inputmode: 'decimal' })),
      field('Reason (required, kept in the audit trail)', inp('reason', 'text', '', { maxlength: 200, placeholder: 'Joined mid-month, half fee' })), msg, h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'submit' }, 'Save change'), h('button', { type: 'button', onclick: () => ledger(out, L.student.id) }, 'Cancel')));
    put(out, f);
  }
  function feeForm(out, L, classes) {
    const key = newKey(); const msg = h('p', { class: 'msg err', role: 'alert' }); const cls = L ? L.student.className : '';
    const target = L ? sel('target', [['student', 'This student only (' + L.student.name + ')'], ['class', 'Every active student of ' + cls]], 'student') : sel('target', [['class', 'Every active student of the class below']], 'class');
    const classSel = L ? null : sel('className', (classes || []).map((c) => [c, c]), (classes || [])[0] || '');
    const f = h('form', { class: 'formcard fx-form', novalidate: true, onsubmit: async (e) => { e.preventDefault(); const fd = new FormData(f); const btn = f.querySelector('button[type=submit]'); if (btn.disabled) return; btn.disabled = true; say(msg, 'Saving.');
      try { const forClass = fd.get('target') === 'class'; const r = await api('coachingChargeAdd', { kind: fd.get('kind'), title: fd.get('title'), amount: fd.get('amount'), dueDate: fd.get('dueDate'), studentId: forClass ? '' : L.student.id, className: forClass ? (L ? cls : fd.get('className')) : '', idempotencyKey: key });
        S.data = null; if (L) { await ledger(out, L.student.id); window.alert(r.created ? 'Fee added.' : 'That fee was already added.'); } else { window.alert(r.created + ' student' + (r.created === 1 ? '' : 's') + ' charged' + (r.skipped ? ' (' + r.skipped + ' already had it)' : '') + '.'); run(); } }
      catch (er) { btn.disabled = false; const errs = (er && er.details && er.details.errors) || {}; say(msg, Object.values(errs)[0] || failText(er)); } } },
      h('h2', {}, 'Add exam or other fee'), h('div', { class: 'two' }, field('Fee type', sel('kind', [['exam', 'Examination fee'], ['other', 'Other fee (study material, workshop…)']], 'exam')), field('Title', inp('title', 'text', 'Examination fee', { maxlength: 60 }))),
      h('div', { class: 'two' }, field('Amount (₹)', inp('amount', 'text', '', { inputmode: 'decimal' })), field('Due date', inp('dueDate', 'date', today()))), field('Charge to', target), classSel ? field('Class', classSel) : null,
      h('p', { class: 'hint' }, 'Adding the same fee twice is blocked. Money already paid in advance settles it automatically.'), msg, h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'submit' }, 'Add fee'), h('button', { type: 'button', onclick: () => run() }, 'Cancel')));
    put(out, f);
  }

  // ---------- Payments ----------
  async function payments(out) {
    const from = inp('from', 'date', S.from); const to = inp('to', 'date', S.to, { max: today() }); const r = await api('tuitionPayments', { from: S.from, to: S.to }); const list = h('div', {});
    const paint = () => { const items = r.items.filter((p) => (!S.pq || (p.studentName + ' ' + p.receiptNo + ' ' + p.reference).toLowerCase().includes(S.pq)) && (!S.pm || p.method === S.pm) && (S.ps === 'all' || p.status === S.ps));
      const cash = items.filter((p) => p.status === 'posted' && p.kind !== 'advance-use'); const total = cash.reduce((a, p) => a + p.amountPaise, 0);
      put(list, h('div', { class: 'grid fx-grid' }, card('Cash received', money(total), 'good', cash.length + ' receipt' + (cash.length === 1 ? '' : 's')), card('Advance credit used', money(items.filter((p) => p.kind === 'advance-use' && p.status === 'posted').reduce((a, p) => a + p.amountPaise, 0)), 'info', 'Not new cash')),
        table(['Date', 'Receipt', 'Student', 'Amount', 'Method', 'Reference', 'Status', ''], items.map((p) => h('tr', {}, h('td', {}, dmy(p.paidOn)), h('td', {}, p.receiptNo || '—'), h('td', {}, p.studentName), h('td', {}, money(p.amountPaise), p.advancePaise ? h('small', { class: 'fx-sub ok' }, money(p.advancePaise) + ' advance') : null), h('td', {}, methodName(p.method)), h('td', {}, p.reference || '—'),
          h('td', {}, h('span', { class: 'pill ' + (p.status === 'posted' ? 'paid' : 'overdue') }, p.status === 'posted' ? 'Posted' : 'Reversed')), h('td', { class: 'row-actions' }, p.receiptNo ? h('button', { type: 'button', onclick: () => openReceipt(p.receiptNo) }, 'Receipt') : null, h('button', { type: 'button', onclick: () => { S.ledger = p.studentId; S.pay = null; run(); } }, 'Ledger'),
            p.status === 'posted' ? h('button', { type: 'button', onclick: () => { const reason = window.prompt('Why is this payment being reversed? (required, kept in the audit trail)') || ''; if (reason.trim().length < 5) return; api('tuitionPaymentReverse', { paymentId: p.id, reason }).then(() => { S.data = null; run(); }).catch((e) => window.alert(failText(e))); } }, 'Reverse') : null))), 'No payments in this period.')); };
    const apply = () => { if (from.value && to.value) { S.from = from.value; S.to = to.value; run(); } };
    const search = inp('pq', 'search', S.pq, { placeholder: 'Search student, receipt or reference' }); search.addEventListener('input', () => { S.pq = search.value.trim().toLowerCase(); paint(); });
    const method = sel('pm', [['', 'All methods'], ...METHODS, ['advance', 'Advance credit']], S.pm); method.addEventListener('change', () => { S.pm = method.value; paint(); });
    const status = sel('ps', [['all', 'All statuses'], ['posted', 'Posted'], ['reversed', 'Reversed']], S.ps); status.addEventListener('change', () => { S.ps = status.value; paint(); });
    put(out, h('div', { class: 'toolbar' }, h('label', {}, 'From', from), h('label', {}, 'To', to), h('button', { type: 'button', onclick: apply }, 'Show'), search, method, status), list, h('div', { id: 'fx-refunds' }, loading())); paint();
    refundsPanel(kit, S.from, S.to).then((el) => put(out.querySelector('#fx-refunds'), el)).catch((e) => put(out.querySelector('#fx-refunds'), h('p', { class: 'err' }, failText(e))));
  }

  // ---------- later phases (nothing is faked) ----------
  const later = (out, title, phase, items) => put(out, h('div', { class: 'fx-panel' }, h('h2', { style: 'margin-top:0' }, title), h('p', {}, 'This section is built in ' + phase + '. Nothing is shown here until real records exist, so no figure is ever made up.'), h('ul', { class: 'fx-list' }, items.map((x) => h('li', {}, x)))));

  // ---------- Reports ----------
  async function reports(out) {
    const d = await load(); const r = await api('tuitionReport', { cycle: S.cycle }); const owing = d.rows.filter((x) => x.balancePaise + x.prevDuePaise > 0);
    const pay = async () => { const p = await api('tuitionPayments', { from: S.cycle + '-01', to: S.cycle + '-31' }); dl('payments-' + S.cycle + '.csv', csv(['Date', 'Receipt', 'Student', 'Amount (INR)', 'Method', 'Reference', 'Status'], p.items.filter((x) => x.kind !== 'advance-use').map((x) => [x.paidOn, x.receiptNo, x.studentName, rupees(x.amountPaise), methodName(x.method), x.reference, x.status]))); };
    const klass = () => dl('class-wise-collection-' + S.cycle + '.csv', csv(['Class', 'Students', 'Monthly fee (INR)', 'Billed (INR)', 'Collected (INR)', 'Pending (INR)', 'Earlier dues (INR)', 'Paid', 'Partial', 'Unpaid', 'Overdue', 'Collection %'], d.classes.map((c) => [c.className, c.students, rupees(c.classFeePaise), rupees(c.billedPaise), rupees(c.collectedPaise), rupees(c.pendingPaise), rupees(c.prevDuePaise), c.paid, c.partial, c.unpaid, c.overdue, c.percent])));
    put(out, monthBar(), h('div', { class: 'grid fx-grid' }, card('Billed', money(d.totals.billedPaise)), card('Cash received', money(r.receiptsPaise), 'good'), card('Outstanding at month end', money(r.outstandingPaise), 'warn'), card('Earlier arrears', money(r.arrearsPaise), 'bad')),
      h('h2', {}, 'Download for ' + monthLabel(S.cycle)), h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'button', onclick: () => pay().catch((e) => window.alert(failText(e))) }, 'Payments (CSV)'), h('button', { type: 'button', onclick: klass }, 'Class-wise collection (CSV)'),
        h('button', { type: 'button', disabled: !owing.length, onclick: () => dl('outstanding-fees-' + S.cycle + '.csv', exportRows(owing)) }, 'Outstanding fees (CSV)'), h('button', { type: 'button', onclick: () => dl('student-fees-' + S.cycle + '.csv', exportRows(d.rows)) }, 'All students (CSV)')),
      h('p', { class: 'hint' }, 'These CSV files open in Excel and Google Sheets.'), reportCentre(kit));
  }

  // ---------- Fee Settings ----------
  async function feeSettings(out) {
    const classes = [...new Set([...(profile.classes || []), ...Object.keys(profile.classFees || {})])]; const inputs = {}; const msg = h('p', { class: 'msg err', role: 'alert' });
    const rows = classes.map((c) => { const i = inp('f', 'text', (profile.classFees || {})[c] ? rupees(profile.classFees[c]) : '', { inputmode: 'decimal', placeholder: 'Not set', 'aria-label': 'Monthly fee for ' + c }); inputs[c] = i; return h('div', { class: 'feerow' }, h('span', { class: 'cn' }, c), h('span', { class: 'rs' }, '₹'), i, h('small', {}, 'per student, per month')); });
    const due = inp('due', 'number', profile.defaultDueDay || 10, { min: 1, max: 28 }); const grace = inp('grace', 'number', profile.feeGraceDays || 0, { min: 0, max: 15 });
    const f = h('div', { class: 'formcard fx-form' }, h('h2', {}, 'Monthly fee for each class'), h('p', { class: 'hint' }, 'Set once. New students start with the batch fee, else the class fee, else what you type. Students already added and charges already made never change.'), classes.length ? rows : h('p', { class: 'empty' }, 'Choose your classes first in Settings → Academic Setup.'),
      h('h2', {}, 'Due date and grace'), h('div', { class: 'two' }, field('Default due day of the month (1–28)', due), field('Grace days before a fee is overdue (0–15)', grace)), h('p', { class: 'hint' }, 'A student can still have their own due day in the student form. Fees are marked overdue only after the grace days.'), msg,
      h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'button', onclick: async () => {
        const next = {}; for (const [c, p] of Object.entries(profile.classFees || {})) if (!classes.includes(c)) next[c] = p;
        for (const c of classes) { const raw = inputs[c].value.trim().replace(/[₹,\s]/g, ''); if (!raw) continue; if (!/^\d+(\.\d{1,2})?$/.test(raw) || Number(raw) <= 0 || Number(raw) > 1000000) { say(msg, 'Enter the fee for ' + c + ' as an amount in rupees, for example 1500.'); return; } next[c] = Math.round(Number(raw) * 100); }
        const dd = Number(due.value); const gg = Number(grace.value); if (!Number.isInteger(dd) || dd < 1 || dd > 28) { say(msg, 'The due day must be from 1 to 28.'); return; } if (!Number.isInteger(gg) || gg < 0 || gg > 15) { say(msg, 'Grace days must be from 0 to 15.'); return; }
        say(msg, 'Saving.'); try { await api('institutionProfileSave', { values: { classFees: next, defaultDueDay: dd, feeGraceDays: gg } }); Object.assign(profile, { classFees: next, defaultDueDay: dd, feeGraceDays: gg }); S.data = null; say(msg, 'Saved.', true); } catch (er) { say(msg, failText(er)); } } }, 'Save fee settings'),
      h('button', { type: 'button', onclick: () => feeForm(out, null, classes) }, 'Add exam or other fee for a class')));
    put(out, f, accessCard(kit));
  }
  const kit = { tuition, load, pill, kindLabel, centre, profile, pdfFromJpegs, tenantId, api, h, put, field, inp, sel, card, table, say, failText, money, rupees, dmy, monthLabel, newKey, METHODS, methodName, today, dl, csv, run, S, bar, monthBar, ist, safe, blobOf, saveBlob, receiptPdf, printCanvas, loadImage, SERIF, SANS, shiftMonth, compareRows };
  draw();
  return true;
}
