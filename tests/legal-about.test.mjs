// Legal & Compliance Phase 03 (LC-007, LC-008, LC-009): the About page, AZIZ One's status from one record, and verified claims only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const PAGES = ['index', 'features', 'pricing', 'security', 'about', 'contact', 'register', 'privacy', 'terms', 'refund-policy', 'delivery-policy'];
const main = (s) => s.slice(s.indexOf('<main'), s.indexOf('</main>'));
const words = (s) => main(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('LC-007 the About page covers the required topics with anchors and a table of contents', () => {
  const s = rd('public/site/about.html'); const t = words(s);
  for (const id of ['intro', 'founder', 'mission', 'problems', 'who', 'roles', 'capabilities', 'aziz-one', 'privacy', 'support', 'talk']) {
    assert.match(s, new RegExp('id="' + id + '"'), id); assert.match(s, new RegExp('href="#' + id + '"'), 'toc ' + id);
  }
  for (const w of ['Munna Aziz', 'Mission:', 'Vision:', 'tuition teachers', 'Coaching centres', 'Admissions and academics', 'Attendance and reporting', 'Finance:', 'School websites',
    'Google Firebase in Mumbai', 'support reference number', 'Book a demo', 'nothing to install', 'never holds a school’s fee money']) assert.ok(t.includes(w), w);
  for (const r of ['School owner', 'Principal', 'Teacher', 'Parent or guardian', 'Student', 'Visitor', 'AZIZ platform team']) assert.match(s, new RegExp('<h3>' + r + '</h3>'), r);
});

test('LC-008 AZIZ One is shown as coming soon, read from the business record, and the store link is hidden until it is available', () => {
  const about = rd('public/site/about.html');
  assert.match(about, /<span class="appbadge" data-biz-app>Coming soon<\/span>/); assert.match(about, /<a data-biz-app-link hidden href="\/contact\?topic=aziz-one">/);
  assert.match(rd('public/site/contact.html'), /<span data-biz-app>Coming soon<\/span>/);
  const site = rd('public/site/site.js');
  assert.match(site, /'coming-soon': 'Coming soon'/); assert.match(site, /appStatus === 'available' && \/\^https:\\\/\\\/play\\\.google\\\.com/);
  const lb = require('../functions/legal-business.js');
  assert.equal(lb.DEFAULTS.appStatus, 'coming-soon');
  assert.equal(lb.validate({ appStatus: 'available', appUrl: 'https://evil.example/app' }).ok, false, 'only a Google Play link');
  assert.equal(lb.validate({ appStatus: 'available', appUrl: 'https://play.google.com/store/apps/details?id=com.aziz.one' }).ok, true);
  for (const p of PAGES) assert.doesNotMatch(words(rd('public/site/' + p + '.html')), /AZIZ One (is|app is) (now )?available|download AZIZ One/i, p + ' must not imply the app is released');
});

test('LC-009 no unverified claims on any public page: no customer counts, testimonials, awards, certifications, uptime or absolute security promises', () => {
  const bad = [/trusted by/i, /[0-9][0-9,]*\+ ?(schools|students|users|teachers)/i, /\b(award|ISO ?27001|SOC ?2|PCI[- ]DSS|GDPR compliant|certified (secure|partner))/i, /99\.\d+ ?%/, /uptime (promise|guarantee)/i,
    /\b(bank|military)[- ]grade/i, /100% (secure|safe)/i, /\bnever (be )?hacked/i, /data-count=/, /Sample Public School|Demo Academy|Example International/, /24 ?\/ ?7 support/i, /recovery drills are part of our routine/i, /from ever reading/i];
  for (const p of PAGES) { const t = words(rd('public/site/' + p + '.html')); for (const re of bad) assert.doesNotMatch(t, re, p + ': ' + re); }
});

test('LC-009 every public page is reachable without login at its canonical address, and every internal link resolves', () => {
  const ht = rd('.htaccess');
  const routes = new Set(['/']);
  for (const m of ht.matchAll(/RewriteRule \^\(([a-z|-]+)\)\/\?\$ public\/site\//g)) m[1].split('|').forEach((r) => routes.add('/' + r));
  for (const r of ['/app', '/admin', '/school', '/tuition', '/coaching', '/teacher', '/verify', '/pay', '/track', '/exam-hub', '/login']) routes.add(r);
  for (const p of PAGES) {
    const s = rd('public/site/' + p + '.html'); const path = p === 'index' ? '/' : '/' + p;
    assert.ok(routes.has(path), p + ' has a public route');
    assert.match(s, new RegExp('<link rel="canonical" href="https://azizschoolmanagementsystem\\.com' + path.replace(/\//g, '\\/') + '"'), p + ' canonical');
    assert.doesNotMatch(s, /firebase-auth|onAuthStateChanged|signInWith/, p + ' needs no sign-in');
    for (const m of s.matchAll(/href="(\/[^"#?]*)/g)) { const u = m[1].replace(/\/$/, '') || '/'; if (/\.(css|js|png|svg|ico|webmanifest|woff2?)$/.test(u)) continue; assert.ok(routes.has(u), p + ' links to unknown ' + u); }
    for (const m of s.matchAll(/href="#([^"]+)"/g)) if (m[1] !== 'main') assert.match(s, new RegExp('id="' + m[1] + '"'), p + ' anchor #' + m[1]);
  }
});

test('LC-009 the security page makes no absolute promises', () => {
  const t = words(rd('public/site/security.html'));
  assert.match(t, /designed to stop one school from reading another’s records/); assert.match(t, /Backups are taken automatically on a schedule/);
  assert.match(t, /privacy policy explains how long records are kept/);
});
