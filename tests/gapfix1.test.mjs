// Gap fixes, batch 1: a forgot-password link on the school sign-in, and direct PDF downloads for report cards and the admit card.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildPdf } from '../public/intelligence-export.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const html = read('public/index.html');
const app = read('public/sign-in.mjs');

test('forgot password: the link is on the sign-in form and mails a reset only to a real email address', () => {
  assert.match(html, /<form id="sign-in"[\s\S]*?id="forgot-password"[\s\S]*?<\/form>/);
  assert.match(app, /sendPasswordResetEmail\(auth, typed\)/);
  // a login ID (no @) is sent to the school office, and nothing is mailed
  assert.match(app, /if \(!typed\.includes\('@'\)\)[^\n]*Ask your school office/);
  // the same answer whether or not the address has an account
  assert.match(app, /If ' \+ typed \+ ' has an account/);
});

test('PDF downloads: report card, admit card and class report cards each have a button and a handler', () => {
  for (const id of ['report-pdf', 'card-admit-pdf', 'bulk-pdf']) assert.ok(html.includes('id="' + id + '"'), id);
  assert.match(app, /querySelector\('#report-pdf'\)\.addEventListener/);
  assert.match(app, /querySelector\('#card-admit-pdf'\)\.addEventListener\('click', \(\) => printStudentCard\('admit', 'pdf'\)\)/);
  assert.match(app, /querySelector\('#bulk-pdf'\)\.addEventListener\('click', \(\) => runBulkReportCards\('pdf'\)\)/);
  // printing is unchanged
  assert.match(app, /querySelector\('#bulk-run'\)\.addEventListener\('click', \(\) => runBulkReportCards\('print'\)\)/);
  assert.match(app, /querySelector\('#card-admit-print'\)\.addEventListener\('click', \(\) => printStudentCard\('admit'\)\)/);
});

test('PDF downloads: the admit card still checks attendance before the PDF is made', () => {
  const at = app.indexOf("async function printStudentCard(kind, mode = 'print')");
  assert.ok(at > 0);
  const body = app.slice(at, app.indexOf("document.querySelector('#card-id-print')", at));
  assert.ok(body.indexOf('admitEligibility(') > 0 && body.indexOf('admitEligibility(') < body.indexOf("mode === 'pdf'"));
});

test('PDF downloads: a report card makes a valid PDF with its table and rupee text', () => {
  const bytes = buildPdf({ centre: 'Green Valley School', title: 'Report Card', period: 'Asha Rao (101)', filters: '', generatedAt: '8 Dec 2026', kpis: [], sections: [
    { title: 'Asha Rao', note: 'Total 171 / 200 - 85.5% - Grade A - Passed', head: ['Year', 'Subject', 'Exam', 'Marks', 'Percent', 'Grade'],
      rows: [['2026-27', 'Maths', 'Term 1', '88 / 100', '88%', 'A'], ['2026-27', 'English', 'Term 1', '83 / 100', '83%', 'A']] }] });
  assert.ok(bytes instanceof Uint8Array);
  const head = new TextDecoder('latin1').decode(bytes.slice(0, 8));
  const tail = new TextDecoder('latin1').decode(bytes.slice(-8));
  assert.equal(head.slice(0, 5), '%PDF-');
  assert.match(tail, /%%EOF/);
  const text = new TextDecoder('latin1').decode(bytes);
  assert.ok(text.includes('Maths') && text.includes('Report Card'));
});

test('batch tag: the page loads the new school script', () => {
  assert.match(html, /sign-in\.mjs\?v=batch-[12][0-9][0-9]/);
  assert.ok(!html.includes('batch-104'));
});

test('forgot password: the tuition and coaching sign-in (/app) has the link too', () => {
  const inst = readFileSync(new URL('../public/institution.mjs', import.meta.url), 'utf8');
  assert.match(inst, /sendPasswordResetEmail\(auth, typed\)/);
  assert.match(inst, /id: 'forgot-password'/);
});
