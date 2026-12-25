// Royal Executive fee receipt (Batch R1). One design only, drawn on a canvas in millimetres so every size is laid out for its own page:
// A4, A5 (default), A6, 80 mm and 58 mm thermal rolls (black and white, height follows the content) and a 1080 × 1440 px digital copy.
// The PDF is written here from the drawn pages at their exact paper size, so no browser date, page title, web address or page number
// is ever printed on it. Every figure comes from the receipt saved on the server at the time of payment.
import { qrMatrix } from './qr.mjs';

export const RECEIPT_SIZES = {
  a4: { label: 'A4 · 210 × 297 mm', w: 210, h: 297, pxmm: 11.811, base: 3.1, pad: 14, wide: true },
  a5: { label: 'A5 · 148 × 210 mm', w: 148, h: 210, pxmm: 11.811, base: 2.4, pad: 8, wide: true },
  a5l: { label: 'Half page · A5 landscape', w: 210, h: 148, pxmm: 11.811, base: 1.72, pad: 10, wide: true, cols: 3 },
  a6: { label: 'A6 · 105 × 148 mm', w: 105, h: 148, pxmm: 11.811, base: 1.95, pad: 5.5, wide: false },
  t80: { label: 'Thermal 80 mm', w: 80, h: 0, pxmm: 8, base: 2.9, pad: 3.5, wide: false, mono: true },
  t58: { label: 'Thermal 58 mm', w: 58, h: 0, pxmm: 8, base: 2.45, pad: 2.5, wide: false, mono: true },
  digital: { label: 'Digital · 1080 × 1440 px', w: 148, h: 197.333, pxmm: 1080 / 148, base: 2.4, pad: 8, wide: true },
};
export const SIZE_KEYS = Object.keys(RECEIPT_SIZES);
const C = { black: '#111722', gold: '#D6B36A', dgold: '#B89246', white: '#FFFFFF', ivory: '#F5F2E9', ink: '#171717', mute: '#64748B', paid: '#21834B', pend: '#D97706', bad: '#DC2626', line: '#E4DDCB' };
const INDIC = "'Noto Sans Bengali','Noto Sans Devanagari','Nirmala UI','Vrinda','Mangal'";
const SERIF = "'AZR Cardo','Cardo',Georgia," + INDIC + ",serif";
const SANS = "'AZR DM Sans','DM Sans'," + INDIC + ",Arial,sans-serif";

// ---------- money and words ----------
export const money = (p) => '₹' + (Number(p || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: Number(p || 0) % 100 ? 2 : 0, maximumFractionDigits: 2 });
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const w99 = (n) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : ''));
const w999 = (n) => [n >= 100 ? ONES[Math.floor(n / 100)] + ' Hundred' : '', n % 100 ? w99(n % 100) : ''].filter(Boolean).join(' ');
function indian(n) { if (!n) return 'Zero'; const o = []; const cr = Math.floor(n / 1e7); n %= 1e7; const l = Math.floor(n / 1e5); n %= 1e5; const t = Math.floor(n / 1000); n %= 1000;
  if (cr) o.push(indian(cr) + ' Crore'); if (l) o.push(w99(l) + ' Lakh'); if (t) o.push(w99(t) + ' Thousand'); if (n) o.push(w999(n)); return o.join(' '); }
export function amountInWords(paise) { const p = Math.max(0, Math.round(Number(paise) || 0)); const r = Math.floor(p / 100); const ps = p % 100; return indian(r) + ' Rupee' + (r === 1 ? '' : 's') + (ps ? ' and ' + w99(ps) + ' Paise' : '') + ' Only'; }
const dmy = (s) => (s ? String(s).split('-').reverse().join('-') : '');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthName = (c) => (/^\d{4}-\d{2}$/.test(c || '') ? MON[Number(c.slice(5, 7)) - 1] + ' ' + c.slice(0, 4) : '');
const clean = (v) => (v === undefined || v === null || Number.isNaN(v) ? '' : String(v).replace(/\s+/g, ' ').trim());
export const maskMobile = (m, mode) => { const d = clean(m); if (!d || mode === 'hide') return ''; if (mode === 'show') return d; const digits = d.replace(/\D/g, ''); return digits.length > 4 ? 'XXXXXX' + digits.slice(-4) : ''; };

// ---------- what the receipt says: status and the method-specific payment rows ----------
const UPI_APP = { gpay: 'Google Pay', phonepe: 'PhonePe', paytm: 'Paytm', bhim: 'BHIM', amazonpay: 'Amazon Pay', bank_app: 'Bank app' };
const NET = { visa: 'Visa', mastercard: 'Mastercard', rupay: 'RuPay', amex: 'Amex' };
const METHOD = { cash: 'Cash', upi: 'UPI', bank: 'Bank Transfer', cheque: 'Cheque', debit_card: 'Debit Card', credit_card: 'Credit Card', other: 'Other', advance: 'Advance credit' };
export function statusOf(r) {
  if (r.kind === 'ack') { if (r.status === 'bounced') return ['CHEQUE BOUNCED', C.bad]; if (['failed', 'cancelled'].includes(r.status)) return [r.status.toUpperCase(), C.bad]; return [r.pendingKind === 'clearance' ? 'PENDING CLEARANCE' : 'PENDING VERIFICATION', C.pend]; }
  if (r.status === 'reversed') return ['REVERSED', C.bad]; if (r.status === 'refunded') return ['REFUNDED', C.bad];
  const s = r.payStatus || ((r.balanceAfterPaise || 0) > 0 ? 'partial' : 'paid');
  return s === 'advance' ? ['ADVANCE PAYMENT', C.paid] : s === 'partial' ? ['PARTIALLY PAID', C.pend] : ['PAID', C.paid];
}
// Verification wording: only a payment confirmed with the Verify step says "Verified". A UTR typed in when the payment was recorded is the
// centre's own record, so it says so. Account numbers are never printed in full.
const maskAcct = (v) => clean(v).replace(/\d{5,}/g, (m) => 'XXXX' + m.slice(-4));
function verification(r, d) { if (r.kind === 'ack') return r.status === 'pending' ? 'Pending verification' : ''; if (d.verifiedOn) return 'Verified on ' + dmy(d.verifiedOn); return d.utr || r.reference ? 'Reference recorded by centre' : ''; }
export function paymentRows(r) {
  const d = r.details || {}; const rows = [['Payment method', METHOD[r.method] || clean(r.method).toUpperCase()]]; const add = (k, v) => { const t = clean(v); if (t && !/^(undefined|null|nan)$/i.test(t)) rows.push([k, t]); };
  add(r.kind === 'ack' ? 'Received on' : 'Payment date', dmy(r.paidOn));
  if (r.method === 'upi') { add('UPI app', UPI_APP[d.app]); add('UTR / RRN', d.utr || r.reference); add('Received in', maskAcct(d.account)); add('Verification', verification(r, d)); }
  else if (r.method === 'bank') { add('Transfer type', d.mode && d.mode !== 'other' ? d.mode.toUpperCase() : ''); add('Bank name', d.senderBank); add('Transaction reference', d.utr || r.reference); add('Received in', maskAcct(d.account)); add('Verification', verification(r, d)); }
  else if (r.method === 'cheque') { add('Cheque number', d.chequeNo || r.reference); add('Cheque date', dmy(d.chequeDate)); add('Bank name', d.bankName); add('Clearance status', d.chequeStatus === 'cleared' || (r.kind !== 'ack' && !d.chequeStatus) ? 'Cleared' + (d.clearedOn ? ' on ' + dmy(d.clearedOn) : '') : d.chequeStatus === 'bounced' ? 'Bounced' : d.chequeStatus === 'deposited' ? 'Deposited, pending clearance' : 'Received, pending clearance'); }
  else if (r.method === 'debit_card' || r.method === 'credit_card') { add('Card network', NET[d.network]); add('Card', d.last4 ? 'XXXX XXXX XXXX ' + d.last4 : ''); add('Transaction reference', d.posRef || r.reference); add('Verification', d.verifiedOn ? 'Verified on ' + dmy(d.verifiedOn) : r.kind === 'ack' ? 'Pending verification' : ''); }
  else if (r.method === 'other') { add('Paid by', d.description); add('Reference', d.reference || r.reference); }
  else if (r.method !== 'cash') add('Reference', r.reference);
  add('Received by', d.receivedBy || r.collectedBy); add('Remarks', r.note);
  return rows;
}
function feeRows(r) {
  return (r.lines || []).map((l, i) => {
    const kind = l.kind || (/^Fee \d{4}-\d{2}$/.test(l.label || '') ? 'monthly' : /advance/i.test(l.label || '') ? 'advance' : '');
    const period = l.period || ((/^Fee (\d{4}-\d{2})$/.exec(l.label || '') || [])[1] || '');
    const cat = l.category || (kind === 'monthly' ? 'Monthly tuition fee' : clean(l.label));
    const desc = kind === 'advance' ? 'Kept for future fees' : clean(l.title && l.title !== cat ? l.title : '');
    return { no: i + 1, cat, desc, period: kind === 'advance' ? '' : monthName(period), orig: l.originalPaise ?? null, disc: l.discountPaise || 0, late: l.latePaise || 0, net: l.netPaise ?? null, paid: l.amountPaise || 0 };
  });
}

// ---------- fonts and images ----------
let fontsP = null;
export function ensureReceiptFonts(texts = []) {
  if (typeof document === 'undefined') return Promise.resolve();
  if (!fontsP && typeof FontFace === 'function') fontsP = Promise.all([['AZR Cardo', 'cardo-700.woff', '700'], ['AZR Cardo', 'cardo-400.woff', '400'], ['AZR DM Sans', 'dmsans-var.woff', '100 1000']].map(([f, file, weight]) =>
    new FontFace(f, 'url(' + new URL('./fonts/' + file, import.meta.url).href + ')', { weight }).load().then((x) => document.fonts.add(x)).catch(() => null)));
  const jobs = [fontsP];
  if (texts.some((t) => /[ঀ-৿ऀ-ॿ]/.test(String(t || '')))) {
    if (!document.querySelector('link[data-rx-indic]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400;600;700&family=Noto+Sans+Devanagari:wght@400;600;700&display=swap'; l.setAttribute('data-rx-indic', '1'); document.head.append(l); }
    jobs.push(document.fonts.load('600 20px "Noto Sans Bengali"'), document.fonts.load('600 20px "Noto Sans Devanagari"'));
  }
  return Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, 5000))]).catch(() => null);
}
const loadImg = (src) => new Promise((res) => { if (!src) { res(null); return; } const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });

// ---------- layout ----------
// Each part of the receipt is a block that knows its height for a given width and draws itself. Blocks are placed on pages; a table row
// that does not fit moves to the next page with the table heading repeated. Thermal rolls are one long page as tall as the content.
function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
function wrap(g, text, maxW) { const words = clean(text).split(' '); const out = []; let cur = ''; for (const w of words) { const t = cur ? cur + ' ' + w : w; if (!cur || g.measureText(t).width <= maxW) cur = t; else { out.push(cur); cur = w; } } if (cur) out.push(cur); return out; }
function fit(g, text, maxW) { let t = clean(text); if (g.measureText(t).width <= maxW) return t; while (t.length > 1 && g.measureText(t + '…').width > maxW) t = t.slice(0, -1); return t + '…'; }
const F = (g, weight, size, fam) => { g.font = weight + ' ' + size + 'px ' + fam; };
const spaced = (g, px) => { if ('letterSpacing' in g) g.letterSpacing = px + 'px'; };
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

function buildBlocks(r, S, img, copy) {
  const b = S.base; const mono = !!S.mono; const wide = S.wide; const L = r.layout || {}; const brand = r.brand || { name: r.institutionName, address: (r.centre || {}).address, phone: (r.centre || {}).mobile, email: (r.centre || {}).email };
  const ink = mono ? '#000' : C.ink; const mute = mono ? '#000' : C.mute; const gold = mono ? '#000' : C.dgold; const isAck = r.kind === 'ack'; const [stText, stCol] = statusOf(r);
  const blocks = []; const add = (blk) => blocks.push(blk);
  const lineH = b * 1.45;
  // A. Centre header
  add({ key: 'header', measure: (g, W) => {
    const logoS = img.logo ? (wide ? b * 7.2 : mono ? b * 6 : b * 5.6) : 0; let ns = b * (wide ? 2.3 : 1.9); F(g, 700, ns, SERIF);
    const rightW = wide && !mono ? Math.max(W * 0.27, b * 16) : 0; // Batch 21e: receipt number, date and time on the right of the header
    const tw = wide ? W - (logoS ? logoS + b * 3.2 : 0) - S.pad * 2 - rightW : W - S.pad * 2; let nameLines = wrap(g, brand.name || '', tw);
    if (nameLines.length > 2) { ns *= 0.82; F(g, 700, ns, SERIF); nameLines = wrap(g, brand.name || '', tw).slice(0, 3); } // a long name gets a slightly smaller size and a third line instead of being cut
    const contact = [brand.phone, brand.email, brand.website].map(clean).filter(Boolean);
    F(g, 400, b * 0.92, SANS); const addr = wrap(g, brand.address || '', tw).slice(0, 2); const cl = wrap(g, contact.join('  ·  '), tw).slice(0, 2);
    const textH = nameLines.length * ns * 1.09 + (clean(brand.tagline) ? b * 1.5 : 0) + (clean(brand.owner) ? b * 1.45 : 0) + (addr.length + cl.length) * b * 1.3;
    const h = wide ? Math.max(logoS, textH) + b * 4 : (logoS ? logoS + b * 2.6 : 0) + textH + b * 3.2;
    return { h: Math.max(h, rightW ? b * 11 : 0), nameLines, addr, cl, logoS, tw, ns, rightW };
  }, draw: (g, x, y, W, m) => {
    if (!mono) { g.fillStyle = C.black; g.fillRect(0, y, W, m.h); g.fillStyle = C.gold; g.fillRect(0, y + m.h - b * 0.28, W, b * 0.28); }
    const fg = mono ? '#000' : C.white; const sub = mono ? '#000' : '#C9CED8'; let ty; let tx; const center = !wide;
    if (m.logoS) { const k = Math.min(m.logoS / img.logo.height, (mono ? m.logoS * 1.6 : m.logoS) / img.logo.width); const lw = img.logo.width * k; const lh = img.logo.height * k;
      const lx = wide ? S.pad : (W - lw) / 2; const ly = wide ? y + (m.h - lh) / 2 : y + b * 1.6;
      if (!mono) { const cx = lx + lw / 2; const cy = ly + lh / 2; const rad = Math.max(lw, lh) / 2 + b * 0.9; // the logo sits in a white disc with a double gold ring
        g.fillStyle = C.white; g.beginPath(); g.arc(cx, cy, rad, 0, Math.PI * 2); g.fill(); g.strokeStyle = C.gold; g.lineWidth = b * 0.22; g.stroke();
        g.lineWidth = b * 0.07; g.beginPath(); g.arc(cx, cy, rad + b * 0.45, 0, Math.PI * 2); g.stroke(); }
      if (mono) g.filter = 'grayscale(1)'; g.drawImage(img.logo, lx, ly, lw, lh); g.filter = 'none'; }
    if (wide) { tx = S.pad + (m.logoS ? m.logoS + b * 3.2 : 0); const textH = m.nameLines.length * m.ns * 1.09 + (clean(brand.tagline) ? b * 1.5 : 0) + (clean(brand.owner) ? b * 1.45 : 0) + (m.addr.length + m.cl.length) * b * 1.3; ty = y + (m.h - textH) / 2 + b * 1.9; }
    else { tx = W / 2; ty = y + (m.logoS ? b * 1.6 + m.logoS + b * 0.9 + b * 1.9 : b * 2.6); }
    g.textAlign = center ? 'center' : 'left'; g.textBaseline = 'alphabetic';
    g.fillStyle = mono ? '#000' : C.gold; F(g, 700, m.ns, SERIF); for (const l of m.nameLines) { g.fillText(l, tx, ty); ty += m.ns * 1.09; }
    ty -= b * 0.6; if (clean(brand.tagline)) { F(g, 'italic 400', b * 1.05, SERIF); g.fillStyle = mono ? '#000' : C.gold; g.fillText(fit(g, brand.tagline, m.tw), tx, ty + b * 0.6); ty += b * 1.5; }
    if (clean(brand.owner)) { F(g, 600, b * 0.98, SANS); g.fillStyle = mono ? '#000' : '#EFE6CF'; g.fillText(fit(g, brand.owner, m.tw), tx, ty + b * 0.85); ty += b * 1.45; }
    F(g, 400, b * 0.92, SANS); g.fillStyle = sub; for (const l of [...m.addr, ...m.cl]) { ty += b * 1.3; g.fillText(l, tx, ty); }
    g.textAlign = 'left'; void fg;
    if (m.rightW) { const rx = W - S.pad; let ry = y + m.h / 2 - b * 2.6; g.textAlign = 'right';
      F(g, 700, b * 0.86, SANS); spaced(g, b * 0.32); g.fillStyle = C.gold; g.fillText(isAck ? 'ACKNOWLEDGEMENT' : 'FEE RECEIPT', rx, ry); spaced(g, 0);
      ry += b * 3.1; F(g, 700, b * 2.35, SANS); g.fillStyle = C.white; g.fillText(fit(g, r.receiptNo, m.rightW), rx, ry);
      ry += b * 1.9; F(g, 400, b * 0.92, SANS); g.fillStyle = '#C9CED8'; g.fillText(dmy(r.paidOn) + (r.time ? '  ·  ' + r.time : ''), rx, ry); g.textAlign = 'left'; }
  } });
  // B. Title, number, date, status
  const headNo = wide && !mono; const tLine = headNo ? b * 4.7 : wide ? b * 6.6 : b * 10.6;
  add({ key: 'title', measure: () => ({ h: tLine + b * 0.2 }), draw: (g, x, y, W) => {
    const top = y + b * 2.6; g.textBaseline = 'alphabetic';
    const title = isAck ? 'PAYMENT ACKNOWLEDGEMENT' : 'FEE PAYMENT RECEIPT';
    const meta = [(isAck ? 'Ack. No. ' : 'Receipt No. ') + r.receiptNo, 'Date ' + dmy(r.paidOn), r.time ? 'Time ' + r.time : ''].filter(Boolean);
    // Batch 21e: the status is a rubber stamp (double outline, slightly tilted) instead of a flat pill.
    const pill = (px, py, align) => { F(g, 800, b * 1.02, SANS); spaced(g, b * 0.22); const tw = g.measureText(stText).width + b * 3.2; const ph = b * 2.7; const left = align === 'right' ? px - tw : align === 'center' ? px - tw / 2 : px;
      g.save(); g.translate(left + tw / 2, py + ph / 2); g.rotate(mono ? 0 : -0.07); g.globalAlpha = mono ? 1 : 0.92; const col = mono ? '#000' : stCol;
      g.strokeStyle = col; g.lineWidth = b * 0.2; rr(g, -tw / 2, -ph / 2, tw, ph, b * 0.5); g.stroke(); g.lineWidth = b * 0.07; rr(g, -tw / 2 + b * 0.38, -ph / 2 + b * 0.38, tw - b * 0.76, ph - b * 0.76, b * 0.3); g.stroke();
      g.fillStyle = col; g.textAlign = 'center'; g.fillText(stText, 0, b * 0.36); g.restore(); spaced(g, 0); g.textAlign = 'left'; return ph; };
    const copyText = ''; // R2: receipts never carry an original/duplicate label; a reprint is the same receipt.
    if (wide) {
      F(g, 700, b * 1.35, SANS); spaced(g, b * 0.32); g.fillStyle = gold; g.fillText(title, S.pad, top); spaced(g, 0);
      if (!headNo) { F(g, 500, b * 0.98, SANS); g.fillStyle = ink; g.fillText(meta.join('   ·   '), S.pad, top + b * 2); }
      pill(W - S.pad, top - b * (headNo ? 1.9 : 2.0), 'right');
      F(g, 600, b * 0.72, SANS); g.fillStyle = mute; spaced(g, b * 0.2); g.textAlign = 'right'; g.textAlign = headNo ? 'left' : 'right'; if (isAck) g.fillText('NOT A FEE RECEIPT', headNo ? S.pad : W - S.pad, headNo ? top + b * 1.55 : top + b * 2.2); g.textAlign = 'left'; spaced(g, 0);
    } else {
      g.textAlign = 'center'; F(g, 700, b * 1.2, SANS); spaced(g, b * 0.25); g.fillStyle = gold; g.fillText(title, W / 2, top); spaced(g, 0);
      F(g, 500, b * 0.92, SANS); g.fillStyle = ink; g.fillText(meta[0], W / 2, top + b * 1.7); g.fillText(meta.slice(1).join(' · '), W / 2, top + b * 3.1);
      pill(W / 2, top + b * 4.0, 'center'); F(g, 600, b * 0.72, SANS); g.fillStyle = mute; g.textAlign = 'center'; if (isAck) g.fillText('NOT A FEE RECEIPT', W / 2, top + b * 7.6); void copyText; g.textAlign = 'left';
    }
    g.strokeStyle = mono ? '#000' : C.gold; g.lineWidth = b * 0.08; if (mono) g.setLineDash([b * 0.5, b * 0.4]); g.beginPath(); g.moveTo(S.pad, y + tLine); g.lineTo(W - S.pad, y + tLine); g.stroke(); g.setLineDash([]);
  } });
  // C. Student
  const sRows = [['Student name', r.studentName], L.showStudentId === false ? null : ['Student ID', r.studentCode || r.studentId], ['Admission no.', r.admissionNo], ['Class', r.className], L.showBatch === false ? null : ['Batch', r.batchName],
    L.showGuardian === false ? null : ['Guardian', r.guardianName], L.showGuardian === false ? null : ['Guardian contact', maskMobile(r.guardianMobile, L.guardianMobile || 'mask')]].filter((x) => x && clean(x[1]));
  if (sRows.length) add(gridBlock('Student details', sRows, { b, S, ink, mute, gold, mono, cols: S.cols || (wide ? 2 : 1) }));
  // D. Fee particulars
  const rows = feeRows(r);
  if (rows.length) {
    const showDisc = rows.some((x) => x.disc > 0); const showLate = rows.some((x) => x.late > 0); const showPeriod = rows.some((x) => x.period); const showFee = showDisc || showLate || rows.some((x) => x.orig != null && x.orig !== x.paid);
    const cols = wide ? [['No.', 0.07, 'left'], ['Fee particulars', 0, 'left'], ...(showPeriod ? [['Fee period', 0.15, 'left']] : []), ...(showFee ? [['Fee', 0.13, 'right']] : []), ...(showDisc ? [['Discount', 0.12, 'right']] : []), ...(showLate ? [['Late fee', 0.11, 'right']] : []), [showFee ? 'Paid now' : 'Amount', 0.15, 'right']] : null;
    const head = { key: 'thead', keepWithNext: true, measure: () => ({ h: b * (S.mono ? 2.6 : 3) + b * 0.8 }), draw: (g, x, y, W) => {
      const yy = y + b * 0.8; if (!mono) { g.fillStyle = C.black; rr(g, S.pad, yy, W - S.pad * 2, b * 3, b * 0.4); g.fill(); } else { g.strokeStyle = '#000'; g.lineWidth = b * 0.12; g.beginPath(); g.moveTo(S.pad, yy); g.lineTo(W - S.pad, yy); g.moveTo(S.pad, yy + b * 2.6); g.lineTo(W - S.pad, yy + b * 2.6); g.stroke(); }
      F(g, 700, b * 0.82, SANS); spaced(g, b * 0.1); g.fillStyle = mono ? '#000' : C.gold; const by = yy + (mono ? b * 1.75 : b * 1.95);
      if (cols) colsX(cols, W, S.pad).forEach(([t, cx, al]) => { g.textAlign = al; g.fillText(t.toUpperCase(), cx, by); });
      else { g.textAlign = 'left'; g.fillText('FEE PARTICULARS', S.pad + b * 0.8, by); g.textAlign = 'right'; g.fillText('AMOUNT', W - S.pad - b * 0.8, by); }
      g.textAlign = 'left'; spaced(g, 0);
    } };
    add({ ...head, table: true });
    rows.forEach((row, i) => add({ key: 'row', table: true, repeat: head, measure: (g, W) => {
      if (cols) { const cw = colsX(cols, W, S.pad)[1][3]; F(g, 600, b, SANS); const l1 = wrap(g, row.cat, cw); F(g, 400, b * 0.85, SANS); const l2 = row.desc ? wrap(g, row.desc, cw) : []; return { h: b * 1.0 + l1.length * lineH + l2.length * b * 1.25 + b * 0.9, l1, l2 }; }
      F(g, 600, b, SANS); const w = W - S.pad * 2 - b * 9; const l1 = wrap(g, row.no + '. ' + row.cat, w); const extra = [row.period, row.desc, row.orig != null && row.orig !== row.paid ? 'Fee ' + money(row.orig) : '', row.disc ? 'Discount ' + money(row.disc) : '', row.late ? 'Late fee ' + money(row.late) : ''].filter(Boolean);
      return { h: b * 0.9 + l1.length * lineH + extra.length * b * 1.25 + b * 0.7, l1, extra };
    }, draw: (g, x, y, W, m) => {
      if (!mono && i % 2 === 1) { g.fillStyle = C.ivory; g.fillRect(S.pad, y, W - S.pad * 2, m.h); }
      g.strokeStyle = mono ? '#000' : C.line; g.lineWidth = b * 0.06; if (mono) g.setLineDash([b * 0.3, b * 0.3]); g.beginPath(); g.moveTo(S.pad, y + m.h); g.lineTo(W - S.pad, y + m.h); g.stroke(); g.setLineDash([]);
      const base = y + b * 0.9 + b * 1.05; g.fillStyle = ink;
      if (cols) { const X = colsX(cols, W, S.pad); let cy = base; F(g, 600, b, SANS); m.l1.forEach((l) => { g.fillText(l, X[1][1], cy); cy += lineH; }); F(g, 400, b * 0.85, SANS); g.fillStyle = mute; m.l2.forEach((l) => { g.fillText(l, X[1][1], cy - b * 0.2); cy += b * 1.25; });
        F(g, 500, b, SANS); g.fillStyle = ink; for (const [t, cx, al] of X) { const v = t === 'No.' ? String(row.no) : t === 'Fee period' ? row.period : t === 'Fee' ? money(row.orig ?? row.net ?? row.paid) : t === 'Discount' ? (row.disc ? '− ' + money(row.disc) : '') : t === 'Late fee' ? (row.late ? money(row.late) : '') : t === 'Amount' || t === 'Paid now' ? money(row.paid) : null;
          if (v === null || v === '') continue; g.textAlign = al; if (t === 'Amount' || t === 'Paid now') F(g, 700, b, SANS); g.fillText(v, cx, base); F(g, 500, b, SANS); } g.textAlign = 'left'; }
      else { let cy = base; F(g, 600, b, SANS); m.l1.forEach((l) => { g.fillText(l, S.pad + b * 0.8, cy); cy += lineH; }); F(g, 400, b * 0.85, SANS); g.fillStyle = mute; m.extra.forEach((l) => { g.fillText(l, S.pad + b * 0.8 + b * 1.4, cy - b * 0.2); cy += b * 1.25; });
        F(g, 700, b, SANS); g.fillStyle = ink; g.textAlign = 'right'; g.fillText(money(row.paid), W - S.pad - b * 0.8, base); g.textAlign = 'left'; }
    } }));
  }
  // E. Financial summary. For the fees on this receipt: total payable - discount - paid before - received now = remaining. Older receipts that did not
  // keep those details show the amounts they did keep. The amount received is the largest figure, with its words just beneath it.
  const sum = []; let remaining = r.balanceAfterPaise || 0; let otherDue = 0;
  if (!isAck) {
    const fl = (r.lines || []).filter((l) => l.kind !== 'advance'); const itemised = fl.length > 0 && fl.every((l) => l.dueBeforePaise != null && (l.netPaise != null || l.originalPaise != null));
    const tot = (f) => fl.reduce((t, l) => t + (Number(f(l)) || 0), 0);
    if (itemised) {
      const orig = tot((l) => l.originalPaise ?? l.netPaise); const disc = tot((l) => l.discountPaise || 0); const net = tot((l) => l.netPaise ?? ((l.originalPaise || 0) - (l.discountPaise || 0)));
      const before = Math.max(0, net - tot((l) => l.dueBeforePaise)); remaining = Math.max(0, tot((l) => l.dueBeforePaise) - tot((l) => l.amountPaise)); otherDue = Math.max(0, (r.balanceAfterPaise || 0) - remaining);
      sum.push(['Total payable', money(orig)]); if (disc > 0) sum.push(['Discount / concession', '− ' + money(disc)]); if (before > 0) sum.push(['Previously paid', '− ' + money(before)]);
    } else {
      const payable = r.payableBeforePaise > 0 ? r.payableBeforePaise : (r.amountPaise || 0) - (r.advancePaise || 0) + (r.balanceAfterPaise || 0); if (payable > 0) sum.push(['Total payable', money(payable)]);
    }
    if ((r.advancePaise || 0) > 0) sum.push(['Kept as advance', money(r.advancePaise)]);
    if ((r.advanceTotalPaise || 0) > (r.advancePaise || 0)) sum.push(['Advance credit available', money(r.advanceTotalPaise)]);
    if (otherDue > 0) sum.push(['Other fees still due', money(otherDue)]);
    if (wide && r.nextDueDate && remaining + otherDue > 0) sum.push(['Next payment due', dmy(r.nextDueDate), 'due']);

  }
  const remCol = mono ? '#000' : remaining > 0 ? C.bad : C.paid;
  add({ key: 'summary', gap: true, measure: (g, W) => {
    const inner = W - S.pad * 2; const rw = wide && sum.length ? inner * 0.44 - b * 1.6 : inner - b * 2.8; F(g, 'italic 400', b * 0.92, SERIF); const words = wrap(g, (r.amountWords || amountInWords(r.amountPaise)), rw);
    const right = b * 2.0 + b * 3.3 + words.length * b * 1.3 + (isAck ? 0 : b * 2.0); const left = sum.length * b * 1.75;
    return { h: b * 1.0 + (wide ? Math.max(left + b * 0.6, right) : left + (sum.length ? b * 0.8 : 0) + right) + b * 2.2, words, rw };
  }, draw: (g, x, y, W, m) => {
    const top = y + b * 1.0; const h = m.h - b * 1.0; const inner = W - S.pad * 2;
    // Batch 21e: a dark navy card with a gold edge; figures in white, the amount received large and green, the balance red or "Fully paid".
    const mute = mono ? '#000' : '#AEB6C6'; const ink = mono ? '#000' : C.white;
    if (!mono) { const gr = g.createLinearGradient(S.pad, top, S.pad + inner, top + h); gr.addColorStop(0, '#0E1424'); gr.addColorStop(1, '#1B2540'); g.fillStyle = gr; rr(g, S.pad, top, inner, h, b * 0.8); g.fill();
      g.strokeStyle = C.gold; g.lineWidth = b * 0.1; rr(g, S.pad, top, inner, h, b * 0.8); g.stroke(); g.fillStyle = C.gold; g.fillRect(S.pad, top + b * 0.8, b * 0.35, h - b * 1.6); } else { g.strokeStyle = '#000'; g.lineWidth = b * 0.12; rr(g, S.pad, top, inner, h, b * 0.3); g.stroke(); }
    const lx = S.pad + b * 1.6; const lr = wide ? S.pad + inner * 0.5 : W - S.pad - b * 1.2; let ly = top + b * 2.3;
    for (const [k, v, tag] of sum) { if (tag === 'due' && !mono) { g.fillStyle = 'rgba(214,179,106,0.16)'; rr(g, lx - b * 0.6, ly - b * 1.25, lr - lx + b * 1.2, b * 1.85, b * 0.4); g.fill(); }
      F(g, tag === 'due' ? 700 : 400, b * 0.95, SANS); g.fillStyle = tag === 'due' ? (mono ? '#000' : C.gold) : mute; g.textAlign = 'left'; g.fillText(k, lx, ly); F(g, tag === 'due' ? 700 : 600, b * 0.95, SANS); g.fillStyle = tag === 'due' ? (mono ? '#000' : '#F87171') : ink; g.textAlign = 'right'; g.fillText(v, lr, ly); g.textAlign = 'left'; ly += b * 1.75; }
    if (wide && sum.length) { g.strokeStyle = mono ? '#000' : C.line; g.lineWidth = b * 0.06; g.beginPath(); g.moveTo(S.pad + inner * 0.53, top + b * 1.1); g.lineTo(S.pad + inner * 0.53, top + h - b * 1.1); g.stroke(); }
    const bx = wide && sum.length ? S.pad + inner * 0.56 : lx; let by = wide ? top + b * 2.3 : ly + (sum.length ? b * 0.6 : 0);
    F(g, 700, b * 0.8, SANS); spaced(g, b * 0.18); g.fillStyle = mono ? '#000' : C.dgold; g.fillText(isAck ? 'AMOUNT RECEIVED (PENDING)' : 'AMOUNT RECEIVED', bx, by); spaced(g, 0);
    by += b * 3.3; F(g, 700, b * (wide ? 2.9 : 2.6), SANS); g.fillStyle = mono ? '#000' : isAck ? '#FBBF24' : '#34D399'; g.fillText(money(r.amountPaise), bx, by);
    F(g, 'italic 400', b * 0.92, SERIF); g.fillStyle = mono ? '#000' : '#EFE6CF'; m.words.forEach((l) => { by += b * 1.3; g.fillText(l, bx, by); });
    if (!isAck) { by += b * 2.0; if (remaining > 0 || otherDue > 0) { F(g, 500, b * 0.95, SANS); g.fillStyle = mute; const lab = 'Remaining balance  '; g.fillText(lab, bx, by); const lw = g.measureText(lab).width; F(g, 700, b * 1.05, SANS); g.fillStyle = mono ? '#000' : '#F87171'; g.fillText(money(remaining), bx + lw, by); }
      else { F(g, 700, b * 1.0, SANS); g.fillStyle = mono ? '#000' : '#34D399'; g.fillText('✓  Fully paid. Nothing is due.', bx, by); } }
  } });
  // E2. Next payment reminder (Batch 21e). Only when something is still due.
  if (!isAck && !wide && r.nextDueDate && remaining + otherDue > 0) add({ key: 'note', measure: () => ({ h: b * 7.6 }), draw: (g, x, y, W) => {
    const top = y + b * 1.0; const h = b * 6.4; const inner = W - S.pad * 2; g.strokeStyle = mono ? '#000' : C.gold; g.lineWidth = b * 0.1; if (mono) g.setLineDash([b * 0.4, b * 0.3]); rr(g, S.pad, top, inner, h, b * 0.5); g.stroke(); g.setLineDash([]);
    if (!mono) { g.fillStyle = 'rgba(214,179,106,0.10)'; rr(g, S.pad, top, inner, h, b * 0.5); g.fill(); }
    F(g, 700, b * 0.78, SANS); spaced(g, b * 0.22); g.fillStyle = gold; g.fillText('NEXT PAYMENT DUE', S.pad + b * 1.2, top + b * 1.65); spaced(g, 0);
    F(g, 700, b * 1.45, SANS); g.fillStyle = mono ? '#000' : C.bad; g.fillText(dmy(r.nextDueDate), S.pad + b * 1.2, top + b * 3.6);
    F(g, 500, b * 0.9, SANS); g.fillStyle = ink; g.fillText(fit(g, 'Please pay ' + money(remaining + otherDue) + ' on or before this date.', inner - b * 2.4), S.pad + b * 1.2, top + b * 5.3);
  } });
  // F. Payment information
  add(gridBlock('Payment information', paymentRows(r), { b, S, ink, mute, gold, mono, cols: S.cols || (wide ? 2 : 1), badge: METHOD[r.method] || '' }));
  if (isAck) add(noteBlock(r.pendingKind === 'clearance' ? 'This cheque is pending clearance. The fee is not marked as paid and an official receipt will be issued after the bank clears the cheque.' : 'This payment is pending verification. The fee is not marked as paid and an official receipt will be issued after the payment is verified.', { b, S, col: mono ? '#000' : C.pend }));
  if (r.status === 'reversed' && r.reverseReason) add(noteBlock('Reversed: ' + r.reverseReason, { b, S, col: mono ? '#000' : C.bad }));
  // G. Verification QR, signature and seal
  // The signatory box is always there, with a line to sign by hand when no signature is uploaded.
  const signName = clean(L.signName) || clean(brand.owner); const hasSign = true; const qr = r.verifyUrl && !isAck ? qrMatrix(r.verifyUrl) : null;
  if (hasSign || qr) add({ key: 'auth', measure: () => ({ h: (wide ? b * 10.4 : (qr ? b * 11.6 : 0) + (hasSign ? b * 9.5 : 0)) + b * 1.0 }), draw: (g, x, y, W) => {
    const top = y + b * 0.9; const qs = wide ? b * 9.4 : b * 9.4;
    if (qr) { const qx = wide ? S.pad + b * 0.6 : (W - qs) / 2; if (!mono) { g.strokeStyle = C.gold; g.lineWidth = b * 0.14; rr(g, qx - b * 0.55, top - b * 0.55, qs + b * 1.1, qs + b * 1.1, b * 0.5); g.stroke(); } drawQR(g, qr, qx, top, qs); F(g, 600, b * 0.78, SANS); g.fillStyle = mute; g.textAlign = wide ? 'left' : 'center';
      if (wide) { g.fillStyle = ink; g.fillText('Scan to verify this receipt', qx + qs + b * 1.2, top + b * 2.6); F(g, 400, b * 0.76, SANS); g.fillStyle = mute; g.fillText('Receipt ' + r.receiptNo, qx + qs + b * 1.2, top + b * 3.9); g.fillText('azizschoolmanagementsystem.com/verify', qx + qs + b * 1.2, top + b * 5.1); g.fillText('The scan shows the amount and whether the receipt is genuine.', qx + qs + b * 1.2, top + b * 6.3); }
      else g.fillText('Scan to verify', W / 2, top + qs + b * 1.2); g.textAlign = 'left'; }
    if (hasSign) { const sw = wide ? Math.min(b * 22, W * 0.36) : W - S.pad * 2; const sx = wide ? W - S.pad - sw : S.pad; const sy = wide ? top : top + (qr ? b * 10.5 : 0); const cx = sx + sw / 2; const lineY = sy + b * 6.4;
      if (img.seal) { const s = b * 7.2; const k = Math.min(s / img.seal.width, s / img.seal.height); g.globalAlpha = mono ? 0.5 : 0.85; if (mono) g.filter = 'grayscale(1)'; g.drawImage(img.seal, sx + (wide ? b * 0.2 : sw * 0.08), sy - b * 0.2, img.seal.width * k, img.seal.height * k); g.globalAlpha = 1; g.filter = 'none'; }
      if (img.sign) { const k = Math.min(b * 12 / img.sign.width, b * 4.6 / img.sign.height); const w = img.sign.width * k; const hh = img.sign.height * k; if (mono) g.filter = 'grayscale(1)'; g.drawImage(img.sign, cx - w / 2, lineY - hh - b * 0.2, w, hh); g.filter = 'none'; }
      g.strokeStyle = mono ? '#000' : C.dgold; g.lineWidth = b * 0.08; g.beginPath(); g.moveTo(cx - b * 7, lineY); g.lineTo(cx + b * 7, lineY); g.stroke();
      g.textAlign = 'center'; F(g, 600, b * 0.9, SANS); g.fillStyle = ink; g.fillText(signName || 'Authorised Signatory', cx, lineY + b * 1.5);
      F(g, 400, b * 0.78, SANS); g.fillStyle = mute; g.fillText(signName ? (clean(L.signTitle) || 'Authorised Signatory') : '', cx, lineY + b * 2.7); g.textAlign = 'left'; }
  } });
  // H. Footer
  add({ key: 'footer', measure: () => ({ h: wide ? b * 5.4 : b * 6.6 }), draw: (g, x, y, W) => {
    g.strokeStyle = mono ? '#000' : C.gold; g.lineWidth = b * 0.06; g.beginPath(); g.moveTo(S.pad, y + b * 1.2); g.lineTo(W - S.pad, y + b * 1.2); g.stroke();
    g.textAlign = 'center'; F(g, 'italic 400', b * 1.0, SERIF); g.fillStyle = ink; g.fillText(fit(g, isAck ? 'Thank you. You will receive the receipt once the payment is confirmed.' : clean(L.thanks) || 'Thank you for your payment.', W - S.pad * 2), W / 2, y + b * 2.9);
    F(g, 400, b * 0.7, SANS); g.fillStyle = mute; const gen = 'Computer-generated ' + (isAck ? 'acknowledgement' : 'receipt') + ' · Verify at azizschoolmanagementsystem.com/verify'; const pw = 'Powered by AZIZ';
    if (wide) g.fillText(gen + '  ·  ' + pw, W / 2, y + b * 4.3); else { g.fillText(fit(g, gen, W - S.pad * 2), W / 2, y + b * 4.3); g.fillText(fit(g, pw, W - S.pad * 2), W / 2, y + b * 5.4); } g.textAlign = 'left'; void hasSign;
  } });
  return blocks;
}
// Column positions for the fee table: fixed shares of the inner width; the particulars column takes what is left. [title, x, align, width]
function colsX(cols, W, pad) {
  const width = W - pad * 2; const flex = 1 - cols.reduce((t, c) => t + c[1], 0); const out = []; let cx = pad; const inset = width * 0.014;
  for (const [t, p, al] of cols) { const w = (p || flex) * width; out.push([t, al === 'right' ? cx + w - inset : cx + inset, al, w - inset * 2]); cx += w; }
  return out;
}
function gridBlock(title, rows, { b, S, ink, mute, gold, mono, cols, badge = '' }) {
  return { key: 'grid', measure: (g, W) => {
    const inner = W - S.pad * 2; const cw = (inner - (cols - 1) * b * 2) / cols; const cells = rows.map(([k, v]) => { F(g, 600, b * 0.95, SANS); const lines = wrap(g, v, cols === 1 ? cw * 0.58 : cw - b * 0.4).slice(0, 3); return { k, lines }; });
    const rowsOf = []; for (let i = 0; i < cells.length; i += cols) rowsOf.push(cells.slice(i, i + cols));
    const rowH = (cs) => (cols === 1 ? Math.max(...cs.map((c) => c.lines.length)) * b * 1.35 + b * 0.75 : b * 1.1 + Math.max(...cs.map((c) => c.lines.length)) * b * 1.35 + b * 0.7);
    return { h: b * 3.2 + rowsOf.reduce((t, r) => t + rowH(r), 0), rowsOf, cw, rowH };
  }, draw: (g, x, y, W, m) => {
    F(g, 700, b * 0.82, SANS); spaced(g, b * 0.25); g.fillStyle = gold; g.fillText(title.toUpperCase(), S.pad, y + b * 2.2); const tw0 = g.measureText(title.toUpperCase()).width; spaced(g, 0);
    if (badge) { F(g, 700, b * 0.72, SANS); const bw = g.measureText(badge).width + b * 1.6; const bx0 = S.pad + tw0 + b * 1.2; const by0 = y + b * 1.05; g.fillStyle = mono ? '#FFF' : C.black; rr(g, bx0, by0, bw, b * 1.55, b * 0.78); g.fill(); if (mono) { g.strokeStyle = '#000'; g.lineWidth = b * 0.08; g.stroke(); }
      g.fillStyle = mono ? '#000' : C.gold; g.textAlign = 'center'; g.fillText(badge, bx0 + bw / 2, by0 + b * 1.1); g.textAlign = 'left'; }
    let ry = y + b * 3.2;
    for (const cs of m.rowsOf) { const h = m.rowH(cs);
      cs.forEach((c, i) => { const cx = S.pad + i * (m.cw + b * 2);
        if (cols === 1) { F(g, 400, b * 0.9, SANS); g.fillStyle = mute; g.fillText(c.k, cx, ry + b * 1.25); F(g, 600, b * 0.95, SANS); g.fillStyle = ink; g.textAlign = 'right'; c.lines.forEach((l, j) => g.fillText(l, W - S.pad, ry + b * 1.25 + j * b * 1.35)); g.textAlign = 'left'; }
        else { F(g, 400, b * 0.78, SANS); g.fillStyle = mute; g.fillText(c.k, cx, ry + b * 1.05); F(g, 600, b * 0.98, SANS); g.fillStyle = ink; c.lines.forEach((l, j) => g.fillText(l, cx, ry + b * 2.3 + j * b * 1.35)); }
        g.strokeStyle = mono ? '#000' : C.line; g.lineWidth = b * 0.05; if (mono) g.setLineDash([b * 0.25, b * 0.3]); g.beginPath(); g.moveTo(cx, ry + h - b * 0.25); g.lineTo(cols === 1 ? W - S.pad : cx + m.cw, ry + h - b * 0.25); g.stroke(); g.setLineDash([]); });
      ry += h; }
  } };
}
function noteBlock(text, { b, S, col }) {
  return { key: 'note', measure: (g, W) => { F(g, 600, b * 0.92, SANS); const lines = wrap(g, text, W - S.pad * 2 - b * 2); return { h: lines.length * b * 1.35 + b * 2.6, lines }; },
    draw: (g, x, y, W, m) => { g.strokeStyle = col; g.lineWidth = b * 0.1; rr(g, S.pad, y + b * 0.8, W - S.pad * 2, m.h - b * 0.8, b * 0.4); g.stroke(); F(g, 600, b * 0.92, SANS); g.fillStyle = col; m.lines.forEach((l, i) => g.fillText(l, S.pad + b, y + b * 2.4 + i * b * 1.35)); } };
}
function drawQR(g, m0, x, y, size) { const m = m0.modules || m0; const n = m.length; const q = 3; const cell = size / (n + q * 2); g.fillStyle = '#FFFFFF'; g.fillRect(x, y, size, size); g.fillStyle = '#000000';
  for (let r = 0; r < n; r += 1) for (let c = 0; c < n; c += 1) if (m[r][c]) g.fillRect(x + (c + q) * cell, y + (r + q) * cell, cell + 0.02, cell + 0.02); }

// Draws the receipt and returns the pages: [{ canvas, mmW, mmH }].
export async function renderReceipt(r, { size = 'a5', copy = 'original' } = {}) {
  const S = { ...(RECEIPT_SIZES[size] || RECEIPT_SIZES.a5) }; await ensureReceiptFonts([r.studentName, r.guardianName, (r.brand || {}).name, (r.brand || {}).address, r.note]);
  const [logo, sign, seal] = await Promise.all([loadImg(r.logo), loadImg(r.sign), loadImg(r.seal)]); const img = { logo, sign, seal };
  const blocks = buildBlocks(r, S, img, copy); const W = S.w; const k = S.pxmm;
  const probe = mkCanvas(10, 10).getContext('2d');
  const ms = blocks.map((blk) => blk.measure(probe, W));
  const footer = blocks.length - 1; const watermark = r.status === 'reversed' ? 'REVERSED' : r.kind === 'ack' && ['bounced', 'failed', 'cancelled'].includes(r.status) ? r.status.toUpperCase() : '';
  // Place the blocks on pages. The footer always sits at the bottom of the last page; long tables continue on the next page.
  const pages = []; let cur = { items: [], y: 0 }; pages.push(cur); const limit = S.h ? S.h - S.pad * 0.6 : Infinity; const footH = ms[footer].h;
  const contHead = { key: 'cont', measure: () => ({ h: S.base * 4.6 }), draw: (g, x, y, Wd) => { g.fillStyle = S.mono ? '#000' : C.black; g.fillRect(0, y, Wd, S.base * 3.4); F(g, 700, S.base * 1.1, SERIF); g.fillStyle = S.mono ? '#FFF' : C.gold; g.fillText(fit(g, (r.brand || {}).name || r.institutionName || '', Wd * 0.6), S.pad, y + S.base * 2.2); F(g, 500, S.base * 0.85, SANS); g.fillStyle = C.white; g.textAlign = 'right'; g.fillText(r.receiptNo + ' · continued', Wd - S.pad, y + S.base * 2.2); g.textAlign = 'left'; } };
  for (let i = 0; i < footer; i += 1) {
    const blk = blocks[i]; const m = ms[i]; let need = m.h + (blk.keepWithNext && ms[i + 1] ? ms[i + 1].h : 0) + (i === footer - 1 ? footH : 0);
    if (cur.y + need > limit && cur.items.length) { cur = { items: [], y: 0 }; pages.push(cur); const cm = contHead.measure(); cur.items.push([contHead, cm, 0]); cur.y = cm.h;
      if (blk.key === 'row' && blk.repeat) { const hm = blk.repeat.measure(probe, W); cur.items.push([blk.repeat, hm, cur.y]); cur.y += hm.h; } }
    cur.items.push([blk, m, cur.y]); cur.y += m.h;
  }
  // On a fixed page, spare height is shared out between the sections (a little each, never more than about 6 mm), so the receipt does not end
  // with one large empty gap above the footer. Nothing is enlarged; anything left over stays at the bottom.
  if (S.h) { const lp = pages[pages.length - 1]; const free = limit - footH - lp.y - S.base * 1.5; const starts = new Set(['title', 'grid', 'thead', 'summary', 'note', 'auth']);
    const n = lp.items.filter(([blk], i) => i > 0 && starts.has(blk.key) && !(blk.key === 'grid' && false)).length;
    if (free > 0 && n) { const per = Math.min(free / (n + 1), S.base * 2.5); let shift = 0; lp.items.forEach((it, i) => { if (i > 0 && starts.has(it[0].key)) shift += per; it[2] += shift; }); } }
  const out = [];
  pages.forEach((p, pi) => {
    const last = pi === pages.length - 1; const mmH = S.h || p.y + footH + S.pad * 0.6; const cv = mkCanvas(W * k, mmH * k); const g = cv.getContext('2d'); g.scale(k, k);
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, W, mmH); g.textBaseline = 'alphabetic';
    // Batch 21e: a faint watermark of the centre's initials behind the receipt (colour sizes only).
    if (!S.mono) { const nm = clean((r.brand || {}).name || r.institutionName || 'AZIZ'); const ini = nm.split(' ').filter((w) => /^[A-Za-z]/.test(w)).slice(0, 3).map((w) => w[0].toUpperCase()).join('') || 'AZ';
      g.save(); g.translate(W / 2, mmH * 0.6); g.rotate(-0.38); F(g, 700, W * (ini.length > 2 ? 0.26 : 0.34), SERIF); g.fillStyle = 'rgba(184,146,70,0.075)'; g.textAlign = 'center'; g.fillText(ini, 0, W * 0.1); g.restore(); }
    for (const [blk, m, y] of p.items) blk.draw(g, 0, y, W, m);
    if (last) blocks[footer].draw(g, 0, S.h ? S.h - footH - S.pad * 0.4 : p.y, W, ms[footer]);
    if (pages.length > 1) { F(g, 400, S.base * 0.7, SANS); g.fillStyle = C.mute; g.textAlign = 'right'; g.fillText('Page ' + (pi + 1) + ' of ' + pages.length, W - S.pad, mmH - S.pad * 0.25); g.textAlign = 'left'; }
    if (!S.mono && S.h) { const o = S.base * 0.6; const i2 = S.base * 1.05; g.strokeStyle = C.gold; g.lineWidth = S.base * 0.12; g.strokeRect(o, o, W - o * 2, mmH - o * 2); // double gold border
      g.lineWidth = S.base * 0.04; g.strokeRect(i2, i2, W - i2 * 2, mmH - i2 * 2);
      const cl = S.base * 3.2; g.lineWidth = S.base * 0.22; g.strokeStyle = C.dgold; // corner marks, like a certificate
      for (const [cx, cy, dx, dy] of [[i2, i2, 1, 1], [W - i2, i2, -1, 1], [i2, mmH - i2, 1, -1], [W - i2, mmH - i2, -1, -1]]) { g.beginPath(); g.moveTo(cx + dx * cl, cy); g.lineTo(cx, cy); g.lineTo(cx, cy + dy * cl); g.stroke(); }
      // security line: tiny repeated text along the bottom edge; it blurs on a photocopy.
      F(g, 600, S.base * 0.36, SANS); g.fillStyle = 'rgba(184,146,70,0.85)'; const unit = 'AZIZ · GENUINE RECEIPT · ' + r.receiptNo + ' · '; let mt = ''; while (g.measureText(mt).width < W - i2 * 2 - S.base * 2) mt += unit;
      g.textAlign = 'center'; g.fillText(fit(g, mt, W - i2 * 2 - S.base * 2), W / 2, mmH - (o + i2) / 2 + S.base * 0.12); g.textAlign = 'left'; }
    if (watermark) { g.save(); g.translate(W / 2, mmH * 0.55); g.rotate(-0.42); F(g, 800, W * 0.15, SANS); g.fillStyle = 'rgba(220,38,38,0.16)'; g.textAlign = 'center'; g.fillText(watermark, 0, 0); g.restore(); }
    out.push({ canvas: cv, mmW: W, mmH });
  });
  return out;
}

// ---------- export ----------
const toBlob = (cv, type, q) => new Promise((res) => cv.toBlob(res, type, q));
export async function pagesToPdfBytes(pages) {
  const enc = new TextEncoder(); const parts = []; const offsets = []; let len = 0;
  const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n, body) => { offsets[n] = len; push(n + ' 0 obj\n'); body(); push('\nendobj\n'); };
  const jpgs = await Promise.all(pages.map(async (p) => new Uint8Array(await (await toBlob(p.canvas, 'image/jpeg', 0.93)).arrayBuffer())));
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'); const n = pages.length;
  obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>')); obj(2, () => push('<< /Type /Pages /Kids [' + pages.map((_, i) => (4 + i * 3) + ' 0 R').join(' ') + '] /Count ' + n + ' >>'));
  obj(3, () => push('<< /Title (Fee receipt) /Producer (AZIZ School Management System) >>'));
  pages.forEach((p, i) => { const W = Math.round(p.mmW / 25.4 * 72 * 100) / 100; const H = Math.round(p.mmH / 25.4 * 72 * 100) / 100; const base = 4 + i * 3;
    obj(base, () => push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /XObject << /Im0 ' + (base + 1) + ' 0 R >> >> /Contents ' + (base + 2) + ' 0 R >>'));
    obj(base + 1, () => { push('<< /Type /XObject /Subtype /Image /Width ' + p.canvas.width + ' /Height ' + p.canvas.height + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpgs[i].length + ' >>\nstream\n'); push(jpgs[i]); push('\nendstream'); });
    const c = 'q ' + W + ' 0 0 ' + H + ' 0 0 cm /Im0 Do Q'; obj(base + 2, () => push('<< /Length ' + c.length + ' >>\nstream\n' + c + '\nendstream')); });
  const total = 4 + n * 3; const xref = len; push('xref\n0 ' + total + '\n0000000000 65535 f \n'); for (let i = 1; i < total; i += 1) push(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
  push('trailer\n<< /Size ' + total + ' /Root 1 0 R /Info 3 0 R >>\nstartxref\n' + xref + '\n%%EOF');
  const out = new Uint8Array(len); let q = 0; for (const b of parts) { out.set(b, q); q += b.length; } return out;
}
export const pdfBlob = async (pages) => new Blob([await pagesToPdfBytes(pages)], { type: 'application/pdf' });
function save(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); }
// Prints only the receipt pages, at their own paper size with no margin, so the browser adds no date, title, address or page number.
export function printPages(pages, title) {
  const f = document.createElement('iframe'); f.setAttribute('aria-hidden', 'true'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.append(f);
  const d = f.contentDocument; d.title = title || 'Receipt'; const st = d.createElement('style'); const p0 = pages[0];
  st.textContent = '@page{size:' + p0.mmW + 'mm ' + p0.mmH.toFixed(2) + 'mm;margin:0}html,body{margin:0;padding:0;background:#fff}img{display:block;width:' + p0.mmW + 'mm;break-after:page;page-break-after:always}img:last-child{break-after:auto;page-break-after:auto}';
  d.head.append(st); const imgs = pages.map((p) => { const i = d.createElement('img'); i.src = p.canvas.toDataURL('image/png'); i.style.height = p.mmH + 'mm'; d.body.append(i); return i; });
  Promise.all(imgs.map((i) => (i.complete ? 1 : new Promise((r) => { i.onload = r; i.onerror = r; })))).then(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 60000); });
}
const fileBase = (r, size) => (r.kind === 'ack' ? 'acknowledgement-' : 'receipt-') + r.receiptNo + '-' + size;
export async function exportPages(pages, r, size, type) {
  const base = fileBase(r, size);
  if (type === 'pdf') { save(await pdfBlob(pages), base + '.pdf'); return; }
  const mime = type === 'jpg' ? 'image/jpeg' : 'image/png';
  for (let i = 0; i < pages.length; i += 1) save(await toBlob(pages[i].canvas, mime, 0.95), base + (pages.length > 1 ? '-p' + (i + 1) : '') + '.' + type);
}
export function shareText(r) {
  const brand = (r.brand || {}).name || r.institutionName || '';
  return (r.kind === 'ack' ? 'Payment acknowledgement ' : 'Fee receipt ') + r.receiptNo + ' from ' + brand + ': ' + money(r.amountPaise) + ' received on ' + dmy(r.paidOn) + ' for ' + (r.studentName || '') + '.' + (r.kind === 'ack' ? ' The official receipt follows once the payment is confirmed.' : (r.balanceAfterPaise ? ' Balance due: ' + money(r.balanceAfterPaise) + '.' : '')) + (r.verifyUrl ? ' Verify: ' + r.verifyUrl : '');
}

// ---------- preview window ----------
// kit: { h, api }. Opens after a payment (copy 'original') or from history (copy 'duplicate'). Reprinting never makes a new number.
export async function openReceipt(kit, { receiptNo = '', ackNo = '', copy = 'duplicate', data = null } = {}) {
  const { h } = kit; css();
  const r = data || await kit.api('tuitionReceipt', ackNo ? { ackNo } : { receiptNo });
  let size = (r.layout && r.layout.size) || 'a5'; let pages = [];
  const view = h('div', { class: 'rx-pages' }); const msg = h('p', { class: 'rx-msg', role: 'status' });
  const sizeSel = h('select', { 'aria-label': 'Receipt size', onchange: async (e) => { size = e.target.value; await paint(); } }, SIZE_KEYS.map((k) => h('option', { value: k, ...(k === size ? { selected: true } : {}) }, RECEIPT_SIZES[k].label + (k === 'a5' ? ' (default)' : ''))));
  const busy = async (label, fn) => { msg.textContent = label; try { await fn(); msg.textContent = ''; } catch (e) { msg.textContent = 'Could not finish: ' + ((e && e.message) || 'try again'); } };
  async function paint() { view.replaceChildren(h('p', { class: 'rx-msg' }, 'Preparing the receipt.')); pages = await renderReceipt(r, { size, copy });
    view.replaceChildren(...pages.map((p) => { p.canvas.className = 'rx-page'; p.canvas.style.aspectRatio = p.canvas.width + ' / ' + p.canvas.height; return p.canvas; })); }
  const mobile = String(r.guardianMobile || '').replace(/\D/g, ''); const wa = mobile.length === 10 ? '91' + mobile : mobile;
  const shareFile = async (via) => {
    const file = new File([await pdfBlob(pages)], fileBase(r, size) + '.pdf', { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: r.receiptNo, text: shareText(r) }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    // No file sharing on this device: download the PDF and open WhatsApp or the email app with the message, to attach it there.
    save(file, file.name);
    if (via === 'email') location.href = 'mailto:?subject=' + encodeURIComponent((r.kind === 'ack' ? 'Payment acknowledgement ' : 'Fee receipt ') + r.receiptNo) + '&body=' + encodeURIComponent(shareText(r) + '\n\nThe receipt PDF is attached.');
    else window.open('https://wa.me/' + (wa || '') + '?text=' + encodeURIComponent(shareText(r)), '_blank', 'noopener');
    msg.textContent = 'The PDF was downloaded. Attach it in ' + (via === 'email' ? 'the email' : 'WhatsApp') + ' before sending.';
  };
  const sheet = h('div', { class: 'rx-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': (r.kind === 'ack' ? 'Acknowledgement ' : 'Receipt ') + r.receiptNo },
    h('div', { class: 'rx-box' },
      h('div', { class: 'rx-bar' }, h('b', {}, (r.kind === 'ack' ? 'Acknowledgement ' : 'Receipt ') + r.receiptNo), h('label', {}, 'Size ', sizeSel),
        h('div', { class: 'rx-acts' },
          h('button', { class: 'gold', type: 'button', onclick: () => busy('Making the PDF.', () => exportPages(pages, r, size, 'pdf')) }, 'Download PDF'),
          h('button', { type: 'button', onclick: () => busy('Saving.', () => exportPages(pages, r, size, 'png')) }, 'PNG'),
          h('button', { type: 'button', onclick: () => busy('Saving.', () => exportPages(pages, r, size, 'jpg')) }, 'JPG'),
          h('button', { type: 'button', onclick: () => printPages(pages, (r.kind === 'ack' ? 'Acknowledgement ' : 'Receipt ') + r.receiptNo) }, 'Print'),
          h('button', { type: 'button', onclick: () => busy('Preparing.', () => shareFile('whatsapp')) }, 'WhatsApp'),
          h('button', { type: 'button', onclick: () => busy('Preparing.', () => shareFile('email')) }, 'Email'),
          r.verifyUrl ? h('button', { type: 'button', onclick: () => window.open(r.verifyUrl, '_blank', 'noopener') }, 'Verify') : null,
          h('button', { type: 'button', onclick: () => { sheet.classList.toggle('rx-full'); } }, 'Full screen'),
          h('button', { type: 'button', onclick: () => close() }, 'Close'))),
      msg, view));
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const close = () => { sheet.remove(); document.removeEventListener('keydown', onKey); };
  document.addEventListener('keydown', onKey); document.body.append(sheet); await paint(); return { r, close };
}
// Many receipts in one PDF (Payments → Download receipts). At most 50 at a time.
export async function bulkPdf(kit, receiptNos, size = 'a5') {
  const res = await kit.api('tuitionReceiptsBulk', { receiptNos: receiptNos.slice(0, 50) }); const all = [];
  for (const r of res.items) all.push(...(await renderReceipt(r, { size, copy: 'duplicate' })));
  if (!all.length) throw new Error('No receipts to download.');
  // Thermal rolls of different heights cannot share one PDF page size, so each page keeps its own size.
  save(await pdfBlob(all), 'receipts-' + res.items.length + '-' + size + '.pdf'); return res.items.length;
}
function css() {
  if (document.getElementById('rx-css')) return;
  const s = document.createElement('style'); s.id = 'rx-css';
  s.textContent = '.rx-modal{position:fixed;inset:0;z-index:80;background:rgba(6,9,16,.82);overflow:auto;padding:1rem}.rx-box{max-width:860px;margin:0 auto;background:#151b27;border:1px solid #2a3142;border-radius:14px;padding:.8rem;color:#e8e3d6}' +
    '.rx-bar{display:flex;flex-wrap:wrap;gap:.6rem;align-items:center;justify-content:space-between;position:sticky;top:-1rem;background:#151b27;padding:.4rem 0;z-index:2}.rx-bar label{display:flex;gap:.4rem;align-items:center;font-size:.9rem}.rx-bar select{width:auto}' +
    '.rx-acts{display:flex;flex-wrap:wrap;gap:.35rem}.rx-acts button{padding:.4rem .7rem}.rx-pages{display:flex;flex-direction:column;align-items:center;gap:1rem;padding:.8rem 0}' +
    '.rx-page{width:100%;max-width:640px;height:auto;background:#fff;box-shadow:0 10px 30px rgba(0,0,0,.45);border-radius:2px}.rx-msg{color:#d6b36a;margin:.3rem 0;min-height:1em}' +
    '.rx-full .rx-box{max-width:none;min-height:100%}.rx-full .rx-page{max-width:min(96vw,1100px)}@media print{.rx-modal{display:none}}';
  document.head.append(s);
}

// ---------- Receipt settings (Settings → Fee Settings → Receipt) with a live preview ----------
export const SAMPLE = (brand) => ({ kind: 'receipt', receiptNo: 'AZT-2026-000123', paidOn: new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10), time: '10:30', status: 'posted', payStatus: 'partial', studentName: 'Ananya Sharma', studentCode: 'ST-8K2Q4M', className: 'Class 8', batchName: 'Evening Science',
  guardianName: 'Rakesh Sharma', guardianMobile: '9830012345', method: 'upi', details: { app: 'phonepe', utr: '412345678901', account: 'Centre UPI' }, amountPaise: 300000, payableBeforePaise: 450000, previousDuePaise: 100000, currentDuePaise: 350000, balanceAfterPaise: 150000, nextDueDate: '',
  lines: [{ category: 'Monthly tuition fee', kind: 'monthly', period: new Date().toISOString().slice(0, 7), originalPaise: 250000, discountPaise: 0, netPaise: 250000, amountPaise: 250000 }, { category: 'Study material fee', kind: 'other', period: '', amountPaise: 50000 }], verifyUrl: 'https://azizschoolmanagementsystem.com/verify#SAMPLE', brand, layout: {} });
async function shrinkImage(file, maxBytes = 95 * 1024) {
  const url = await new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = rej; f.readAsDataURL(file); });
  const im = await loadImg(url); if (!im) throw new Error('That file is not a picture.');
  for (const side of [900, 700, 520, 400, 300, 220]) { const k = Math.min(1, side / Math.max(im.width, im.height)); const c = mkCanvas(im.width * k, im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); const d = c.toDataURL('image/png'); if (d.length * 0.75 < maxBytes) return d; }
  throw new Error('That picture is too large. Try a smaller one.');
}
export async function mountReceiptSettings(box, kit) {
  const { h, api, say, failText } = kit; css();
  // Batch 21: schools use the same designer with their own server calls; numbering and the QR code stay fixed for schools.
  const N = kit.names || { get: 'tuitionReceiptSettingsGet', save: 'tuitionReceiptSettingsSave' }; const school = !!kit.school;
  box.replaceChildren(h('p', { class: 'empty' }, 'Loading.'));
  let d; try { d = await api(N.get); } catch (e) { box.replaceChildren(h('p', { class: 'err' }, failText(e))); return; }
  const s = { ...d.settings }; const img = { logo: d.logo || d.liveLogo || '', sign: d.sign, seal: d.seal }; const changed = {}; const def = d.defaults || {};
  const msg = h('p', { class: 'msg err', role: 'alert' }); const prev = h('div', { class: 'rx-set-prev' }); let timer = 0;
  const brand = () => ({ name: s.displayName || def.displayName, tagline: s.tagline || def.tagline, address: s.address || def.address, phone: s.phone || def.phone, email: s.email || def.email, website: s.website || def.website });
  const repaint = () => { clearTimeout(timer); timer = setTimeout(async () => { const r = { ...SAMPLE(brand()), receiptNo: (s.prefix ? s.prefix + '-' + new Date().getFullYear() + '-' : 'R-') + String(d.nextNo || 1).padStart(6, '0'), logo: img.logo, sign: img.sign, seal: img.seal,
    verifyUrl: school || s.verify ? 'https://azizschoolmanagementsystem.com/verify#SAMPLE' : '', layout: { ...s, size: s.defaultSize, ...(school ? { showBatch: false } : {}) } }; if (school) { r.receiptNo = 'PAY-2026-0123'; r.batchName = ''; } const pages = await renderReceipt(r, { size: s.defaultSize || 'a5', copy: 'original' }); prev.replaceChildren(...pages.slice(0, 1).map((p) => { p.canvas.className = 'rx-page'; return p.canvas; })); }, 250); };
  const text = (key, label, ph, max = 100) => h('label', { 'data-field': key }, label, h('input', { type: 'text', name: key, value: s[key] || '', maxlength: max, placeholder: ph || def[key] || '', oninput: (e) => { s[key] = e.target.value; repaint(); } }), h('span', { class: 'ferr', 'data-err': key }));
  const check = (key, label) => h('label', { class: 'rx-check' }, h('input', { type: 'checkbox', ...(s[key] !== false ? { checked: true } : {}), onchange: (e) => { s[key] = e.target.checked; repaint(); } }), ' ' + label);
  const pic = (key, label, hint) => { const thumb = h('img', { alt: '', class: 'rx-thumb' }); const sync = () => { thumb.src = img[key] || ''; thumb.style.display = img[key] ? '' : 'none'; }; sync();
    return h('div', { class: 'rx-pic', 'data-field': key }, h('b', {}, label), thumb, h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', onchange: async (e) => { const f = e.target.files[0]; if (!f) return; try { img[key] = await shrinkImage(f); changed[key] = img[key]; sync(); repaint(); say(msg, ''); } catch (er) { say(msg, er.message); } } }),
      h('button', { type: 'button', onclick: () => { img[key] = ''; changed[key] = 'remove'; sync(); repaint(); } }, 'Remove'), h('small', { class: 'hint' }, hint), h('span', { class: 'ferr', 'data-err': key })); };
  const sizeSel = h('select', { onchange: (e) => { s.defaultSize = e.target.value; repaint(); } }, SIZE_KEYS.map((k) => h('option', { value: k, ...(k === (s.defaultSize || 'a5') ? { selected: true } : {}) }, RECEIPT_SIZES[k].label)));
  const mob = h('select', { onchange: (e) => { s.guardianMobile = e.target.value; repaint(); } }, [['mask', 'Show last 4 digits only'], ['show', 'Show full number'], ['hide', 'Do not show']].map(([v, l]) => h('option', { value: v, ...(v === (s.guardianMobile || 'mask') ? { selected: true } : {}) }, l)));
  const save = async () => { say(msg, 'Saving.'); box.querySelectorAll('[data-err]').forEach((n) => { n.textContent = ''; });
    try { await api(N.save, { values: s, images: changed }); Object.keys(changed).forEach((k) => delete changed[k]); say(msg, 'Saved. New receipts use these settings; receipts already issued keep how they were.', true); }
    catch (e) { const errs = (e && e.details && e.details.errors) || {}; box.querySelectorAll('[data-err]').forEach((n) => { n.textContent = errs[n.dataset.err] || ''; }); say(msg, failText(e)); } };
  box.replaceChildren(h('div', { class: 'rx-set' },
    h('div', { class: 'scard rx-set-form' },
      h('p', { class: 'hint' }, school ? 'One design: Royal Executive. Empty boxes use your School profile details shown in grey.' : 'One design: Royal Executive. Empty boxes use your Centre Profile and Profile Studio details shown in grey.'),
      h('h3', { class: 'fsec' }, school ? 'School on the receipt' : 'Centre on the receipt'), text('displayName', 'Receipt display name'), text('tagline', 'Tagline'), text('address', 'Address', '', 200),
      h('div', { class: 'two' }, text('phone', 'Phone', '', 40), text('email', 'Email')), text('website', 'Website'),
      pic('logo', 'Logo', 'PNG with a clear background looks best. Under 100 KB (we shrink it for you).'),
      h('h3', { class: 'fsec' }, school ? 'Receipt size' : 'Numbering and size'),
      school ? h('label', {}, 'Default receipt size', sizeSel) : h('div', { class: 'two' }, text('prefix', 'Receipt number prefix (optional)', 'For example AZT', 6), h('label', {}, 'Default receipt size', sizeSel)),
      school ? h('p', { class: 'hint' }, 'Receipt numbers and the QR code that proves a receipt are set by AZIZ and cannot be changed.') : h('p', { class: 'hint' }, 'With a prefix, new receipts read like AZT-' + new Date().getFullYear() + '-000124. Receipts already issued keep their numbers, and a number is never used twice.'),
      h('h3', { class: 'fsec' }, 'Signature and seal'), h('div', { class: 'two' }, text('signName', 'Authorised signatory name', def.signName || '', 60), text('signTitle', 'Designation', 'Director', 60)),
      pic('sign', 'Signature', 'Transparent PNG recommended.'), pic('seal', 'Seal / stamp', 'Transparent PNG recommended.'),
      h('h3', { class: 'fsec' }, 'Message and privacy'), text('thanks', 'Thank-you message', 'Thank you for your payment.', 150),
      h('label', {}, 'Guardian contact on receipt', mob), check('showGuardian', 'Show guardian name and contact'), check('showStudentId', 'Show student ID'), school ? null : check('showBatch', 'Show batch'), school ? null : check('verify', 'Add a QR code to verify the receipt online'),
      msg, h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'button', onclick: save }, 'Save receipt settings'))),
    h('div', { class: 'rx-set-side' }, h('b', {}, 'Live preview'), prev)));
  if (!document.getElementById('rx-set-css')) { const st = document.createElement('style'); st.id = 'rx-set-css'; st.textContent = '.rx-set{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,.9fr);gap:1rem;align-items:start}.rx-set-side{position:sticky;top:1rem;display:flex;flex-direction:column;gap:.5rem}.rx-set-prev .rx-page{max-width:100%}.rx-pic{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;margin:.5rem 0}.rx-pic b{width:100%}.rx-pic input[type=file]{flex:1 1 220px;min-width:0;max-width:100%}.rx-set-form{min-width:0}.rx-thumb{max-height:56px;max-width:140px;background:repeating-conic-gradient(#ddd 0 25%,#fff 0 50%) 0 0/12px 12px;border-radius:6px}.rx-pic input[type=file]{width:auto}.rx-check{display:flex!important;flex-direction:row!important;align-items:center;gap:.5rem}.rx-check input{width:auto!important}@media(max-width:900px){.rx-set{grid-template-columns:1fr}.rx-set-side{position:static}}'; document.head.append(st); }
  repaint();
}
