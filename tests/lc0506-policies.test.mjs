// Legal & Compliance Mark 02 Phases 05 and 06 (LC-014 to LC-020): the pure rules and the wiring, without the emulator.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r/g, '');
const P = require('../functions/policies.js'); const { DRAFTS, APPROVALS } = require('../functions/policy-drafts.js');
const DAY = 86400000; const now = Date.UTC(2026, 11, 30, 6);

test('LC-014: the terms draft covers the PDF topics, for every role, and keeps statutory rights', () => {
  const c = P.cleanSections(DRAFTS.terms); assert.ok(c.ok, c.error);
  const all = DRAFTS.terms.map((x) => x.title + ' ' + x.body).join('\n').toLowerCase();
  for (const w of ['eligib', 'authorised', 'school owner', 'staff', 'parent', 'tuition', 'coaching', 'password', 'role', 'free trial', 'setup fee', 'monthly', 'quarterly', 'half-yearly', 'yearly', 'gst', 'discount', 'custom', 'renewal',
    'automatic renewal', 'upgrade', 'downgrade', 'expir', 'grace', 'suspend', 'cancel', 'refund', 'delivered online', 'domain', 'storage', 'intellectual property', 'upload', 'acceptable use', 'spam', 'privacy', 'razorpay',
    'institution', 'maintenance', 'beta', 'aziz one', 'export', 'liab', 'outside our', 'dispute', 'laws of india', 'consumer protection act', 'changes', 'contact'])
    assert.ok(all.includes(w), 'terms mention: ' + w);
  for (const a of ['school-owner', 'coaching-owner', 'tuition-teacher', 'staff', 'parent', 'student']) assert.ok(P.sectionsFor(DRAFTS.terms, a).length >= 10, a);
  const kid = P.sectionsFor(DRAFTS.terms, 'student').map((x) => x.id); for (const id of ['billing', 'renewals', 'failed-payments', 'cancellation', 'plans']) assert.ok(!kid.includes(id), 'student does not get ' + id);
  // Statutory rights are kept, never removed.
  assert.match(all, /nothing here (limits|removes) rights/); assert.match(all, /consumer commission/);
});

test('LC-015: open owner decisions stay open; no no-refund rule is chosen silently; the figures are the approved ones', () => {
  // The owner decided the last two on 30 Dec 2026, so the terms draft has no open item left; every decision in the list is approved.
  assert.deepEqual(P.openItems(DRAFTS.terms), []); assert.ok(APPROVALS.every((a) => a.status === 'approved' && a.decided));
  assert.match(DRAFTS.terms.find((x) => x.id === 'failed-payments').body, /grace period of 7 days/);
  for (const id of ['tuition', 'coaching']) assert.match(DRAFTS.terms.find((x) => x.id === id).body, /is free\. Every feature/);
  const t = DRAFTS.terms.map((x) => x.body).join('\n');
  for (const f of ['7 days', '2 working days', '5 to 7 working days', '30 days', '24 hours', '12 months', '365 days', '8 years', '48 hours', 'Malda', '10:00 AM to 6:00 PM', '7 days follows']) assert.ok(t.includes(f), f);
  assert.doesNotMatch(t, /no refunds? (at all|whatsoever|under any)/i);
});

test('LC-016: the data-processing schedule names the fiduciary and processor, children, sub-processors, breaches and exit; it needs a lawyer first', () => {
  const t = DRAFTS.dps.map((x) => x.title + ' ' + x.body).join('\n');
  for (const w of ['Data Fiduciary', 'Data Processor', 'Children', 'Google Cloud', 'asia-south1', 'Resend', 'Razorpay', 'Hostinger', 'breach', 'Data Protection Board', 'export', 'deleted']) assert.ok(t.includes(w), w);
  assert.ok(P.openItems(DRAFTS.dps).some((x) => /lawyer/.test(x.text)));
  assert.ok(DRAFTS.dps.every((x) => x.audiences.includes('institution')));
});

test('LC-017: fingerprints, publishing refusals, keys and the version in force', () => {
  const s = P.cleanSections(DRAFTS.terms).sections; const h = P.contentHash('terms', 'en', s);
  assert.match(h, /^[0-9a-f]{64}$/); assert.equal(P.contentHash('terms', 'en', JSON.parse(JSON.stringify(s))), h);
  assert.notEqual(P.contentHash('terms', 'en', [{ ...s[0], body: s[0].body + '.' }, ...s.slice(1)]), h);
  const ok = s.map((x) => ({ ...x, body: x.body.replace(/\[OPEN:[^\]]*\]/g, 'x') }));
  const chk = (o) => P.publishCheck({ type: 'terms', sections: ok, approve: true, change: 'minor', effectiveAtMs: now, nowMs: now, ...o });
  assert.equal(chk({}), ''); assert.match(chk({ approve: false }), /approval/); assert.match(chk({ change: '' }), /small correction/);
  assert.match(chk({ sections: [...ok, { id: 'x1', title: 'X', audiences: ['all'], body: 'Days: [OPEN: decide]' }] }), /open item/); assert.match(chk({ effectiveAtMs: now - DAY }), /past/); assert.match(chk({ effectiveAtMs: now + 200 * DAY }), /120 days/);
  assert.match(chk({ change: 'material', effectiveAtMs: now + 10 * DAY }), /30 days/); assert.equal(chk({ change: 'material', effectiveAtMs: now + 30 * DAY }), '');
  assert.equal(P.publishCheck({ type: 'privacy', sections: ok, approve: true, change: 'material', effectiveAtMs: now, nowMs: now }), '');
  assert.equal(P.nextKey('terms', '', false, 1), '2026-11-1'); assert.equal(P.nextKey('terms', 'terms-v2', false, 3), 'terms-v2'); assert.equal(P.nextKey('terms', '2026-11-1', true, 4), 'terms-v4');
  const ptr = { versions: [{ n: 1, effectiveAtMs: now - DAY, acceptanceKey: 'a' }, { n: 2, effectiveAtMs: now + 30 * DAY, acceptanceKey: 'b' }] };
  assert.equal(P.resolve(ptr, now).current.n, 1); assert.equal(P.resolve(ptr, now).upcoming.n, 2); assert.equal(P.resolve(ptr, now + 31 * DAY).current.n, 2);
  ptr.versions.push({ n: 3, effectiveAtMs: now, acceptanceKey: 'a' }); assert.equal(P.resolve(ptr, now).current.n, 3); assert.equal(P.resolve(ptr, now).upcoming, null);
  assert.equal(P.cleanSections([{ id: 'a b', title: 'x', body: 'y', audiences: ['all'] }]).ok, false); assert.equal(P.cleanSections([{ id: 'ab', title: 'Xy', body: 'yy', audiences: ['nobody'] }]).ok, false);
  assert.doesNotMatch(P.cleanSections([{ id: 'ab', title: 'Xy', body: '<script>x</script>', audiences: ['all'] }]).sections[0].body, /</);
});

test('LC-018/019: who is asked for what; one ledger id per person, place, version and action', () => {
  assert.deepEqual(P.needsFor({ kind: 'family', relation: 'student' }), []); assert.deepEqual(P.needsFor({ kind: 'family', relation: 'parent' }).map((x) => x.type), ['guardian']);
  assert.deepEqual(P.needsFor({ kind: 'school', role: 'owner' }).map((x) => x.type), ['dps']); assert.deepEqual(P.needsFor({ kind: 'coaching' }).map((x) => x.type), ['dps']);
  assert.deepEqual(P.needsFor({ kind: 'school', role: 'teacher' }), []);
  assert.deepEqual(P.personalNeeds([{ kind: 'family', relation: 'student' }]), []); assert.equal(P.personalNeeds([{ kind: 'school', role: 'teacher' }]).length, 2);
  assert.equal(P.kindFor('terms'), 'contract'); assert.equal(P.kindFor('privacy'), 'notice'); assert.equal(P.kindFor('marketing'), 'optional'); assert.equal(P.kindFor('guardian'), 'guardian');
  const e = { uid: 'u1', workspaceId: 'school:abcd', policyType: 'terms', acceptanceKey: 'terms-v2', action: 'accept' };
  assert.equal(P.ledgerId(e), P.ledgerId({ ...e, atMs: 5 })); assert.notEqual(P.ledgerId(e), P.ledgerId({ ...e, acceptanceKey: 'terms-v3' }));
  assert.notEqual(P.ledgerId({ ...e, policyType: 'marketing', action: 'consent', atMs: 1 }), P.ledgerId({ ...e, policyType: 'marketing', action: 'consent', atMs: 2 }));
  assert.equal(P.fill('Hi {{proprietor}} {{unknown}}', { proprietor: 'Munna Aziz' }), 'Hi Munna Aziz {{unknown}}');
});

test('LC-017 to LC-020: wiring, immutability and safe screens', () => {
  const src = rd('functions/policies.js'); const idx = rd('functions/index.js');
  assert.doesNotMatch(src, /verRef\([^)]*\)\.(update|delete|set)\(|policyVersions\/[^\n]*\.(update|delete)\(/); assert.match(src, /tx\.create\(verRef/);
  assert.doesNotMatch(src, /policyAcceptances[^\n]*\.(update|delete)\(/); assert.match(src, /ref\.create\(/);
  assert.match(idx, /exports\.adminPolicy = onCall/); assert.match(idx, /exports\.publicPolicy = /);
  for (const n of ['getConsentStatus', 'acceptSchoolConsent', 'registerSchool', 'registerInstitution', 'activateSchool', 'accountData', 'adminConsentList']) assert.match(idx, new RegExp('exports\\.' + n + ' = onCall\\([^\\n]*\\n  await syncLegal\\(\\);'), n);
  assert.doesNotMatch(rd('firestore.rules'), /policyVersions|policyDrafts|policyAcceptances|policyPointers/, 'browsers get no rule, so they cannot read or write these');
  const ui = rd('public/policy-admin.mjs'); assert.doesNotMatch(ui, /innerHTML|checked: true|checked = true/); assert.match(ui, /I, the owner, have read this version and approve publishing it/);
  const site = rd('public/site/site.js'); assert.doesNotMatch(site, /innerHTML/); assert.match(site, /publicPolicy\?type=/);
  for (const [f, ty] of [['terms', 'terms'], ['privacy', 'privacy'], ['refund-policy', 'refund'], ['delivery-policy', 'delivery']]) assert.match(rd('public/site/' + f + '.html'), new RegExp('data-policy="' + ty + '"'));
  assert.match(rd('public/legal-admin.mjs'), /'policies', 'Policies & versions'/); assert.match(rd('public/admin.mjs'), /legal-admin\.mjs\?v=lc116-1/);
  assert.match(rd('.htaccess'), /policy-admin\\\.mjs/);
  const acc = rd('public/account.mjs'); assert.match(acc, /action: 'policyAccept'/); assert.doesNotMatch(acc.slice(acc.indexOf('const needRow')), /checked: true/);
});
