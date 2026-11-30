// Tests for AZIZ Intelligence Phase 5: Excel, PDF and CSV exports, monthly summaries, owner-only access and tenant isolation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildXlsx, buildPdf, csvText, csvCell, safeText, pdfText, zipStore, sheetName } from '../public/intelligence-export.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const src = read('functions/index.js');
const grab = (n) => { const m = src.match(new RegExp('// --- ' + n + ' rules begin[\\s\\S]*?// --- ' + n + ' rules end ---')); assert.ok(m, n); return m[0]; };
const lib = new Function(grab('tuition') + grab('finance') + grab('intelligence') + grab('coaching') + '\n; return { intelSummaryOf, intelSummaryCompare };')();
const dec = new TextDecoder('latin1');

test('formula safety: text that looks like a formula is neutralised, real numbers stay numbers', () => {
  assert.equal(safeText('=1+1'), "'=1+1"); assert.equal(safeText('@SUM(A1)'), "'@SUM(A1)"); assert.equal(safeText('+91 98'), "'+91 98"); assert.equal(safeText('-5.50'), '-5.50'); assert.equal(safeText('Asha'), 'Asha');
  assert.equal(csvCell('=cmd|x'), '"\'=cmd|x"'); assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.ok(csvText(['A'], [['1']]).startsWith('﻿'));
});
test('excel: a valid zip with every part, real numbers, money format, and no live formulas from text', () => {
  const x = buildXlsx([{ name: 'Summary', title: ['Centre', 'Report'], head: ['Measure', 'Value'], rows: [['Fees', '₹54,300']] }, { name: 'Ageing: [x]/y', title: ['C', 'Ageing'], head: ['Student', 'Unpaid (₹)', 'Days late'], rows: [['=cmd|calc', '1200.50', '90'], ['Ravi', '-30.00', '3']] }]);
  assert.deepEqual([...x.slice(0, 4)], [0x50, 0x4b, 3, 4]); const txt = dec.decode(x);
  for (const part of ['[Content_Types].xml', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml']) assert.ok(txt.includes(part), part);
  assert.match(txt, /<v>1200.5<\/v>/); assert.match(txt, /<v>-30<\/v>/); assert.match(txt, /s="2"/); assert.ok(txt.includes("'=cmd|calc")); assert.ok(!/<f>/.test(txt)); assert.ok(!/Ageing: \[/.test(txt));
});
test('excel: sheet names are unique, short and legal', () => { const used = new Set(); const a = sheetName('A'.repeat(50), used); const b = sheetName('A'.repeat(50), used); assert.ok(a.length <= 31 && b.length <= 31 && a !== b); assert.doesNotMatch(sheetName('x:y?z*[1]', new Set()), /[:?*\[\]]/); });
test('zip: central directory counts every file', () => { const z = zipStore([{ name: 'a.csv', data: 'x' }, { name: 'b.csv', data: 'y' }]); const end = z.length - 22; assert.equal(z[end], 0x50); assert.equal(z[end + 10], 2); });
test('pdf: valid structure, the rupee sign is spelled out, tables paginate, pictures embed', () => {
  assert.equal(pdfText('₹1,000 · ok ₹'), 'Rs 1,000 - ok Rs'); assert.equal(pdfText('Unpaid (₹)'), 'Unpaid (Rs)');
  const rows = Array.from({ length: 120 }, (_, i) => ['Student ' + i, 'Class ' + (5 + (i % 6)), String(i * 100)]); const jpeg = { data: Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]), w: 900, h: 340, pw: 1800, ph: 680 };
  const pdf = buildPdf({ centre: 'Aziz Centre', title: 'Fees', period: 'November 2026', filters: 'All', generatedAt: 'now', updatedAt: 'now', kpis: [{ name: 'A', value: '₹1' }], sections: [{ title: 'Big', image: jpeg, head: ['Student', 'Class', 'Amount (₹)'], rows }] });
  const t = dec.decode(pdf); assert.ok(t.startsWith('%PDF-1.4')); assert.ok(t.trimEnd().endsWith('%%EOF')); const pages = Number((/\/Count (\d+)/.exec(t) || [])[1]); assert.ok(pages >= 3, 'pages ' + pages);
  assert.match(t, /\/Filter \/DCTDecode/); assert.ok(!t.includes('₹')); assert.match(t, new RegExp('Page ' + pages + ' of ' + pages)); assert.match(t, /Powered by AZIZ School Management System/);
  const xref = Number((/startxref\n(\d+)/.exec(t) || [])[1]); assert.equal(t.slice(xref, xref + 4), 'xref'); const n = Number((/xref\n0 (\d+)/.exec(t.slice(xref)) || [])[1]);
  const entries = [...t.slice(xref).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1])); assert.equal(entries.length, n - 1); entries.forEach((o, i) => assert.equal(t.slice(o, o + String(i + 1).length + 6), (i + 1) + ' 0 obj', 'object ' + (i + 1)));
  assert.match(t, /Student 119/);
});
test('summaries: totals and counts per closed month, and the comparison tells match, differs or missing', () => {
  const parts = { fees: [{ date: '2026-10-05', amountPaise: 1000 }, { date: '2026-10-09', amountPaise: 500 }, { date: '2026-09-30', amountPaise: 99 }], incomes: [], salaries: [{ date: '2026-10-01', amountPaise: 700 }], expenses: [{ date: '2026-10-03', amountPaise: 200 }], refunds: [] };
  const live = lib.intelSummaryOf(parts, '2026-10'); assert.equal(live.feesPaise, 1500); assert.equal(live.counts.fees, 2); assert.equal(live.salariesPaise, 700);
  assert.equal(lib.intelSummaryCompare(live, null).status, 'missing'); assert.equal(lib.intelSummaryCompare(live, JSON.parse(JSON.stringify(live))).status, 'match');
  const old = { ...live, feesPaise: 1000, counts: { ...live.counts, fees: 1 } }; const c = lib.intelSummaryCompare(live, old); assert.equal(c.status, 'differs'); assert.ok(c.diffs.some((d) => d.key === 'feesPaise' && d.livePaise === 1500 && d.storedPaise === 1000));
});
test('security: every intelligence and summary callable is owner only, stays inside its own tenant and writes only where it should', () => {
  const names = [...src.matchAll(/exports\.(coaching\w*(?:Intelligence|InsightUpdate|SummarySave))\s*=/g)].map((m) => m[1]); assert.ok(names.length >= 11, names.join());
  for (const n of names) { const i = src.indexOf('exports.' + n + ' = '); const body = src.slice(i, src.indexOf('\nexports.', i + 10));
    assert.match(body, /requireCoaching\(request, data, \['owner'\]\)/, n); assert.doesNotMatch(body, /\bdb\.(collection|doc|collectionGroup)\(/, n + ' must use only its own tenant');
    const writes = /\.doc\([^)]*\)\.(set|update|delete)\(|\.col\([^)]*\)\.add\(|runTransaction|\.batch\(\)|tx\.(set|update|delete)/.test(body);
    if (/Intelligence$/.test(n)) assert.equal(writes, false, n + ' must be read only'); }
  const save = src.indexOf('exports.coachingSummarySave = '); const sb = src.slice(save, src.indexOf('\nexports.', save + 10)); assert.deepEqual([...sb.matchAll(/ctx\.doc\('([^'/]+)/g)].map((m) => m[1]), ['config', 'analyticsSummaries']); assert.ok(sb.includes("ctx.doc('config/summaryMeta')")); assert.match(sb, /resource-exhausted/); assert.doesNotMatch(sb, /data\.(cycles|values|summary)/);
});
test('hosting: every module the intelligence screens import is allowed by the web server rules', () => {
  const rules = read('.htaccess'); for (const f of ['intelligence-ui', 'intelligence-export', 'intelligence-kit', 'intelligence-insights']) assert.ok(rules.includes(f + '\\.mjs'), f);
  const ui = read('public/intelligence-ui.mjs'); assert.match(ui, /from '\.\/intelligence-export\.mjs\?v=/); assert.ok(read('public/intelligence-export.mjs').length > 1000);
});
test('ui: every download is a real button wired to a real maker, and the full report visits every page', () => {
  const ui = read('public/intelligence-ui.mjs') + read('public/intelligence-insights.mjs') + read('public/intelligence-kit.mjs'); for (const w of ['dashboardPng', 'buildPdf', 'buildXlsx', 'csvText', 'zipStore', 'collectAll', 'Full HD', 'Ultra HD', 'coachingSummarySave', 'coachingSummaryIntelligence']) assert.ok(ui.includes(w), w);
  assert.match(ui, /for \(let i = 0; i < PAGES\.length; i\+\+\)/); assert.match(ui, /aria-live/); assert.match(ui, /focus-visible/);
});
