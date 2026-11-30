// AZIZ Intelligence exports: Excel (.xlsx), PDF, CSV and a one-picture dashboard PNG. No outside libraries.
// Everything here works on the figures the owner already has on screen, so an export never shows more than the dashboard does.

const enc = new TextEncoder();
const bytes = (s) => enc.encode(s);
const NAVY = [0.04, 0.07, 0.13]; const GOLD = [0.72, 0.56, 0.18]; const GREY = [0.38, 0.42, 0.5]; const LINE = [0.85, 0.87, 0.9]; const PALE = [0.97, 0.95, 0.9];

// ---------- cells and formula safety ----------
const NUM = /^-?\d+(\.\d+)?$/;
// Text that a spreadsheet could read as a formula gets a leading apostrophe. Plain numbers are left alone so they stay numbers.
export const safeText = (v) => { const s = String(v ?? ''); return /^[=+\-@\t\r]/.test(s) && !NUM.test(s) ? "'" + s : s; };
export const csvCell = (v) => '"' + safeText(v).replace(/"/g, '""') + '"';
export const csvText = (head, rows) => '﻿' + [head.map(csvCell).join(',')].concat(rows.map((r) => r.map(csvCell).join(','))).join('\r\n');

// ---------- zip (stored, no compression) ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (u) => { let c = 0xffffffff; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const le = (n, w) => { const a = []; for (let i = 0; i < w; i++) a.push((n >>> (8 * i)) & 255); return a; };
const join = (chunks) => { let n = 0; for (const c of chunks) n += c.length; const out = new Uint8Array(n); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; } return out; };
export function zipStore(files) {
  const parts = []; const central = []; let offset = 0;
  for (const f of files) {
    const name = bytes(f.name); const data = typeof f.data === 'string' ? bytes(f.data) : f.data; const crc = crc32(data);
    const head = Uint8Array.from([0x50, 0x4b, 3, 4, ...le(20, 2), ...le(0x0800, 2), ...le(0, 2), ...le(0, 2), ...le(0x21, 2), ...le(crc, 4), ...le(data.length, 4), ...le(data.length, 4), ...le(name.length, 2), ...le(0, 2)]);
    parts.push(head, name, data);
    central.push(Uint8Array.from([0x50, 0x4b, 1, 2, ...le(20, 2), ...le(20, 2), ...le(0x0800, 2), ...le(0, 2), ...le(0, 2), ...le(0x21, 2), ...le(crc, 4), ...le(data.length, 4), ...le(data.length, 4), ...le(name.length, 2), ...le(0, 2), ...le(0, 2), ...le(0, 2), ...le(0, 2), ...le(0, 4), ...le(offset, 4)]), name);
    offset += head.length + name.length + data.length;
  }
  const cdSize = central.reduce((a, c) => a + c.length, 0);
  const end = Uint8Array.from([0x50, 0x4b, 5, 6, ...le(0, 2), ...le(0, 2), ...le(files.length, 2), ...le(files.length, 2), ...le(cdSize, 4), ...le(offset, 4), ...le(0, 2)]);
  return join([...parts, ...central, end]);
}

// ---------- Excel ----------
const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const colName = (i) => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
export const sheetName = (name, used) => { let base = String(name).replace(/[\[\]:*?\/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Sheet'; let n = base; let i = 2; while (used.has(n.toLowerCase())) { const suffix = ' ' + i++; n = base.slice(0, 31 - suffix.length) + suffix; } used.add(n.toLowerCase()); return n; };
// sheets: [{ name, title: [lines], head: [..], rows: [[..]] }]. Columns whose heading contains (₹) are money; the rest keep what they are.
export function buildXlsx(sheets) {
  const used = new Set(); const named = sheets.map((s) => ({ ...s, name: sheetName(s.name, used) }));
  const sheetXml = (s) => {
    const rows = []; let r = 1; const money = (s.head || []).map((h) => /\(₹\)/.test(h));
    const cell = (ref, v, style) => (typeof v === 'number' && Number.isFinite(v) ? '<c r="' + ref + '"' + (style ? ' s="' + style + '"' : '') + '><v>' + v + '</v></c>' : '<c r="' + ref + '" t="inlineStr"' + (style ? ' s="' + style + '"' : '') + '><is><t xml:space="preserve">' + xml(safeText(v)) + '</t></is></c>');
    (s.title || []).forEach((line, i) => { rows.push('<row r="' + r + '">' + cell('A' + r, line, i === 0 ? 3 : 0) + '</row>'); r++; }); if ((s.title || []).length) r++;
    const headRow = r; if (s.head && s.head.length) { rows.push('<row r="' + r + '">' + s.head.map((h, i) => cell(colName(i) + r, h, 1)).join('') + '</row>'); r++; }
    for (const row of s.rows || []) { rows.push('<row r="' + r + '">' + row.map((v, i) => { const isNum = typeof v === 'string' && NUM.test(v) && (money[i] || (s.head && /\b(count|students|number|rank|days|marks|total)\b/i.test(s.head[i] || ''))); return cell(colName(i) + r, isNum ? Number(v) : v, isNum && money[i] ? 2 : 0); }).join('') + '</row>'); r++; }
    const width = Math.max(1, (s.head || []).length, ...(s.rows || []).map((x) => x.length)); const widths = []; for (let c = 0; c < width; c++) { let m = String((s.head || [])[c] || '').length; for (const row of (s.rows || []).slice(0, 80)) m = Math.max(m, String(row[c] ?? '').length); widths.push(Math.min(48, Math.max(10, m + 2))); }
    const pane = s.head && s.head.length ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="' + headRow + '" topLeftCell="A' + (headRow + 1) + '" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' + pane + '<cols>' + widths.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols><sheetData>' + rows.join('') + '</sheetData></worksheet>';
  };
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;₹&quot;#,##0.00"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFEACB80"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FF0A1220"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0A1220"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  const files = [{ name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + named.map((_, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '</Types>' },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + named.map((s, i) => '<sheet name="' + xml(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + named.map((_, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '<Relationship Id="rId' + (named.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { name: 'xl/styles.xml', data: styles }, ...named.map((s, i) => ({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: sheetXml(s) }))];
  return zipStore(files);
}

// ---------- PDF ----------
const W95 = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
// The built-in PDF fonts have no rupee sign, so money is written as "Rs". Anything outside the basic Latin set becomes a plain equivalent.
export const pdfText = (v) => String(v ?? '').replace(/₹\s?(?=\d)/g, 'Rs ').replace(/₹/g, 'Rs').replace(/[–—−]/g, '-').replace(/[·•]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/…/g, '...').replace(/[▲▼●]/g, '').replace(/\s+/g, ' ').replace(/[^\x20-\x7e]/g, (c) => (c.charCodeAt(0) >= 0xa0 && c.charCodeAt(0) <= 0xff ? c : '?')).trim();
const widthOf = (s, size, bold) => { let w = 0; for (const ch of s) { const c = ch.charCodeAt(0); w += c >= 32 && c <= 126 ? W95[c - 32] : 556; } return (w / 1000) * size * (bold ? 1.06 : 1); };
const wrap = (s, max, size, bold) => { const out = []; let line = ''; for (const word of s.split(' ')) { const t = line ? line + ' ' + word : word; if (widthOf(t, size, bold) <= max) { line = t; continue; } if (line) out.push(line); if (widthOf(word, size, bold) <= max) { line = word; continue; } let piece = ''; for (const ch of word) { if (widthOf(piece + ch, size, bold) > max) { out.push(piece); piece = ch; } else piece += ch; } line = piece; } if (line) out.push(line); return out.length ? out : ['']; };
const pdfEsc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
const col = (c) => c.map((x) => x.toFixed(3)).join(' ');
const PW = 595.28; const PH = 841.89; const M = 40; const CW = PW - 2 * M; const BOTTOM = PH - 46;

// sections: [{ title, note, image: {data (jpeg bytes), w, h}, head, rows }]. Charts are pictures (JPEG); everything else is real text.
export function buildPdf({ centre, title, period, filters, generatedAt, updatedAt, kpis = [], sections = [], branding = true }) {
  const pages = []; let page = null; let y = 0; const images = [];
  const newPage = () => { page = { ops: [], imgs: new Set() }; pages.push(page); y = M; const first = pages.length === 1; const bandH = first ? 96 : 30;
    page.ops.push(col(NAVY) + ' rg 0 ' + (PH - bandH).toFixed(2) + ' ' + PW + ' ' + bandH + ' re f');
    text(M, first ? 30 : 19, pdfText(centre), first ? 17 : 10, true, GOLD); text(PW - M, first ? 30 : 19, pdfText(title), first ? 11 : 8.5, false, [1, 1, 1], 'right');
    if (first) { text(M, 50, pdfText(title), 13, true, [1, 1, 1]); text(M, 66, pdfText(period), 9, false, [0.85, 0.87, 0.92]); const f = pdfText(filters || ''); if (f) text(M, 80, f, 8, false, [0.7, 0.74, 0.82]); text(PW - M, 66, 'Generated ' + pdfText(generatedAt), 8, false, [0.85, 0.87, 0.92], 'right'); if (updatedAt) text(PW - M, 78, 'Data updated ' + pdfText(updatedAt), 8, false, [0.85, 0.87, 0.92], 'right'); }
    y = bandH + 16; };
  function text(x, top, s, size, bold, color, align) { const w = widthOf(s, size, bold); const px = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x; page.ops.push('BT ' + col(color) + ' rg /' + (bold ? 'F2' : 'F1') + ' ' + size + ' Tf ' + px.toFixed(2) + ' ' + (PH - top - size * 0.8).toFixed(2) + ' Td (' + pdfEsc(s) + ') Tj ET'); }
  const rect = (x, top, w, h, fill, stroke) => page.ops.push((fill ? col(fill) + ' rg ' : '') + (stroke ? col(stroke) + ' RG 0.5 w ' : '') + x.toFixed(2) + ' ' + (PH - top - h).toFixed(2) + ' ' + w.toFixed(2) + ' ' + h.toFixed(2) + ' re ' + (fill && stroke ? 'B' : fill ? 'f' : 'S'));
  const need = (h) => { if (y + h > BOTTOM) newPage(); };
  newPage();
  if (kpis.length) { const per = 4; const gap = 8; const cw = (CW - gap * (per - 1)) / per; const ch = 50;
    for (let i = 0; i < kpis.length; i += per) { need(ch + gap); kpis.slice(i, i + per).forEach((k, j) => { const x = M + j * (cw + gap); rect(x, y, cw, ch, PALE, LINE); text(x + 7, y + 7, pdfText(k.name).slice(0, 34), 7, false, GREY); text(x + 7, y + 19, pdfText(k.value).slice(0, 22), 13, true, NAVY); const sub = wrap(pdfText(k.sub || ''), cw - 14, 6.5, false)[0]; if (sub) text(x + 7, y + 38, sub, 6.5, false, GREY); }); y += ch + gap; } }
  for (const s of sections) {
    const noteLines = s.note ? wrap(pdfText(s.note), CW, 8.5, false) : []; const imgH = s.image ? s.image.h * Math.min(CW / s.image.w, 250 / s.image.h) + 8 : 0; need(26 + noteLines.length * 11 + (s.image ? imgH : 46)); y += 6; text(M, y, pdfText(s.title), 12, true, NAVY); y += 17; rect(M, y - 3, CW, 1, GOLD); y += 3;
    for (const l of noteLines) { need(12); text(M, y, l, 8.5, false, GREY); y += 11; }
    if (s.image) { const k = Math.min(CW / s.image.w, 250 / s.image.h); const w = s.image.w * k; const h = s.image.h * k; need(h + 8); const key = 'Im' + (images.length + 1); images.push({ key, ...s.image }); page.imgs.add(key); page.ops.push('q ' + w.toFixed(2) + ' 0 0 ' + h.toFixed(2) + ' ' + (M + (CW - w) / 2).toFixed(2) + ' ' + (PH - y - h).toFixed(2) + ' cm /' + key + ' Do Q'); y += h + 8; }
    if (s.head && s.rows && s.rows.length) {
      const all = [s.head, ...s.rows.slice(0, 200)].map((r) => r.map(pdfText)); const n = s.head.length; const lens = Array.from({ length: n }, (_, c) => Math.min(34, Math.max(4, ...all.slice(0, 40).map((r) => (r[c] || '').length)))); const tot = lens.reduce((a, b) => a + b, 0); const widths = lens.map((l) => (l / tot) * CW);
      const right = Array.from({ length: n }, (_, c) => c > 0 && s.rows.slice(0, 30).every((r) => /^[-+Rs\s\d.,%/]*$/.test(pdfText(r[c])) ));
      const drawRow = (cells, header, zebra) => { const lines = cells.map((c, i) => wrap(c, widths[i] - 8, 8, header)); const rh = Math.max(...lines.map((l) => l.length)) * 10 + 6; if (y + rh > BOTTOM) { newPage(); drawRow(all[0], true, false); } if (header) rect(M, y, CW, rh, [0.93, 0.89, 0.78]); else if (zebra) rect(M, y, CW, rh, [0.975, 0.977, 0.985]);
        let x = M; lines.forEach((l, i) => { l.forEach((t, k) => text(right[i] ? x + widths[i] - 4 : x + 4, y + 3 + k * 10, t, 8, header, NAVY, right[i] ? 'right' : 'left')); x += widths[i]; }); y += rh; };
      need(40); drawRow(all[0], true, false); all.slice(1).forEach((r, i) => drawRow(r, false, i % 2 === 1)); if (s.rows.length > 200) { need(12); text(M, y + 3, 'Showing the first 200 of ' + s.rows.length + ' rows. The CSV has every row.', 7.5, false, GREY); y += 14; }
    }
    y += 10;
  }
  // footers, once the page count is known
  const total = pages.length; pages.forEach((p, i) => { page = p; rect(M, PH - 34, CW, 0.6, LINE); if (branding) text(M, PH - 28, 'Powered by AZIZ School Management System - azizschoolmanagementsystem.com', 7, false, GREY); text(PW - M, PH - 28, 'Page ' + (i + 1) + ' of ' + total, 7, false, GREY, 'right'); });
  // assemble the file
  const chunks = []; const offsets = []; let size = 0; const put = (c) => { const u = typeof c === 'string' ? Uint8Array.from(c, (ch) => ch.charCodeAt(0) & 255) : c; chunks.push(u); size += u.length; };
  const obj = (n, body) => { offsets[n] = size; put(n + ' 0 obj\n'); put(body); put('\nendobj\n'); };
  put('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  const firstPageObj = 5 + images.length; const pageObjs = pages.map((_, i) => firstPageObj + i * 2);
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>'); obj(2, '<< /Type /Pages /Kids [' + pageObjs.map((n) => n + ' 0 R').join(' ') + '] /Count ' + pages.length + ' >>');
  obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'); obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  images.forEach((im, i) => { offsets[5 + i] = size; put((5 + i) + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + (im.pw || im.w) + ' /Height ' + (im.ph || im.h) + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + im.data.length + ' >>\nstream\n'); put(im.data); put('\nendstream\nendobj\n'); });
  pages.forEach((p, i) => { const stream = p.ops.join('\n'); const sn = firstPageObj + i * 2 + 1; const xo = [...p.imgs].map((k) => '/' + k + ' ' + (5 + images.findIndex((im) => im.key === k)) + ' 0 R').join(' ');
    obj(pageObjs[i], '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + PW.toFixed(2) + ' ' + PH.toFixed(2) + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>' + (xo ? ' /XObject << ' + xo + ' >>' : '') + ' >> /Contents ' + sn + ' 0 R >>'); obj(sn, '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream'); });
  const count = firstPageObj + pages.length * 2; const xrefAt = size; put('xref\n0 ' + count + '\n0000000000 65535 f \n'); for (let n = 1; n < count; n++) put(String(offsets[n]).padStart(10, '0') + ' 00000 n \n');
  put('trailer\n<< /Size ' + count + ' /Root 1 0 R >>\nstartxref\n' + xrefAt + '\n%%EOF\n'); return join(chunks);
}
