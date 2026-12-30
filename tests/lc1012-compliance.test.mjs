// Legal & Compliance Mark 04 Phases 10 to 12 (LC-034 to LC-043): pure rules and wiring, without the emulator.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r/g, '');
const X = require('../functions/compliance.js'); const P = require('../functions/policies.js');
const DAY = 86400000;

test('LC-036: the owner keeps full access; others only their roles; desk access splits privacy and payment tickets', () => {
  assert.ok(X.isOwnerAdmin({ email: 'o' })); assert.ok(X.hasRole({}, 'legal-publisher'));
  const ed = { legalRoles: ['legal-editor'] }; assert.ok(X.hasRole(ed, 'legal-editor')); assert.ok(!X.hasRole(ed, 'legal-publisher')); assert.ok(!X.hasRole(null, 'legal-editor'));
  assert.deepEqual(X.cleanRoles(['legal-editor', 'x', 'legal-editor', 'finance-approver']), ['legal-editor', 'finance-approver']);
  const sup = X.deskAccess({ admin: { legalRoles: ['support-agent'] } }); assert.equal(sup.ok, true); assert.equal(sup.privacy, false); assert.equal(X.deskAllowed(sup, 'privacy'), false); assert.equal(X.deskAllowed(sup, 'billing'), true);
  assert.equal(X.deskAccess({ admin: { legalRoles: ['legal-editor'] } }).ok, false, 'an editor is not on the support desk');
  const staff = X.deskAccess({ staff: { status: 'active', perms: { support: true, payments: false } } }); assert.equal(X.deskAllowed(staff, 'refund'), false); assert.equal(X.deskAllowed(staff, 'general'), true);
  assert.equal(X.deskAccess({ staff: { status: 'revoked', perms: { support: true } } }).ok, false);
  const idx = rd('functions/index.js'); assert.match(idx, /async function legalRoleGate\(request, role, opt = \{\}\)/); assert.match(idx, /'denied-role'/);
  assert.match(idx, /makeRefundApi\(\{ db, Timestamp, requirePlatformAdmin: \(request, opt\) => legalRoleGate\(request, 'finance-approver', opt\)/);
  assert.match(idx, /if \(target === who\.uid\) throw new HttpsError\('failed-precondition', 'You cannot change your own roles/);
  const pol = rd('functions/policies.js'); assert.match(pol, /ROLE_FOR = \{ saveDraft: 'legal-editor', copyEnglish: 'legal-editor', publish: 'legal-publisher', rollback: 'legal-publisher', migrate: 'legal-publisher'/);
});

test('LC-035: policy text is plain; script tags cannot get in; an important change is announced', () => {
  const c = P.cleanSections([{ id: 'a1', title: '<b>T</b>', audiences: ['all'], body: '<script>alert(1)</script> <img src=x onerror=alert(1)> text' }]);
  assert.ok(c.ok); assert.doesNotMatch(c.sections[0].body + c.sections[0].title, /[<>]/);
  for (const f of ['public/policy-admin.mjs', 'public/compliance-admin.mjs', 'public/site/site.js']) assert.doesNotMatch(rd(f), /innerHTML|outerHTML|insertAdjacentHTML|document\.write/, f);
  const pol = rd('functions/policies.js'); assert.match(pol, /if \(material && l === 'en'\) tx\.set\(db\.doc\('policyNotices\//); assert.match(rd('public/account.mjs'), /a new ' \+ n\.name/);
});

test('LC-040: a translation needs English first and a checked-by-a-person tick; it never changes acceptance by itself', () => {
  assert.equal(X.translationCheck({ locale: 'en' }), ''); assert.match(X.translationCheck({ locale: 'bn', translationApproved: true, englishLatest: null }), /English version first/);
  assert.match(X.translationCheck({ locale: 'hi', translationApproved: false, englishLatest: { n: 1 } }), /qualified person/); assert.equal(X.translationCheck({ locale: 'hi', translationApproved: true, englishLatest: { n: 1 } }), '');
  assert.match(X.translationCheck({ locale: 'fr', translationApproved: true, englishLatest: { n: 1 } }), /Unknown language/);
  const pol = rd('functions/policies.js'); assert.match(pol, /d = \{ \.\.\.d, change: 'minor' \};/); assert.match(pol, /l !== 'en' && enLatest \? enLatest\.acceptanceKey/); assert.match(pol, /locale: \['bn', 'hi'\]\.includes\(d\.locale\) \? d\.locale : 'en'/);
  const site = rd('public/site/site.js'); assert.match(site, /not yet available in the language you chose/); assert.match(site, /publicPolicy\?type=' \+ t \+ \(lang \? '&lang=' \+ lang : ''\)/);
});

test('LC-034/037: numbers by month in India time, coverage, counts only', () => {
  const now = Date.UTC(2026, 11, 30, 6); const r = X.byMonth([{ atMs: now, key: 'a' }, { atMs: Date.UTC(2026, 10, 30, 20), key: 'a' }, { atMs: Date.UTC(2025, 0, 1), key: 'a' }], now, 6);
  assert.equal(r.months.length, 6); assert.equal(r.months[5], '2026-12'); assert.deepEqual(r.series.a, [0, 0, 0, 0, 0, 2], '30 Nov 20:00 UTC is 1 Dec in India');
  const cov = X.coverage([{ terms: '2026-11-1', privacy: '2026-11-1' }, { terms: 'old', privacy: 'x' }, { terms: '' }], { terms: '2026-11-1', privacy: '2026-11-1' });
  assert.deepEqual([cov.total, cov.current, cov.older, cov.none, cov.percent], [3, 1, 1, 1, 33]);
  const idx = rd('functions/index.js'); const an = idx.slice(idx.indexOf("if (a === 'analytics')"), idx.indexOf("if (a === 'roles')")); assert.doesNotMatch(an, /studentId|guardian|email/, 'no personal fields in the analytics');
});

test('LC-043: support report by IST dates; median, averages, backlog; CSV without names or messages', () => {
  assert.match(X.rangeOf('2026-12-10', '2026-12-01', 0).error, /after the end/); assert.match(X.rangeOf('2025-01-01', '2026-12-30', 0).error, /one year/);
  const rg = X.rangeOf('2026-12-01', '2026-12-31', 0); assert.equal(rg.fromMs, Date.parse('2026-12-01T00:00:00+05:30'));
  const now = Date.parse('2026-12-30T12:00:00+05:30'); const t0 = Date.parse('2026-12-10T10:00:00+05:30');
  const tickets = [{ category: 'billing', status: 'resolved', createdAtMs: t0, firstResponseAtMs: t0 + 2 * 3600000, resolvedAtMs: t0 + 10 * 3600000 }, { category: 'general', status: 'open', createdAtMs: now - 2 * DAY }, { category: 'general', status: 'open', createdAtMs: now - 10 * DAY, firstResponseAtMs: now - 9 * DAY }, { category: 'x', status: 'open', createdAtMs: Date.parse('2026-11-01T00:00:00+05:30') }];
  const r = X.supportReport(tickets, rg, now); assert.equal(r.received, 3); assert.equal(r.firstReplyHours.median, 13); assert.equal(r.resolveHours.median, 10);
  assert.deepEqual(r.backlog, { 'under 1 day': 0, '1 to 3 days': 1, '3 to 7 days': 0, 'over 7 days': 2 }); assert.match(r.timezone, /IST/);
  const csv = X.reportCsv(r, (k) => k); assert.match(csv, /counts only, no names or messages/); assert.doesNotMatch(csv, /@/);
  const se = rd('functions/support-enquiry.js'); assert.match(se, /async verify\(me, d\)/); assert.match(se, /if \(!e\.verifiedAtMs\) throw new HttpsError\('failed-precondition', 'Check who is asking first/);
  assert.match(rd('public/legal-admin.mjs'), /Never ask for an OTP, PIN or password to check it/);
});

test('LC-038/039: footer with four groups on every page, payment note without badges, policy page tools, print and reduced motion', () => {
  for (const f of ['index', 'features', 'pricing', 'about', 'contact', 'security', 'privacy', 'terms', 'register', 'refund-policy', 'delivery-policy']) { const h = rd('public/site/' + f + '.html');
    for (const x of ['aria-label="Product"', 'aria-label="Company"', 'aria-label="Legal and policies"', '<h4>Contact</h4>', 'href="/privacy"', 'href="/terms"', 'href="/refund-policy"', 'href="/delivery-policy"', 'href="/contact?topic=demo"', 'data-year', 'processed by Razorpay']) assert.ok(h.includes(x), f + ' ' + x);
    assert.doesNotMatch(h, /PCI[- ]DSS|ISO 27001|verified by razorpay|razorpay[- ]certified/i, f + ': no unapproved badges'); }
  const css = rd('public/site/site.css'); assert.match(css, /@media print\{/); assert.match(css, /prefers-reduced-motion:reduce/);
  const site = rd('public/site/site.js'); for (const x of ['Search this policy', 'Print or save as PDF', 'Related policies', 'Back to top', 'Contact support']) assert.ok(site.includes(x), x);
  assert.match(rd('public/account.mjs'), /The Terms \(azizschoolmanagementsystem\.com\/terms\) and the Refund and Cancellation Policy/);
  assert.match(rd('functions/commerce.js'), /shared-test-key/);
});
