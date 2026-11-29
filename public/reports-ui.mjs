// Fees & Finance, Phase 4: Excel files (.xlsx) and premium PDF reports, both made inside the browser. Nothing is uploaded anywhere.
// The Excel writer makes a plain, valid .xlsx (a zip of XML files). Text is stored as text, so a name that starts with "=" can never run as a formula.
const enc = new TextEncoder();
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n += 1) { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i += 1) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const clean = (v) => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '');
const esc = (v) => clean(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colName = (i) => { let s = ''; let n = i + 1; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
export function zipStore(files) {
  const parts = []; const central = []; let offset = 0;
  const u16 = (n) => [n & 255, (n >>> 8) & 255]; const u32 = (n) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
  for (const f of files) {
    const name = enc.encode(f.name); const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data; const crc = crc32(data);
    const head = new Uint8Array([0x50, 0x4B, 3, 4, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)]);
    parts.push(head, name, data);
    central.push(new Uint8Array([0x50, 0x4B, 1, 2, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset)]), name);
    offset += head.length + name.length + data.length;
  }
  const size = central.reduce((a, c) => a + c.length, 0);
  const end = new Uint8Array([0x50, 0x4B, 5, 6, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(size), ...u32(offset), 0, 0]);
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
}
// sheets: [{ name, head: [..], rows: [[..]] }]. A number stays a number (so Excel can add it up); everything else is text.
export function xlsxBlob(sheets) {
  const list = sheets.map((s, i) => ({ ...s, name: clean(s.name || 'Sheet' + (i + 1)).replace(/[\[\]:*?/\\]/g, ' ').trim().slice(0, 31) || 'Sheet' + (i + 1) }));
  const sheetXml = (s) => {
    const all = [s.head, ...s.rows]; const widths = s.head.map((_, c) => Math.min(48, Math.max(8, ...all.map((r) => clean(r[c]).length + 2))));
    const cell = (v, r, c, head) => { const ref = colName(c) + (r + 1); if (typeof v === 'number' && Number.isFinite(v)) return '<c r="' + ref + '"' + (head ? ' s="1"' : '') + '><v>' + v + '</v></c>'; return '<c r="' + ref + '" t="inlineStr"' + (head ? ' s="1"' : '') + '><is><t xml:space="preserve">' + esc(v) + '</t></is></c>'; };
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>' + widths.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols><sheetData>' +
      all.map((row, r) => '<row r="' + (r + 1) + '">' + row.map((v, c) => cell(v, r, c, r === 0)).join('') + '</row>').join('') + '</sheetData></worksheet>';
  };
  const files = [
    { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + list.map((_, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '</Types>' },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + list.map((s, i) => '<sheet name="' + esc(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + list.map((_, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '<Relationship Id="rId' + (list.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { name: 'xl/styles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEACB80"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>' },
    ...list.map((s, i) => ({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: sheetXml(s) })),
  ];
  const z = zipStore(files); return new Blob([z], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

// ---------- premium PDF report ----------
// spec: { title, subtitle, centre: { name, address, mobile, email }, logo (data URL or ''), summary: [[label, value, tone]], tables: [{ title, head, rows, align: ['l','r',..], total: true|false }], note }
export async function reportPdf(kit, spec) {
  const { loadImage, SERIF, SANS, pdfFromJpegs } = kit; const SC = 1.5; const W = 1240; const H = 1754; const M = 64; const CW = W - 2 * M; const pages = [];
  const NAVY = '#0D1424'; const GOLD = '#C9A24A'; const LGOLD = '#EACB80'; const INK = '#1B2233'; const MUTE = '#5C667A'; const logo = await loadImage(spec.logo);
  let cv; let g; let y;
  const wrap = (txt, font, maxW, maxLines) => { g.font = font; const words = String(txt || '').split(/\s+/); const lines = []; let line = ''; for (const w of words) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; } if (line) lines.push(line); return lines.slice(0, maxLines); };
  const fit = (txt, maxW) => { let t = String(txt ?? ''); if (g.measureText(t).width <= maxW) return t; while (t.length > 1 && g.measureText(t + '…').width > maxW) t = t.slice(0, -1); return t + '…'; };
  const newPage = (first) => {
    cv = document.createElement('canvas'); cv.width = W * SC; cv.height = H * SC; g = cv.getContext('2d'); g.scale(SC, SC); g.imageSmoothingQuality = 'high'; g.textBaseline = 'alphabetic'; pages.push(cv);
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, W, H);
    if (first) {
      const band = g.createLinearGradient(0, 0, W, 190); band.addColorStop(0, '#0A101F'); band.addColorStop(1, '#16213A'); g.fillStyle = band; g.fillRect(0, 0, W, 190);
      const gl = g.createLinearGradient(0, 0, W, 0); gl.addColorStop(0, '#9C7A2B'); gl.addColorStop(0.5, LGOLD); gl.addColorStop(1, '#9C7A2B'); g.fillStyle = gl; g.fillRect(0, 190, W, 5);
      let tx = M; if (logo && logo.width) { const k = Math.min(110 / logo.height, 190 / logo.width); const lw = logo.width * k; const lh = logo.height * k; g.fillStyle = '#FBF7EE'; g.fillRect(M - 8, 28, lw + 16, lh + 16); g.drawImage(logo, M, 36, lw, lh); tx = M + lw + 36; }
      const c = spec.centre || {}; let cp = 40; g.font = '700 ' + cp + 'px ' + SERIF; const maxW = 660 - (tx - M); while (g.measureText(c.name || '').width > maxW && cp > 24) { cp -= 2; g.font = '700 ' + cp + 'px ' + SERIF; } g.fillStyle = LGOLD; g.fillText(c.name || 'Coaching Centre', tx, 80);
      g.fillStyle = '#B8C3DA'; g.font = '400 18px ' + SANS; let yy = 110; if (c.address) { g.fillText(fit(c.address, maxW), tx, yy); yy += 25; } const contact = [c.mobile, c.email].filter(Boolean).join('   ·   '); if (contact) g.fillText(fit(contact, maxW), tx, yy);
      g.textAlign = 'right'; g.fillStyle = GOLD; g.font = '600 18px ' + SANS; if ('letterSpacing' in g) g.letterSpacing = '4px'; g.fillText('FINANCIAL REPORT', W - M, 66); if ('letterSpacing' in g) g.letterSpacing = '0px';
      g.fillStyle = '#FFFFFF'; g.font = '700 30px ' + SANS; g.fillText(fit(spec.title, 470), W - M, 110); g.fillStyle = '#B8C3DA'; g.font = '400 18px ' + SANS; g.fillText(fit(spec.subtitle || '', 470), W - M, 142); g.textAlign = 'left'; y = 232;
    } else {
      g.fillStyle = NAVY; g.fillRect(0, 0, W, 70); g.fillStyle = GOLD; g.fillRect(0, 70, W, 3); g.fillStyle = LGOLD; g.font = '700 24px ' + SERIF; g.fillText(fit((spec.centre || {}).name || '', 600), M, 44); g.textAlign = 'right'; g.fillStyle = '#FFFFFF'; g.font = '600 20px ' + SANS; g.fillText(fit(spec.title + (spec.subtitle ? ' · ' + spec.subtitle : ''), 520), W - M, 44); g.textAlign = 'left'; y = 112;
    }
  };
  const room = (need) => { if (y + need > H - 96) { newPage(false); return true; } return false; };
  newPage(true);
  if ((spec.summary || []).length) {
    const per = 3; const gap = 20; const bw = (CW - gap * (per - 1)) / per;
    spec.summary.forEach((s, i) => { const col = i % per; if (col === 0 && i > 0) y += 118; if (col === 0) room(110); const x = M + col * (bw + gap);
      g.fillStyle = '#FBF7EE'; g.fillRect(x, y, bw, 98); g.fillStyle = GOLD; g.fillRect(x, y, 5, 98); g.fillStyle = MUTE; g.font = '500 16px ' + SANS; g.fillText(fit(s[0], bw - 30), x + 20, y + 30);
      g.fillStyle = s[2] === 'bad' ? '#B42318' : s[2] === 'good' ? '#067647' : INK; let fs = 32; g.font = '700 ' + fs + 'px ' + SANS; while (g.measureText(s[1]).width > bw - 30 && fs > 16) { fs -= 2; g.font = '700 ' + fs + 'px ' + SANS; } g.fillText(String(s[1]), x + 20, y + 72); });
    y += 98 + 34;
  }
  for (const t of spec.tables || []) {
    if (t.title) { room(90); g.fillStyle = NAVY; g.font = '700 26px ' + SERIF; g.fillText(t.title, M, y + 10); y += 30; }
    const cols = t.head.length; g.font = '500 17px ' + SANS; const want = t.head.map((hd, c) => Math.max(g.measureText(String(hd)).width + 24, ...t.rows.slice(0, 80).map((r) => g.measureText(String(r[c] ?? '')).width + 24))); const sum = want.reduce((a, b) => a + b, 0); const k = CW / sum; const widths = want.map((w) => w * k);
    const head = () => { g.fillStyle = NAVY; g.fillRect(M, y, CW, 38); g.fillStyle = LGOLD; g.font = '600 15px ' + SANS; let x = M; t.head.forEach((hd, c) => { const al = (t.align || [])[c] === 'r'; g.textAlign = al ? 'right' : 'left'; g.fillText(fit(String(hd).toUpperCase(), widths[c] - 16), al ? x + widths[c] - 10 : x + 10, y + 25); x += widths[c]; }); g.textAlign = 'left'; y += 38; };
    if (!t.rows.length) { room(80); g.fillStyle = MUTE; g.font = '400 18px ' + SANS; g.fillText('Nothing to show for this period.', M, y + 26); y += 56; continue; }
    room(38 + 40); head();
    t.rows.forEach((r, ri) => { if (room(36)) head(); const last = t.total && ri === t.rows.length - 1; g.fillStyle = last ? '#F3E7C4' : ri % 2 ? '#F7F8FB' : '#FFFFFF'; g.fillRect(M, y, CW, 36); g.fillStyle = INK; g.font = (last ? '700 ' : '400 ') + '17px ' + SANS; let x = M;
      r.forEach((v, c) => { const al = (t.align || [])[c] === 'r'; g.textAlign = al ? 'right' : 'left'; g.fillText(fit(v ?? '', widths[c] - 16), al ? x + widths[c] - 10 : x + 10, y + 24); x += widths[c]; }); g.textAlign = 'left'; g.strokeStyle = 'rgba(13,20,36,0.08)'; g.beginPath(); g.moveTo(M, y + 36); g.lineTo(M + CW, y + 36); g.stroke(); y += 36; });
    y += 34;
  }
  if (spec.note) { room(70); g.fillStyle = MUTE; g.font = 'italic 400 16px ' + SANS; wrap(spec.note, g.font, CW, 4).forEach((ln) => { g.fillText(ln, M, y + 14); y += 22; }); }
  const when = new Date(Date.now() + 330 * 60000).toISOString(); const stamp = when.slice(8, 10) + '-' + when.slice(5, 7) + '-' + when.slice(0, 4) + ' ' + when.slice(11, 16);
  const jpgs = [];
  for (let i = 0; i < pages.length; i += 1) { const c = pages[i]; const gg = c.getContext('2d'); gg.save(); gg.setTransform(SC, 0, 0, SC, 0, 0); gg.strokeStyle = 'rgba(201,162,74,0.7)'; gg.lineWidth = 1.5; gg.beginPath(); gg.moveTo(M, H - 70); gg.lineTo(W - M, H - 70); gg.stroke(); gg.fillStyle = MUTE; gg.font = '400 15px ' + SANS; gg.textAlign = 'left'; gg.fillText('Powered by AZIZ School Management System  ·  azizschoolmanagementsystem.com', M, H - 42); gg.textAlign = 'right'; gg.fillText('Generated ' + stamp + '  ·  Page ' + (i + 1) + ' of ' + pages.length, W - M, H - 42); gg.restore();
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.92)); jpgs.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), w: c.width, h: c.height }); }
  return new Blob([pdfFromJpegs(jpgs, 595.28, 841.89)], { type: 'application/pdf' });
}
