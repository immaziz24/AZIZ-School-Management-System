// Exam Hub Volume 01, Mark 01 Phases 01-02 (W001-W008): header and product routes, the two business pages, the Exam Hub pages and
// the Exam Hub-only registration. Static checks on the files and the pure helpers; the server flow is in exam-hub01.emulator.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r/g, ''); // Windows checkouts use CRLF
const require = createRequire(import.meta.url);
const hub = require('../functions/exam-hub.js');
const SITE = ['index', 'features', 'pricing', 'security', 'about', 'contact', 'privacy', 'terms', 'register', 'refund-policy', 'delivery-policy', 'tuition-teacher', 'coaching-centre', 'exams', 'exam-wb-anm-gnm'];
const menu = (html) => html.slice(html.indexOf('<div class="links" id="site-links">'), html.indexOf('<button class="burger"'));

test('W001: every public page has the same header: products, Exam Hub, More (Security, About, Contact), Sign in, Registration, Book a demo', () => {
  for (const p of SITE) {
    const m = menu(read('public/site/' + p + '.html'));
    const order = ['/features', '/pricing', '/tuition-teacher', '/coaching-centre', '/exams', 'more-btn', '/security', '/about', '/contact', '/login', '/register', '/contact?topic=demo'];
    let at = -1; for (const k of order) { const i = m.indexOf(k.startsWith('/') ? 'href="' + k + '"' : k, at + 1); assert.ok(i > at, p + ': ' + k); at = i; }
    assert.match(m, /<a class="btn" href="\/register">Registration<\/a><a class="btn gold-bg" href="\/contact\?topic=demo">Book a demo<\/a>/, p + ': Registration keeps its place and look');
  }
});

test('W002: Exam Hub is in each menu once, Registration stays in the bar on phones, and the More menu works by keyboard', () => {
  for (const p of SITE) {
    const html = read('public/site/' + p + '.html'); const m = menu(html);
    assert.equal((m.match(/>Exam Hub<\/a>/g) || []).length, 1, p + ' header'); const foot = html.slice(html.indexOf('<footer'));
    assert.equal((foot.match(/href="\/exams">Exam Hub<\/a>/g) || []).length, 1, p + ' footer');
    assert.match(m, /<button type="button" class="more-btn[^"]*" aria-expanded="false" aria-controls="more-list">More<\/button><div class="more-list" id="more-list" hidden>/, p);
    assert.match(html, /<a class="btn quick-reg" href="\/register">Registration<\/a>/, p);
  }
  const js = read('public/site/site.js'); const css = read('public/site/site.css');
  assert.match(js, /event\.key === 'Escape' && !moreList\.hidden[\s\S]{0,80}setMore\(false, \{ restoreFocus: true \}\)/);
  assert.match(js, /moreBtn\.setAttribute\('aria-expanded', String\(open\)\)/);
  assert.match(js, /getClientRects\(\)\.length > 0/, 'the phone menu focus trap skips hidden controls');
  assert.match(css, /@media\(max-width:1180px\)\{\n  \.more-btn\{display:none\}/, 'inside the phone menu the three links are listed');
  assert.match(read('public/auth-bridge.mjs'), /\.quick a\[href="\/register"\]/, 'signed-in visitors do not see the phone Registration button either');
});

test('W003/W004: /tuition-teacher and /coaching-centre explain the tools and open their own form; invited staff are kept apart', () => {
  const t = read('public/site/tuition-teacher.html'); const c = read('public/site/coaching-centre.html');
  assert.match(t, /<body data-reg-type="tuition">/); assert.match(c, /<body data-reg-type="coaching">/);
  for (const x of [t, c]) { assert.match(x, /\/register\.mjs\?v=tc-11/); assert.doesNotMatch(x, /exam-register\.mjs/); }
  assert.match(t, /What the free Tuition Teacher tools do/); assert.match(c, /What the free Coaching Centre tools do/);
  assert.match(c, /Invited as a teacher or staff member\?<\/b> Do not register here/);
  const r = read('public/register.mjs');
  assert.match(r, /const FIXED = \['tuition', 'coaching'\]\.includes\(document\.body\.dataset\.regType\)/);
  assert.match(r, /if \(FIXED && S\.view === 'choose'\) \{ S\.type = FIXED;/, 'the chooser is never shown on the business pages');
  assert.match(r, /tuitionName/); assert.match(r, /key: 'centreName'/); assert.match(r, /key: 'ownerName'/);
});

test('W005/W008: /exams shows syllabus, pattern, live counts, sample access and plans; the catalogue hides start, buy and rank while empty', () => {
  const e = read('public/site/exams.html'); const k = read('public/site/exam-wb-anm-gnm.html');
  for (const s of ['Syllabus', 'Exam pattern', 'Published practice papers', 'Sample access', 'Plans']) assert.match(e, new RegExp('>' + s + '</h2>'), s);
  assert.match(e, /href="\/exams\/wb-anm-gnm"/);
  for (const x of [e, k]) { assert.match(x, /<th scope="row">Total<\/th><td>100<\/td><td>115<\/td>/); assert.match(x, /data-papers="total"/); assert.match(x, /exam-hub\.mjs\?v=eh-1/); assert.doesNotMatch(x, /₹\s?\d/, 'no price'); }
  assert.match(k, /<div class="ex-soon" data-when-empty><h3[^>]*>Practice sets coming soon<\/h3>/); assert.match(k, /href="\/register\?alerts=1">Get an alert/);
  assert.match(k, /<div data-when-published hidden>/, 'start controls exist only in the hidden published block');
  assert.doesNotMatch(k.replace(/<div data-when-published hidden>[\s\S]*?<\/div>/, ''), /Start|Buy now|Leaderboard|rank/i);
  const m = read('public/exam-hub.mjs'); assert.match(m, /el\.hidden = total === 0/); assert.match(m, /action: 'catalogue'/);
});

test('W006: /register is labelled Exam Hub registration, links both business pages, and its form makes an exam profile only', () => {
  const r = read('public/site/register.html');
  assert.match(r, /<title>Exam Hub registration \| AZIZ<\/title>/); assert.match(r, /<span class="eyebrow">Exam Hub registration<\/span>/);
  assert.match(r, /href="\/tuition-teacher"[^>]*>Tuition Teacher<\/a> or <a href="\/coaching-centre"/);
  assert.match(r, /\/exam-register\.mjs\?v=eh-4/); assert.doesNotMatch(r, /\/register\.mjs\?v=/);
  const x = read('public/exam-register.mjs');
  assert.doesNotMatch(x, /registerInstitution/); assert.match(x, /hub\('register', formFor\(\)\)/);
  assert.doesNotMatch(x, /setItem\([^)]*password/i); assert.match(x, /Exam Hub only\. /);
  for (const f of ['displayName', 'targetExam', 'examYear', 'district', 'mobile']) assert.match(x, new RegExp("field\\('" + f + "'"), f);
  assert.doesNotMatch(x, /field\('language'|বাংলা|Bengali/, 'English only (owner, 31 Dec 2026)'); assert.match(x, /language: 'en',/);
  assert.match(x, /function openDashboard\(\) \{ S\.view = 'done'; draw\(\); setTimeout\(\(\) => location\.replace\('\/exam-hub#\/dashboard'\), 900\); \}/, 'after the email code the dashboard opens by itself');
  assert.doesNotMatch(x, /institution code|photo/i);
});

test('W007: old tuition and coaching links and a half-finished business signup go to their own forms, never to Exam Hub', () => {
  const src = read('public/exam-register.mjs'); const body = src.slice(src.indexOf('export function legacyRoute'), src.indexOf('\nconst readJSON'));
  const legacyRoute = new Function('PAGES', body.replace('export function legacyRoute', 'return function legacyRoute'))({ tuition: '/tuition-teacher', coaching: '/coaching-centre' });
  assert.deepEqual(legacyRoute('?type=tuition&utm_source=fb'), { go: '/tuition-teacher?utm_source=fb' });
  assert.deepEqual(legacyRoute('?type=coaching'), { go: '/coaching-centre' });
  assert.deepEqual(legacyRoute('', { uid: 'u1', type: 'coaching', values: {} }), { go: '/coaching-centre' });
  assert.deepEqual(legacyRoute('?utm_source=facebook&utm_medium=social&utm_campaign=jan'), { choose: 'utm_source=facebook&utm_medium=social&utm_campaign=jan' });
  assert.equal(legacyRoute('?utm_source=x&exam=1'), null); assert.equal(legacyRoute(''), null); assert.equal(legacyRoute('?alerts=1'), null);
  assert.match(src, /const route = legacyRoute\(location\.search, readJSON\(localStorage, BUSINESS_KEY\)\);\nif \(route && route\.go\) location\.replace\(route\.go\);/);
});

test('server form check: required fields, optional district and mobile, exam-only consent, no institution code', () => {
  const ok = hub.checkForm({ displayName: 'Rina Das', targetExam: 'wb-anm-gnm', examYear: 2027, examOnlyAcknowledged: true, termsAccepted: true }, 2026);
  assert.equal(ok.ok, true); assert.equal(ok.value.language, 'en'); assert.equal(ok.value.district, ''); assert.equal(ok.value.mobile, '');
  const bad = hub.checkForm({ displayName: 'R', targetExam: 'neet', examYear: 2031, language: 'bn', mobile: '12345', institutionCode: 'X' }, 2026);
  assert.deepEqual(Object.keys(bad.errors).sort(), ['displayName', 'examOnlyAcknowledged', 'examYear', 'language', 'mobile', 'targetExam', 'termsAccepted']);
  assert.equal(hub.checkForm({ displayName: '<b>Rina</b>', targetExam: 'wb-anm-gnm', examYear: 2026, language: 'en', mobile: '+919830012345', examOnlyAcknowledged: true, termsAccepted: true }, 2026).value.displayName, 'bRina/b');
  let n = 0; const id = hub.newAspirantId(() => n++ % 32); assert.match(id, /^EXM[23456789A-HJ-NP-Z]{8}$/);
});

test('routes: the four new pages and two scripts are served, and listed in the sitemap and site checks', () => {
  const ht = read('.htaccess');
  assert.match(ht, /RewriteRule \^\(tuition-teacher\|coaching-centre\|exams\)\/\?\$ public\/site\/\$1\.html \[L\]/);
  assert.match(ht, /RewriteRule \^exams\/wb-anm-gnm\/\?\$ public\/site\/exam-wb-anm-gnm\.html \[L\]/);
  assert.match(ht, /RewriteRule \^\(sign-in\\\.css\|sign-in\\\.mjs\|exam-register\\\.mjs\|exam-hub\\\.mjs\|/);
  const sm = read('public/sitemap.xml'); for (const u of ['/tuition-teacher', '/coaching-centre', '/exams', '/exams/wb-anm-gnm']) assert.ok(sm.includes('azizschoolmanagementsystem.com' + u + '</loc>'), u);
  for (const f of ['scripts/lc14-site-check.mjs', 'scripts/lc15-smoke.mjs']) assert.match(read(f), /'\/tuition-teacher', '\/coaching-centre', '\/exams', '\/exams\/wb-anm-gnm'\]/, f);
  const idx = read('functions/index.js'); assert.match(idx, /exports\.examHub = onCall\(/);
  assert.equal((read('firestore.rules').match(/examProfiles|examAspirantIds/g) || []).length, 0, 'server-only collections: no client rules');
});

test('Batch 121: /register uses the full width (form + side panel) and the content box is wider on large screens', () => {
  const r = read('public/site/register.html'); assert.match(r, /<div class="ex-reg"><div id="app"/); assert.match(r, /<aside class="card ex-side"/);
  assert.match(r, /\.ex-reg\{display:grid;grid-template-columns:minmax\(0,1fr\) minmax\(280px,400px\)/); assert.match(r, /@media\(max-width:1000px\)\{\.ex-reg\{grid-template-columns:1fr\}/);
  assert.match(read('public/site/site.css'), /@media\(min-width:1281px\)\{\.wrap\{width:min\(1360px,92%\)\}\}/);
});
