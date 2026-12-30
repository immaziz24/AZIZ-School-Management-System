'use strict';
// Legal & Compliance Mark 02 Phases 05 and 06 (LC-014 to LC-020): policy drafts, immutable published versions with a content
// hash, rollback by a new version, and one acceptance ledger that tells a notice read apart from a contract accepted and an
// optional consent.
//
// Where things live (server only; browsers cannot read or write any of these, and nothing here ever changes a published version):
//   policyDrafts/{type}__{locale}           the draft being edited (rev number, so two tabs cannot overwrite each other)
//   policyVersions/{type}__{locale}__v{n}   a published version: created once, never updated or deleted
//   policyPointers/{type}__{locale}         list of published versions with their effective dates and acceptance keys
//   policyAcceptances/{id}                  one record per person, workspace, policy, version and action; created once
//
// Acceptance keys (LC-020): existing records hold the old version names ('2026-11-1'). A version published as a small
// correction keeps the previous key, so nobody is asked again. Only a version published as an important change gets a new
// key (for example 'terms-v3'), and only then are people asked to accept again.
const nodeCrypto = require('crypto');
const { DRAFTS, APPROVALS } = require('./policy-drafts');

const LOCALES = ['en', 'bn', 'hi']; // LC-040: Bengali and Hindi only as checked translations of a published English version
const compliance = require('./compliance');
const TYPES = {
  terms: { name: 'Terms and Conditions', kind: 'contract', url: '/terms', noticeDays: 30 },
  privacy: { name: 'Privacy Policy', kind: 'notice', url: '/privacy-policy', noticeDays: 0 },
  refund: { name: 'Refund and Cancellation Policy', kind: 'contract', url: '/refund-policy', noticeDays: 30 },
  delivery: { name: 'Digital Service Delivery Policy', kind: 'notice', url: '/delivery-policy', noticeDays: 0 },
  dps: { name: 'Institution data-processing schedule', kind: 'contract', url: '/terms#dps', noticeDays: 30, institutionOnly: true },
};
const LEGACY_KEYS = { terms: '2026-11-1', privacy: '2026-11-1' };
const AUDIENCES = ['all', 'institution', 'school-owner', 'coaching-owner', 'tuition-teacher', 'staff', 'parent', 'student'];
const OWNER_AUDIENCE = { school: 'school-owner', coaching: 'coaching-owner', tuition: 'tuition-teacher' };
const ACTIONS = ['accept', 'acknowledge', 'consent', 'withdraw', 'authorise'];
const DAY = 86400000;

const clean = (v, n) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/[<>]/g, '').slice(0, n);
const keyOf = (type, locale) => type + '__' + locale;

// ---------- pure (the unit tests run these on their own) ----------
function cleanSections(input) {
  if (!Array.isArray(input) || !input.length) return { ok: false, error: 'Add at least one section.' };
  if (input.length > 120) return { ok: false, error: 'At most 120 sections.' };
  const out = []; const seen = new Set();
  for (const [i, x] of input.entries()) {
    const id = String((x && x.id) || '').trim().toLowerCase();
    if (!/^[a-z][a-z0-9-]{1,39}$/.test(id)) return { ok: false, error: 'Section ' + (i + 1) + ' needs a short id (letters, numbers and dashes).' };
    if (seen.has(id)) return { ok: false, error: 'Two sections share the id "' + id + '".' };
    seen.add(id);
    const title = clean(x.title, 140).replace(/\s+/g, ' ').trim(); if (title.length < 2) return { ok: false, error: 'Section ' + (i + 1) + ' needs a title.' };
    const body = clean(x.body, 8000).trim(); if (body.length < 2) return { ok: false, error: 'Section "' + title + '" is empty.' };
    const aud = [...new Set((Array.isArray(x.audiences) ? x.audiences : []).map(String))].filter((a) => AUDIENCES.includes(a));
    if (!aud.length) return { ok: false, error: 'Choose who section "' + title + '" is for.' };
    out.push({ id, title, audiences: aud, body });
  }
  return { ok: true, sections: out };
}
const canonical = (type, locale, sections) => JSON.stringify({ type, locale, sections: sections.map((x) => ({ id: x.id, title: x.title, audiences: [...x.audiences].sort(), body: x.body })) });
const contentHash = (type, locale, sections) => nodeCrypto.createHash('sha256').update(canonical(type, locale, sections), 'utf8').digest('hex');
function openItems(sections) {
  const out = [];
  for (const x of sections || []) { const m = String(x.body || '').match(/\[OPEN:[^\]]*\]/g) || []; for (const t of m) out.push({ section: x.id, title: x.title, text: t.slice(6, -1).trim() }); }
  return out;
}
function diffSections(before, after) {
  const a = new Map((before || []).map((x) => [x.id, x])); const b = new Map((after || []).map((x) => [x.id, x]));
  const same = (x, y) => x.title === y.title && x.body === y.body && [...x.audiences].sort().join() === [...y.audiences].sort().join();
  return { added: [...b.keys()].filter((k) => !a.has(k)), removed: [...a.keys()].filter((k) => !b.has(k)),
    changed: [...b.keys()].filter((k) => a.has(k) && !same(a.get(k), b.get(k))), unchanged: [...b.keys()].filter((k) => a.has(k) && same(a.get(k), b.get(k))).length };
}
// Which published version is in force now, and which one is waiting for its date.
function resolve(pointer, nowMs) {
  const list = (pointer && Array.isArray(pointer.versions) ? pointer.versions : []).slice().sort((x, y) => x.n - y.n);
  const live = list.filter((v) => v.effectiveAtMs <= nowMs); const current = live.length ? live[live.length - 1] : null;
  // A version published later replaces any older one still waiting for its date.
  const later = list.filter((v) => v.effectiveAtMs > nowMs && (!current || v.n > current.n));
  return { current, upcoming: later.length ? later[later.length - 1] : null, latest: list.length ? list[list.length - 1].n : 0 };
}
// The acceptance key a new version gets: a new one only for an important change.
const nextKey = (type, prevKey, material, n) => (material ? type + '-v' + n : prevKey || LEGACY_KEYS[type] || type + '-v' + n);
// Checks before publishing. Pure, so every refusal can be tested.
function publishCheck({ type, sections, approve, change, effectiveAtMs, nowMs }) {
  if (!TYPES[type]) return 'Unknown policy.';
  if (approve !== true) return 'Tick the owner approval box first.';
  if (change !== 'material' && change !== 'minor') return 'Say whether this is an important change or a small correction.';
  const open = openItems(sections); if (open.length) return 'This draft still has ' + open.length + ' open item' + (open.length === 1 ? '' : 's') + ' for the owner to decide (first: ' + open[0].text + '). Decide them and remove the [OPEN: ...] text first.';
  if (!Number.isFinite(effectiveAtMs) || effectiveAtMs < nowMs - 10 * 60000) return 'The date it takes effect cannot be in the past.';
  if (effectiveAtMs > nowMs + 120 * DAY) return 'Choose a date within the next 120 days.';
  const days = TYPES[type].noticeDays; if (change === 'material' && days && effectiveAtMs < nowMs + days * DAY - 60000) return 'An important change to the ' + TYPES[type].name + ' needs at least ' + days + ' days\' notice. Choose a date on or after ' + new Date(nowMs + days * DAY).toISOString().slice(0, 10) + '.';
  return '';
}
// LC-019: what each kind of person is asked for in a workspace, on top of their own account's Terms and Privacy Policy
// (personalNeeds). The owner accepts for the institution; a parent authorises for their child; staff and students are never
// shown institution or billing terms, and a student is never asked for anything that blocks them.
function needsFor(w) {
  if (!w || (w.kind === 'family' && w.relation === 'student')) return [];
  if (w.kind === 'family') return [{ type: 'guardian', action: 'authorise', capacity: 'guardian' }];
  const owner = (w.kind === 'school' && w.role === 'owner') || w.kind === 'tuition' || w.kind === 'coaching';
  return owner ? [{ type: 'dps', action: 'accept', capacity: 'institution' }] : [];
}
// The person's own account: everyone accepts the Terms and reads the Privacy Policy, except someone who is only a student.
function personalNeeds(ws) {
  const list = Array.isArray(ws) ? ws : [];
  if (list.length && list.every((w) => w.kind === 'family' && w.relation === 'student')) return [];
  return [{ type: 'terms', action: 'accept', capacity: 'personal' }, { type: 'privacy', action: 'acknowledge', capacity: 'personal' }];
}
const actionFor = (type) => (type === 'guardian' ? 'authorise' : type === 'marketing' ? 'consent' : TYPES[type] && TYPES[type].kind === 'notice' ? 'acknowledge' : 'accept');
const kindFor = (type) => (type === 'guardian' ? 'guardian' : type === 'marketing' ? 'optional' : TYPES[type] ? TYPES[type].kind : 'other');
// One id per person, workspace, policy, version and action, so a double click, a second tab or an app retry never makes two records.
const ledgerId = (e) => [e.uid, e.workspaceId || 'self', e.policyType, e.acceptanceKey || '-', e.action, e.action === 'consent' || e.action === 'withdraw' ? String(e.atMs) : ''].join('__').replace(/[^A-Za-z0-9_.-]/g, '-').slice(0, 300);
function sectionsFor(sections, audience) {
  return (sections || []).filter((x) => x.audiences.includes('all') || x.audiences.includes(audience) || (x.audiences.includes('institution') && ['school-owner', 'coaching-owner', 'tuition-teacher'].includes(audience)));
}
const fill = (text, biz) => String(text || '').replace(/\{\{(displayName|proprietor|addressText|supportEmail|phoneDisplay|website)\}\}/g, (m, k) => (biz && typeof biz[k] === 'string' && biz[k].trim() ? biz[k].trim() : m));

// ---------- server ----------
function makePolicies(deps) {
  const { db, Timestamp, HttpsError, requirePlatformAdmin, audit, workspacesOf, business, nowMs = () => Date.now() } = deps;
  const bad = (m) => new HttpsError('invalid-argument', m); const no = (m) => new HttpsError('failed-precondition', m);
  const draftRef = (t, l) => db.doc('policyDrafts/' + keyOf(t, l)); const ptrRef = (t, l) => db.doc('policyPointers/' + keyOf(t, l));
  const verRef = (t, l, n) => db.doc('policyVersions/' + keyOf(t, l) + '__v' + n);
  const typeOf = (d) => { const t = String(d.type || ''); if (!TYPES[t]) throw bad('Unknown policy.'); return t; };
  const localeOf = (d) => { const l = String(d.locale || 'en'); if (!LOCALES.includes(l)) throw bad('Choose English, Bengali or Hindi.'); return l; };
  const getDraft = async (t, l) => { const s = await draftRef(t, l).get(); if (s.exists) return { ...s.data(), builtIn: false };
    return { sections: l === 'en' && DRAFTS[t] ? DRAFTS[t].map((x) => ({ ...x, audiences: [...x.audiences] })) : [], rev: 0, savedAtMs: 0, savedBy: '', builtIn: true }; };
  const versionOut = (x, full) => { const out = { n: x.version, versionId: x.versionId, effectiveAtMs: x.effectiveAtMs, publishedAtMs: x.publishedAtMs, publishedBy: x.publishedByEmail || '', material: x.material === true,
    acceptanceKey: x.acceptanceKey, rollbackOf: x.rollbackOf || 0, contentHash: x.contentHash, hashOk: contentHash(x.type, x.locale, x.sections || []) === x.contentHash, sections: (x.sections || []).length };
    if (full) out.content = x.sections; return out; };

  // Keeps LEGAL_VERSIONS in step with what is in force (cached for a minute). With nothing published it stays on the old names.
  let cache = { at: 0, keys: null };
  async function currentKeys() {
    if (cache.keys && nowMs() - cache.at < 60000) return cache.keys;
    const keys = { ...LEGACY_KEYS };
    try { for (const t of ['terms', 'privacy', 'dps']) { const p = await ptrRef(t, 'en').get(); const r = resolve(p.exists ? p.data() : null, nowMs()); if (r.current) keys[t] = r.current.acceptanceKey; } }
    catch { return cache.keys || keys; }
    cache = { at: nowMs(), keys }; return keys;
  }
  const forget = () => { cache = { at: 0, keys: null }; };

  async function list() {
    const out = [];
    for (const t of Object.keys(TYPES)) {
      const [p, d] = await Promise.all([ptrRef(t, 'en').get(), draftRef(t, 'en').get()]); const r = resolve(p.exists ? p.data() : null, nowMs());
      const dr = d.exists ? d.data() : { sections: DRAFTS[t] || [], rev: 0 };
      out.push({ type: t, name: TYPES[t].name, kind: TYPES[t].kind, url: TYPES[t].url, current: r.current, upcoming: r.upcoming, latest: r.latest, draftRev: dr.rev || 0, draftSections: (dr.sections || []).length,
        draftOpen: openItems(dr.sections).length, draftBuiltIn: !d.exists, legacyKey: LEGACY_KEYS[t] || '' });
    }
    const tr = {}; for (const ty of Object.keys(TYPES)) for (const lo of ['bn', 'hi']) { const p = await ptrRef(ty, lo).get(); const r = resolve(p.exists ? p.data() : null, nowMs()); if (r.latest) tr[ty + '__' + lo] = { latest: r.latest, current: r.current }; }
    return { types: out, approvals: APPROVALS, audiences: AUDIENCES, locales: compliance.LOCALES, translations: tr };
  }
  async function get(request) {
    const d = request.data || {}; const t = typeOf(d); const l = localeOf(d); const dr = await getDraft(t, l);
    return { type: t, name: TYPES[t].name, draft: dr, hash: dr.sections.length ? contentHash(t, l, dr.sections) : '', open: openItems(dr.sections) };
  }
  async function saveDraft(request, who) {
    const d = request.data || {}; const t = typeOf(d); const l = localeOf(d); const c = cleanSections(d.sections); if (!c.ok) throw bad(c.error);
    const base = Number(d.baseRev); if (!Number.isInteger(base) || base < 0) throw bad('Reload the draft first.');
    return db.runTransaction(async (tx) => {
      const ref = draftRef(t, l); const s = await tx.get(ref); const rev = s.exists ? Number(s.data().rev) || 0 : 0;
      if (rev !== base) throw no('Someone saved this draft in another tab a moment ago (now revision ' + rev + '). Reload it before saving.');
      tx.set(ref, { type: t, locale: l, sections: c.sections, rev: rev + 1, savedAtMs: nowMs(), savedBy: who.email });
      audit(tx, who, 'policy-draft-save', { type: t, locale: l, rev: rev + 1, sections: c.sections.length });
      return { ok: true, rev: rev + 1, hash: contentHash(t, l, c.sections), open: openItems(c.sections) };
    });
  }
  async function diff(request) {
    const d = request.data || {}; const t = typeOf(d); const l = localeOf(d); const [dr, p] = await Promise.all([getDraft(t, l), ptrRef(t, l).get()]);
    const r = resolve(p.exists ? p.data() : null, nowMs()); const n = r.latest; let before = [];
    if (n) { const v = await verRef(t, l, n).get(); before = v.exists ? v.data().sections : []; }
    return { against: n, ...diffSections(before, dr.sections), open: openItems(dr.sections) };
  }
  // Publishing makes a new version that never changes again. Two Super Admins publishing at once: the second is refused.
  async function publishSections(who, t, l, sections, d, rollbackOf) {
    let enLatest = null;
    if (l !== 'en') { const ep = await ptrRef(t, 'en').get(); const er = resolve(ep.exists ? ep.data() : null, nowMs()); enLatest = er.current || er.upcoming;
      const tErr = compliance.translationCheck({ locale: l, translationApproved: d.translationApproved, englishLatest: enLatest }); if (tErr) throw no(tErr);
      d = { ...d, change: 'minor' }; } // a translation never asks anyone to accept again by itself; the English version decides that
    const err = publishCheck({ type: t, sections, approve: d.approve, change: d.change, effectiveAtMs: Number(d.effectiveAtMs), nowMs: nowMs() }); if (err) throw no(err);
    const expected = Number(d.expectedLatest); if (!Number.isInteger(expected) || expected < 0) throw bad('Reload first.');
    const res = await db.runTransaction(async (tx) => {
      const pref = ptrRef(t, l); const ps = await tx.get(pref); const ptr = ps.exists ? ps.data() : { versions: [] }; const r = resolve(ptr, nowMs());
      if (r.latest !== expected) throw no('Version ' + r.latest + ' was published a moment ago, maybe in another tab. Reload and check it before publishing.');
      const n = r.latest + 1; const versions = (ptr.versions || []).slice().sort((x, y) => x.n - y.n);
      // A small correction keeps the key of the version in force on its date (a version still waiting for its date does not count).
      const atThen = resolve(ptr, Math.max(Number(d.effectiveAtMs), nowMs())).current; const prevKey = atThen ? atThen.acceptanceKey : '';
      const material = d.change === 'material'; const key = l !== 'en' && enLatest ? enLatest.acceptanceKey : nextKey(t, prevKey, material, n); const hash = contentHash(t, l, sections);
      const effectiveAtMs = Math.max(Number(d.effectiveAtMs), nowMs()); const versionId = keyOf(t, l) + '__v' + n;
      tx.create(verRef(t, l, n), { type: t, locale: l, version: n, versionId, sections, contentHash: hash, effectiveAtMs, publishedAtMs: nowMs(), publishedAt: Timestamp.fromMillis(nowMs()),
        publishedBy: who.uid, publishedByEmail: who.email, material, acceptanceKey: key, rollbackOf: rollbackOf || 0, approvalRef: 'owner-approved-in-super-admin', status: 'published',
        ...(l !== 'en' ? { translatesVersion: enLatest.n, translationApproved: true } : {}) });
      // LC-035: an important change is announced in the Account Centre until it takes effect (and the chosen notice settings apply).
      if (material && l === 'en') tx.set(db.doc('policyNotices/' + keyOf(t, l) + '__v' + n), { type: t, name: TYPES[t].name, version: n, effectiveAtMs, acceptanceKey: key, createdAtMs: nowMs() });
      tx.set(pref, { type: t, locale: l, versions: [...versions, { n, effectiveAtMs, acceptanceKey: key, material, contentHash: hash, rollbackOf: rollbackOf || 0 }].slice(-200), updatedAtMs: nowMs() });
      audit(tx, who, rollbackOf ? 'policy-rollback' : 'policy-publish', { type: t, locale: l, version: n, contentHash: hash, material, acceptanceKey: key, effectiveAtMs, rollbackOf: rollbackOf || 0 });
      return { ok: true, version: n, versionId, contentHash: hash, acceptanceKey: key, effectiveAtMs, asksAgain: material };
    });
    forget(); return res;
  }
  async function publish(request, who) {
    const d = request.data || {}; const t = typeOf(d); const l = localeOf(d); const dr = await getDraft(t, l);
    if (Number(d.draftRev) !== (dr.rev || 0)) throw no('The draft changed since you opened it. Reload and check it before publishing.');
    if (!dr.sections.length) throw no('The draft is empty.');
    if (d.hash && d.hash !== contentHash(t, l, dr.sections)) throw no('The draft changed since you checked it. Reload it.');
    return publishSections(who, t, l, dr.sections, d, 0);
  }
  // Rollback never edits or removes anything: it publishes the old wording again as a new version that says which one it copies.
  async function rollback(request, who) {
    const d = request.data || {}; const t = typeOf(d); const l = localeOf(d); const n = Number(d.to);
    if (!Number.isInteger(n) || n < 1) throw bad('Choose the version to go back to.');
    const v = await verRef(t, l, n).get(); if (!v.exists) throw new HttpsError('not-found', 'That version does not exist.');
    const x = v.data(); if (contentHash(t, l, x.sections) !== x.contentHash) throw no('Version ' + n + ' does not match its saved fingerprint, so it cannot be reused. AZIZ support should look at it.');
    return publishSections(who, t, l, x.sections, d, n);
  }
  async function versions(request) {
    const d = request.data || {}; const t = typeOf(d); const l = localeOf(d); const q = await db.collection('policyVersions').where('type', '==', t).where('locale', '==', l).limit(200).get();
    const full = Number(d.n) || 0;
    return { versions: q.docs.map((s) => versionOut(s.data(), s.data().version === full)).sort((a, b) => b.n - a.n), now: nowMs() };
  }
  async function acceptance(request) {
    const d = request.data || {}; const q = await db.collection('policyAcceptances').orderBy('atMs', 'desc').limit(3000).get(); const by = {};
    for (const s of q.docs) { const x = s.data(); const k = [x.policyType, x.acceptanceKey || '-', x.action, x.capacity || '-', x.method || '-'].join('|'); by[k] = (by[k] || 0) + 1; }
    const rows = Object.entries(by).map(([k, count]) => { const [policyType, acceptanceKey, action, capacity, method] = k.split('|'); return { policyType, acceptanceKey, action, capacity, method, count }; }).sort((a, b) => b.count - a.count);
    const mask = (e) => String(e || '').replace(/^(.).*?(@.*)$/, '$1***$2');
    const recent = q.docs.slice(0, Math.min(50, Number(d.recent) || 30)).map((s) => { const x = s.data(); return { atMs: x.atMs, policyType: x.policyType, action: x.action, acceptanceKey: x.acceptanceKey, capacity: x.capacity, workspace: x.workspaceName || x.workspaceId || '', who: mask(x.email), method: x.method, source: x.source }; });
    return { rows, recent, total: q.size, truncated: q.size >= 3000, keys: await currentKeys() };
  }
  // LC-020: copies acceptances made before the ledger into it. Originals are never touched; running it twice copies nothing new.
  async function migrate(request, who) {
    const d = request.data || {}; const run = d.run === true; const found = []; const add = (e) => found.push(e);
    const schools = await db.collection('schools').limit(1000).get();
    for (const s of schools.docs) { const c = await db.doc('schools/' + s.id + '/registration/consent').get(); if (!c.exists) continue; const x = c.data(); const at = x.at && x.at.toMillis ? x.at.toMillis() : 0;
      if (x.termsVersion) add({ uid: x.acceptedBy || 'unknown', email: x.acceptedEmail || '', workspaceId: 'school:' + s.id, workspaceName: String(s.data().name || s.id), policyType: 'terms', action: 'accept', acceptanceKey: x.termsVersion, capacity: 'institution', atMs: at });
      if (x.privacyVersion) add({ uid: x.acceptedBy || 'unknown', email: x.acceptedEmail || '', workspaceId: 'school:' + s.id, workspaceName: String(s.data().name || s.id), policyType: 'privacy', action: 'acknowledge', acceptanceKey: x.privacyVersion, capacity: 'institution', atMs: at }); }
    const inst = await db.collection('institutions').limit(1000).get();
    for (const s of inst.docs) { const x = s.data(); const c = x.consent; if (!c) continue; const at = c.acceptedAt && c.acceptedAt.toMillis ? c.acceptedAt.toMillis() : 0; const ws = (x.type || 'institution') + ':' + s.id;
      const tk = typeof c.terms === 'string' ? c.terms : c.terms === true ? LEGACY_KEYS.terms : ''; const pk = typeof c.privacy === 'string' ? c.privacy : c.privacy === true ? LEGACY_KEYS.privacy : '';
      if (tk) add({ uid: x.ownerUid || 'unknown', email: x.ownerEmail || '', workspaceId: ws, workspaceName: String(x.name || s.id), policyType: 'terms', action: 'accept', acceptanceKey: tk, capacity: 'institution', atMs: at });
      if (pk) add({ uid: x.ownerUid || 'unknown', email: x.ownerEmail || '', workspaceId: ws, workspaceName: String(x.name || s.id), policyType: 'privacy', action: 'acknowledge', acceptanceKey: pk, capacity: 'institution', atMs: at }); }
    const mine = await db.collection('accountLegal').limit(3000).get();
    for (const s of mine.docs) { const x = s.data(); const at = x.at && x.at.toMillis ? x.at.toMillis() : 0;
      if (x.termsVersion) add({ uid: s.id, email: x.email || '', workspaceId: 'self', workspaceName: 'Own account', policyType: 'terms', action: 'accept', acceptanceKey: x.termsVersion, capacity: 'personal', atMs: at });
      if (x.privacyVersion) add({ uid: s.id, email: x.email || '', workspaceId: 'self', workspaceName: 'Own account', policyType: 'privacy', action: 'acknowledge', acceptanceKey: x.privacyVersion, capacity: 'personal', atMs: at }); }
    let already = 0; let copied = 0;
    for (const e of found) { const ref = db.doc('policyAcceptances/' + ledgerId(e)); const s = await ref.get(); if (s.exists) { already++; continue; }
      if (run) { try { await ref.create({ ...e, kind: kindFor(e.policyType), method: 'migrated', source: 'migration', at: Timestamp.fromMillis(e.atMs || nowMs()), migratedAtMs: nowMs(), migratedBy: who.email }); copied++; } catch { already++; } } }
    if (run) await db.runTransaction(async (tx) => { audit(tx, who, 'policy-acceptance-migrate', { found: found.length, copied, already }); });
    return { ok: true, run, found: found.length, already, toCopy: run ? 0 : found.length - already, copied };
  }
  // LC-040: a translation starts from the English version in force, section by section, for a person to translate and check.
  async function copyEnglish(request, who) {
    const d = request.data || {}; const t = typeOf(d); const l = localeOf(d); if (l === 'en') throw bad('Choose Bengali or Hindi.');
    const ep = await ptrRef(t, 'en').get(); const er = resolve(ep.exists ? ep.data() : null, nowMs()); const v = er.current || er.upcoming;
    if (!v) throw no('Publish the English version first.'); const s = await verRef(t, 'en', v.n).get();
    return db.runTransaction(async (tx) => { const ref = draftRef(t, l); const cur = await tx.get(ref); const rev = cur.exists ? Number(cur.data().rev) || 0 : 0;
      if (rev !== Number(d.baseRev || 0)) throw no('Someone saved this translation in another tab. Reload it first.');
      tx.set(ref, { type: t, locale: l, sections: s.data().sections, rev: rev + 1, savedAtMs: nowMs(), savedBy: who.email, fromEnglishVersion: v.n }); audit(tx, who, 'policy-translation-start', { type: t, locale: l, fromVersion: v.n });
      return { ok: true, rev: rev + 1, fromEnglishVersion: v.n }; });
  }
  // LC-035: how people hear about an important change.
  async function notifyGet() { const s = await db.doc('platformConfig/policyNotify').get(); return { inApp: true, email: false, ...(s.exists ? s.data() : {}) }; }
  async function notifySet(request, who) { const d = request.data || {}; const v = { inApp: d.inApp !== false, email: false, updatedAtMs: nowMs(), updatedBy: who.email };
    await db.runTransaction(async (tx) => { tx.set(db.doc('platformConfig/policyNotify'), v); audit(tx, who, 'policy-notify-settings', { inApp: v.inApp, email: v.email }); }); return v; }
  const ADMIN = { list, get, saveDraft, diff, publish, rollback, versions, acceptance, migrate, copyEnglish, notifyGet, notifySet };
  const SENSITIVE = ['saveDraft', 'publish', 'rollback', 'migrate', 'copyEnglish', 'notifySet'];
  // LC-036: who may do what. Reading is open to every platform administrator.
  const ROLE_FOR = { saveDraft: 'legal-editor', copyEnglish: 'legal-editor', publish: 'legal-publisher', rollback: 'legal-publisher', migrate: 'legal-publisher', notifySet: 'legal-publisher' };
  async function adminHandle(request) {
    const a = String((request.data || {}).action || 'list'); if (!Object.prototype.hasOwnProperty.call(ADMIN, a)) throw bad('Unknown action.');
    const who = deps.roleGate ? await deps.roleGate(request, ROLE_FOR[a] || '', { sensitive: SENSITIVE.includes(a) }) : await requirePlatformAdmin(request, { sensitive: SENSITIVE.includes(a) });
    return ADMIN[a](request, who);
  }

  // ---------- the ledger (LC-018) ----------
  // Adds records that are never changed afterwards. A record that already exists (a retry) is left as it is.
  async function ledgerAdd(entries) {
    const out = [];
    for (const e of entries) {
      const at = nowMs(); const base = Object.fromEntries(Object.entries(e).filter(([, v]) => v !== undefined)); const rec = { ...base, atMs: e.atMs || at, kind: kindFor(e.policyType), method: e.method || 'checkbox', source: e.source === 'android' ? 'android' : 'web' };
      const id = ledgerId(rec); const ref = db.doc('policyAcceptances/' + id);
      try { await ref.create({ ...rec, at: Timestamp.fromMillis(rec.atMs) }); out.push({ id, created: true }); }
      catch (e2) { if (e2 && (e2.code === 6 || /already exists/i.test(String(e2.message)))) out.push({ id, created: false }); else throw e2; }
    }
    return out;
  }
  // What this person still needs for one workspace (or their own account), worked out on the server.
  async function statusFor(uid, w) {
    const keys = await currentKeys(); const needs = needsFor(w); const out = [];
    for (const nd of needs) {
      if (nd.type === 'dps') { const p = await ptrRef('dps', 'en').get(); if (!resolve(p.exists ? p.data() : null, nowMs()).current) continue; }
      const key = nd.type === 'guardian' ? 'guardian-1' : keys[nd.type] || LEGACY_KEYS[nd.type] || '';
      const id = ledgerId({ uid, workspaceId: w.kind + ':' + w.id, policyType: nd.type, acceptanceKey: key, action: nd.action });
      const s = await db.doc('policyAcceptances/' + id).get();
      out.push({ ...nd, acceptanceKey: key, name: nd.type === 'guardian' ? 'Parent or guardian authorisation' : TYPES[nd.type].name, url: nd.type === 'guardian' ? '' : TYPES[nd.type].url, done: s.exists, atMs: s.exists ? s.data().atMs : 0 });
    }
    return out;
  }
  // LC-018 and LC-019: one action for the data-processing schedule, a privacy notice read and a guardian's authorisation.
  async function accept(request) {
    if (!request.auth || !request.auth.uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const uid = request.auth.uid; const d = request.data || {}; const ws = await workspacesOf(uid); const w = ws.find((x) => x.key === String(d.key || ''));
    if (!w) throw new HttpsError('permission-denied', 'You are not part of that place.');
    const type = String(d.type || ''); const needs = needsFor(w); const nd = needs.find((x) => x.type === type);
    if (w.kind === 'family' && w.relation === 'student') throw no('A student does not need to accept anything here. Your school and your parent or guardian take care of it.');
    if (!nd) throw new HttpsError('permission-denied', type === 'dps' ? 'Only the owner accepts this for the institution.' : type === 'guardian' ? 'Only a parent or guardian gives this.' : 'This is not asked of you here.');
    if (d.ticked !== true) throw bad('Tick the box first. It is never ticked for you.');
    let studentId = '';
    if (type === 'guardian') {
      const link = await db.doc('schools/' + w.id + '/familyAccess/' + uid).get(); const x = link.exists ? link.data() : null;
      if (!x || x.active === false || x.relation === 'student' || !x.studentId) throw no('Your parent access to this school is not active. Ask the school office.');
      studentId = String(x.studentId);
    }
    const keys = await currentKeys(); const key = type === 'guardian' ? 'guardian-1' : keys[type] || LEGACY_KEYS[type];
    if (!key) throw no('This policy is not published yet.');
    if (type === 'dps') { const p = await ptrRef('dps', 'en').get(); if (!resolve(p.exists ? p.data() : null, nowMs()).current) throw no('The data-processing schedule is not published yet.'); }
    if (String(d.acceptanceKey || '') !== key) throw no('This was updated since you opened the page. Reload and read it again.');
    const [r] = await ledgerAdd([{ uid, email: String(request.auth.token.email || ''), workspaceId: w.kind + ':' + w.id, workspaceName: w.name, role: w.role || w.relation || '', policyType: type, action: nd.action,
      acceptanceKey: key, capacity: nd.capacity, studentId: studentId || undefined, source: d.source, locale: ['bn', 'hi'].includes(d.locale) ? d.locale : 'en' }]);
    return { ok: true, id: r.id, already: !r.created };
  }

  // Public page: what is in force and what is coming, with the business identity filled in. No drafts, ever.
  async function publicGet(type, wantLocale) {
    if (!TYPES[type]) return { error: 'unknown' };
    // LC-040: a checked Bengali or Hindi version is shown when asked for; otherwise the English one, saying so.
    let locale = 'en'; if (['bn', 'hi'].includes(wantLocale)) { const lp = await ptrRef(type, wantLocale).get(); if (resolve(lp.exists ? lp.data() : null, nowMs()).current) locale = wantLocale; }
    const p = await ptrRef(type, locale).get(); const r = resolve(p.exists ? p.data() : null, nowMs()); const biz = await business().catch(() => ({}));
    const view = async (v) => { if (!v) return null; const s = await verRef(type, locale, v.n).get(); if (!s.exists) return null; const x = s.data();
      return { version: x.version, effectiveAtMs: x.effectiveAtMs, contentHash: x.contentHash, sections: x.sections.map((y) => ({ id: y.id, title: y.title, audiences: y.audiences, body: fill(y.body, biz) })) }; };
    const avail = []; for (const lo of ['bn', 'hi']) { const lp = await ptrRef(type, lo).get(); if (resolve(lp.exists ? lp.data() : null, nowMs()).current) avail.push(lo); }
    return { type, name: TYPES[type].name, locale, asked: wantLocale || 'en', fallback: !!wantLocale && wantLocale !== 'en' && locale === 'en', available: ['en', ...avail], current: await view(r.current), upcoming: await view(r.upcoming) };
  }

  // Account Centre: important changes still waiting for their date.
  async function notices() { const cfg = await db.doc('platformConfig/policyNotify').get(); if (cfg.exists && cfg.data().inApp === false) return []; const q = await db.collection('policyNotices').where('effectiveAtMs', '>', nowMs()).limit(10).get(); return q.docs.map((x) => x.data()).sort((a, b) => a.effectiveAtMs - b.effectiveAtMs); }
  return { notices, adminHandle, accept, statusFor, personalNeeds, ledgerAdd, currentKeys, forget, publicGet, ADMIN };
}

module.exports = { makePolicies, TYPES, AUDIENCES, LEGACY_KEYS, OWNER_AUDIENCE, ACTIONS, cleanSections, contentHash, openItems, diffSections, resolve, nextKey, publishCheck, needsFor, personalNeeds, actionFor, kindFor, ledgerId, sectionsFor, fill };
