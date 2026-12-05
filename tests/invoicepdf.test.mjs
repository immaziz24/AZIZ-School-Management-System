// SA-049: the server makes a real PDF file for an invoice. The page code is run here on its own, the file structure is checked byte by byte,
// and the callable is run against a small stand-in database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
const block = src.slice(src.indexOf('// --- invoice pdf begin'), src.indexOf('// --- invoice pdf end ---'));
const P = new Function(block + '\nreturn { pdfClean, pdfEsc, pdfMoney, pdfWrap, pdfBuild, pdfOwing, pdfReceived, pdfInvoiceItems };')();
const text = (buf) => buf.toString('latin1');

test('SA-049: the file is a valid single-page PDF: header, every object where the table says, stream length right, and the end marker', () => {
  const buf = P.pdfBuild([{ x: 50, y: 700, size: 12, font: 'sansBold', text: 'Hello (world) \\ test' }, { rect: [0, 0, 10, 10], fill: [0, 0, 0] }, { line: [0, 0, 5, 5] }], 'Invoice X'); const s = text(buf);
  assert.ok(s.startsWith('%PDF-1.4\n')); assert.ok(s.endsWith('%%EOF\n'));
  const start = Number(/startxref\n(\d+)\n/.exec(s)[1]); assert.equal(s.slice(start, start + 4), 'xref');
  const entries = [...s.slice(start).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1])); assert.equal(entries.length, 9);
  entries.forEach((off, i) => assert.equal(s.slice(off, off + (String(i + 1) + ' 0 obj').length), (i + 1) + ' 0 obj', 'object ' + (i + 1)));
  const len = Number(/\/Length (\d+) >>\nstream\n/.exec(s)[1]); const from = s.indexOf('stream\n') + 7; assert.equal(s.slice(from + len, from + len + 10), '\nendstream'); assert.match(s, /\/Size 10 /); assert.match(s, /Times-Bold/);
  assert.match(s, /\(Hello \\\(world\\\) \\\\ test\) Tj/); assert.match(s, / re f/); assert.match(s, / l S/);
});
test('SA-049: text is cleaned: the rupee sign becomes Rs, line breaks and unusual characters are removed, and long text is cut', () => {
  assert.equal(P.pdfClean('₹1,000 हि\nok'), 'Rs 1,000 ??? ok'.replace('???', '??')); assert.equal(P.pdfClean(null), ''); assert.equal(P.pdfClean('x'.repeat(500), 10), 'xxxxxxxxxx');
  assert.equal(P.pdfMoney(1234567.5), 'Rs 12,34,567.5'); assert.equal(P.pdfMoney('x'), 'Rs 0');
  assert.deepEqual(P.pdfWrap('aaa bbb ccc ddd', 7), ['aaa bbb', 'ccc ddd']); assert.deepEqual(P.pdfWrap('', 10), []);
});
test('SA-049: the balance is the amount minus what was received, nothing for a paid invoice, and never below zero', () => {
  assert.equal(P.pdfOwing({ status: 'due', amount: 5000, amountPaid: 1500 }), 3500); assert.equal(P.pdfOwing({ status: 'paid', amount: 5000, amountPaid: 5000 }), 0); assert.equal(P.pdfOwing({ status: 'due', amount: 100, amountPaid: 900 }), 0); assert.equal(P.pdfOwing({ status: 'overdue', amount: 100 }), 100);
});
const texts = (items) => items.filter((i) => i.text !== undefined).map((i) => i.text);
test('SA-049: the invoice page shows the invoice, school, amounts, balance and how to pay, in the premium layout', () => {
  const items = P.pdfInvoiceItems({ name: 'ABCD School', address: 'Mothabari, Malda', contactEmail: 'o@x.com' }, { id: 'INV-1', period: '2026-12', dueOn: '2026-12-10', status: 'overdue', amount: 4999, amountPaid: 1000, kind: 'subscription', note: 'Quarterly' }, { gstNumber: 'GST123', upiId: 'aziz@upi', bankDetails: 'Bank X 123' }, Date.UTC(2026, 11, 5, 4, 0));
  const all = texts(items).join('\n');
  for (const t of ['INVOICE', 'INV-1', 'OVERDUE', '2026-12', '2026-12-10', 'BILLED TO', 'ABCD School', 'Mothabari, Malda', 'o@x.com', 'Subscription', 'Billing period 2026-12 - Quarterly', 'Rs 4,999', 'Received', 'Rs 1,000', 'BALANCE DUE', 'Rs 3,999', 'Tax number: GST123', 'HOW TO PAY', 'UPI: aziz@upi', 'Bank X 123', 'Generated 2026-12-05 09:30 IST.']) assert.ok(all.includes(t), t);
  assert.ok(!all.includes('Refunded')); assert.ok(items.some((i) => i.rect) && items.some((i) => i.line)); assert.ok(items.filter((i) => i.text !== undefined).every((i) => i.y > 20 && i.y < 842 && i.x >= 0 && i.x < 595));
  const r = texts(P.pdfInvoiceItems({ name: 'S' }, { id: 'I', period: 'p', dueOn: 'd', status: 'due', amount: 10, kind: 'setup', refunded: 5 }, {}, 0)).join('\n'); assert.ok(r.includes('Setup fee') && r.includes('Refunded') && !r.includes('HOW TO PAY'));
});
test('SA-049: a paid invoice shows the whole amount as received, a zero balance, a PAID mark and no payment instructions', () => {
  assert.equal(P.pdfReceived({ status: 'paid', amount: 4999 }), 4999); assert.equal(P.pdfReceived({ status: 'paid', amount: 4999, amountPaid: 5000 }), 5000); assert.equal(P.pdfReceived({ status: 'due', amount: 4999, amountPaid: 1000 }), 1000);
  const items = P.pdfInvoiceItems({ name: 'S' }, { id: 'I', period: 'p', dueOn: 'd', status: 'paid', amount: 4999 }, { upiId: 'a@b' }, 0); const all = texts(items).join('\n');
  assert.ok(all.includes('PAID') && all.includes('Rs 4,999') && all.includes('Rs 0') && all.includes('paid in full') && !all.includes('HOW TO PAY') && !all.includes('a@b'));
  assert.ok(items.some((i) => i.text === 'PAID' && i.rotate));
});
test('SA-049: text spacing is reset on every line so one spaced heading cannot stretch the text after it', () => {
  const s = text(P.pdfBuild([{ text: 'A', x: 1, y: 1, spin: 1.5 }, { text: 'B', x: 1, y: 1 }], 't')); assert.match(s, /1\.5 Tc 1 1 Td \(A\)/); assert.match(s, /0 Tc 1 1 Td \(B\)/);
});
test('SA-049: a very long note or address cannot push the page off the sheet or break the file', () => {
  const items = P.pdfInvoiceItems({ name: 'S'.repeat(300), address: 'word '.repeat(300) }, { id: 'I', period: 'p', dueOn: 'd', status: 'due', amount: 1, note: 'n '.repeat(300) }, { instructions: 'pay '.repeat(500) }, 0);
  assert.ok(items.filter((i) => i.text !== undefined).every((i) => i.y > 20)); const s = text(P.pdfBuild(items, 'x')); assert.ok(s.endsWith('%%EOF\n'));
});

const ex = {}; const store = new Map(); const calls = [];
class HttpsError extends Error { constructor(code, m) { super(m); this.code = code; } }
const db = { doc: (p) => ({ get: async () => ({ exists: store.has(p), id: p.split('/').pop(), data: () => store.get(p) }) }) };
new Function('exports', 'onCall', 'db', 'HttpsError', 'requirePlatformAdmin', 'text', 'NEW_SCHOOL_ID', 'Buffer', block + '\n' + src.slice(src.indexOf('const billSchoolId ='), src.indexOf('\n', src.indexOf('const billSchoolId =')) + 1) + src.slice(src.indexOf('const billInvoiceId ='), src.indexOf('\n', src.indexOf('const billInvoiceId =')) + 1) + src.slice(src.indexOf('exports.adminInvoicePdf')))(ex, (o, f) => f, db, HttpsError, async (req) => { calls.push(req.auth); if (!req.auth || req.auth.token.admin !== true) throw new HttpsError('permission-denied', 'No.'); return { uid: 'a' }; }, (v, n) => String(v === undefined || v === null ? '' : v).trim().slice(0, n), /^[a-z0-9-]{3,40}$/, Buffer);
store.set('schools/abcd', { name: 'ABCD School', address: 'Malda', contactEmail: 'o@x.com' }); store.set('schools/abcd/invoices/INV-1', { period: '2026-12', dueOn: '2026-12-10', status: 'due', amount: 4999, kind: 'subscription' });
const adm = { auth: { uid: 'a', token: { admin: true } } }; const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code; } };
test('SA-049: the callable returns a PDF file for an invoice, and refuses non-admins, unknown schools and invoices, and bad ids', async () => {
  const r = await ex.adminInvoicePdf({ ...adm, data: { schoolId: 'abcd', invoiceId: 'INV-1' } }); assert.equal(r.ok, true); assert.equal(r.fileName, 'invoice-INV-1.pdf'); const buf = Buffer.from(r.base64, 'base64'); assert.equal(buf.length, r.bytes); assert.ok(buf.toString('latin1').startsWith('%PDF-1.4')); assert.ok(buf.toString('latin1').includes('BALANCE DUE'));
  assert.equal(await code(ex.adminInvoicePdf({ auth: { uid: 'u', token: {} }, data: { schoolId: 'abcd', invoiceId: 'INV-1' } })), 'permission-denied'); assert.equal(await code(ex.adminInvoicePdf({ data: { schoolId: 'abcd', invoiceId: 'INV-1' } })), 'permission-denied');
  assert.equal(await code(ex.adminInvoicePdf({ ...adm, data: { schoolId: 'abcd', invoiceId: 'NOPE' } })), 'not-found'); assert.equal(await code(ex.adminInvoicePdf({ ...adm, data: { schoolId: 'nope', invoiceId: 'INV-1' } })), 'not-found');
  assert.equal(await code(ex.adminInvoicePdf({ ...adm, data: { schoolId: 'Bad Id!', invoiceId: 'INV-1' } })), 'invalid-argument'); assert.equal(await code(ex.adminInvoicePdf({ ...adm, data: { schoolId: 'abcd', invoiceId: '../x' } })), 'invalid-argument'); assert.equal(await code(ex.adminInvoicePdf({ ...adm, data: { schoolId: 'abcd' } })), 'invalid-argument');
});
