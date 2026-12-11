// Phase 08 batch 2: every callable goes through the entitlement check, atomic student slot, alerts, nightly quota check, Access control screen.
// node scripts\apply-phase08b.mjs  (run apply-phase08.mjs first; safe to run twice)
import fs from 'node:fs';
const rd = (f) => { const s = fs.readFileSync(f, 'utf8'); return { crlf: s.includes('\r\n'), s: s.replace(/\r\n/g, '\n') }; };
const wr = (f, o, s) => fs.writeFileSync(f, o.crlf ? s.replace(/\n/g, '\r\n') : s);
const stop = (m) => { console.error('STOP: ' + m + ' Nothing more was changed.'); process.exit(1); };
function patch(file, marker, edits) {
  const o = rd(file); let s = o.s; if (s.includes(marker)) { console.log(file + ': already done'); return; }
  for (const [from, to, label] of edits) { if (!s.includes(from)) stop('could not find ' + label + ' in ' + file + '.'); s = s.replace(from, to); }
  wr(file, o, s); console.log(file + ': updated');
}
const BLOCK = `
// ---- Phase 08 batch 2: wrapper, alerts, quota check (phase08b) ----
const entApi08 = require('./entitlement');
async function entWrap08(request) {
  if (!request.auth) return; const d = request.data || {};
  const school = typeof d.schoolId === 'string' && SCHOOL_ID_PATTERN.test(d.schoolId) ? d.schoolId : '';
  const inst = !school && typeof d.tenantId === 'string' && TENANT_ID.test(d.tenantId) ? d.tenantId : '';
  if (!school && !inst) return;
  await entGuard08.guard({ kind: school ? 'school' : 'institution', tenantId: school || inst, uid: request.auth.uid, action: 'read' }, HttpsError);
}
async function entAlert08(kind, schoolId, detail) {
  const day = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10); const sid = String(schoolId || 'platform').slice(0, 60); const k = String(kind).replace(/[^a-z0-9-]/gi, '').slice(0, 40);
  await db.doc('platformAlerts/' + day + '_' + k + '_' + sid.replace(/[^A-Za-z0-9_-]/g, '')).set({ kind: k, schoolId: sid, detail: String(detail || '').replace(/[\\r\\n]+/g, ' ').slice(0, 300), open: true, count: FieldValue.increment(1), at: Timestamp.now() }, { merge: true });
}
async function entProbe08(e) {
  if (e.code !== 'not-a-member' || !e.uid) return;
  const day = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10); const ref = db.doc('platformAlertCounters/' + day + '_' + String(e.uid).replace(/[^A-Za-z0-9_-]/g, ''));
  await ref.set({ n: FieldValue.increment(1), at: Timestamp.now() }, { merge: true });
  const n = (await ref.get()).data().n; if (n === 5) await entAlert08('unauthorized-access', e.tenantId, 'one account was refused 5 times today (account ' + String(e.uid).slice(0, 8) + '...)');
}
async function quotaDrift08(max) {
  const drift = require('./quota-drift'); let last = null; let checked = 0; let found = 0;
  while (checked < max) {
    let q = db.collection('schools').orderBy(FieldPath.documentId()).limit(100); if (last) q = q.startAfter(last);
    const page = await q.get(); if (page.empty) break;
    for (const d of page.docs) { try { found += (await drift.checkSchool({ db, Timestamp, schoolId: d.id, alert: entAlert08 })).length; } catch (error) { logger.warn('quota check failed for a school', error); } checked++; }
    last = page.docs[page.docs.length - 1];
  }
  return { checked, found };
}
exports.quotaDriftCheck = onSchedule({ schedule: '30 3 * * *', timeZone: 'Asia/Kolkata', memory: '512MiB', timeoutSeconds: 540 }, async () => { const r = await quotaDrift08(2000); logger.info('quota check', r); });
exports.adminQuotaDriftRun = onCall({ memory: '512MiB', timeoutSeconds: 300 }, async (request) => { await requirePlatformAdmin(request, { sensitive: true }); return quotaDrift08(300); });
exports.adminEntitlementAlerts = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const snap = await db.collection('platformAlerts').where('open', '==', true).limit(100).get();
  return { items: snap.docs.map((x) => { const v = x.data(); return { id: x.id, kind: String(v.kind || ''), schoolId: String(v.schoolId || ''), detail: String(v.detail || ''), count: Number(v.count) || 1, at: v.at && v.at.toMillis ? v.at.toMillis() : 0 }; }).sort((a, b) => b.at - a.at) };
});
exports.adminEntitlementAlertClose = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const id = String((request.data || {}).id || '');
  if (!/^[0-9-]{10}_[a-z0-9-]{1,40}_[A-Za-z0-9_-]{1,60}$/.test(id)) throw new HttpsError('invalid-argument', 'Unknown alert.');
  await db.doc('platformAlerts/' + id).set({ open: false, closedBy: uid, closedAt: Timestamp.now() }, { merge: true });
  await db.collection('platformAudit').add({ actor: uid, actorEmail: email, action: 'alert-close', schoolId: '', reason: '', detail: JSON.stringify({ id, correlationId: newEventId('C') }), at: Timestamp.now() });
  return { ok: true };
});
`;
patch('functions/index.js', 'phase08b', [
  ["const { onCall, HttpsError } = require('firebase-functions/v2/https');", "const { onCall: onCallRaw, HttpsError } = require('firebase-functions/v2/https');\n// phase08b: every signed-in callable that names a school or institution goes through the entitlement check first (watch-only until switched).\nconst onCall = (a, b) => { const opts = typeof a === 'function' ? {} : a; const fn = typeof a === 'function' ? a : b; return onCallRaw(opts, async (request) => { await entWrap08(request); return fn(request); }); };", 'the onCall import'],
  ["makeGuard({ db, logger, ttlMs: 30000,", "makeGuard({ db, logger, ttlMs: 30000, isAdmin: async (uid) => (await db.doc('platformAdmins/' + uid).get()).exists,", 'the guard setup (run apply-phase08.mjs first)'],
  ["count: async (e) => { const day =", "count: async (e) => { await entProbe08(e); const day =", 'the counter'],
  ["    if (count >= billing.data().studentLimit) throw new HttpsError('resource-exhausted', 'Your plan allows ' + billing.data().studentLimit + ' students. Ask support to raise the limit.');",
   "    // phase08b: the slot is taken inside a transaction, so two admissions at the last place cannot both succeed.\n    try { await db.runTransaction((tx) => entApi08.reserve(tx, db.doc(base + '/usage/main'), 'students', 1, billing.data().studentLimit, count)); } catch (error) { if (error && error.code === 'quota') throw new HttpsError('resource-exhausted', 'Your plan allows ' + billing.data().studentLimit + ' students. Ask support to raise the limit.'); throw error; }", 'the student limit check'],
  ["logger.warn('Entitlements not refreshed', error); }", "logger.warn('Entitlements not refreshed', error); if (typeof entAlert08 === 'function') await entAlert08('publish-failed', schoolId, error && error.message).catch(() => {}); }", 'the first publish catch'],
  ["entitlementsUpdated = false; logger.warn('Entitlements were not refreshed after a plan change', error); }", "entitlementsUpdated = false; logger.warn('Entitlements were not refreshed after a plan change', error); await entAlert08('publish-failed', schoolId, error && error.message).catch(() => {}); }", 'the second publish catch'],
  ["logger.warn('razorpay webhook: bad signature'); res.status(400)", "logger.warn('razorpay webhook: bad signature'); await entAlert08('webhook-mismatch', 'platform', 'a webhook call had a wrong signature').catch(() => {}); res.status(400)", 'the webhook signature line'],
  ["// ---- Batch 8: bus location (feature 082) ----", BLOCK + "\n// ---- Batch 8: bus location (feature 082) ----", 'the Batch 8 marker']]);
{ // the checks must never fail where the guard does not exist (tests load pieces of index.js on their own)
  const f = 'functions/index.js'; const o = rd(f); let t = o.s; const before = t;
  t = t.split("\n  await entGuard08.guard({").join("\n  if (typeof entGuard08 !== 'undefined') await entGuard08.guard({");
  t = t.replace("await entWrap08(request); return fn(request);", "if (typeof entWrap08 === 'function') await entWrap08(request); return fn(request);");
  if (t !== before) { wr(f, o, t); console.log(f + ': guards made safe'); } }
patch('public/admin.mjs', "name === 'access'", [["    else if (name === 'planhub') {", "    else if (name === 'access') { const m = await import('./entitlement-admin.mjs?v=acc-1'); await m.viewAccess({ h, show, toast }); }\n    else if (name === 'planhub') {", 'the planhub route']]);
{ const f = 'public/admin.html'; const o = rd(f); let s = o.s;
  if (s.includes('data-r="access"')) console.log(f + ': already has the menu entry');
  else { const m = s.match(/^([ \t]*)<a class="item" data-r="gst" href="#\/gst">GST and tax settings<\/a>/m); if (!m) stop('could not find the GST menu line in ' + f + '.');
    s = s.replace(m[0], m[0] + '\n' + m[1] + '<a class="item" data-r="access" href="#/access">Access control</a>'); wr(f, o, s); console.log(f + ': menu entry added'); } }
{ const f = '.htaccess'; const o = rd(f);
  if (/entitlement-admin\\\.mjs/.test(o.s)) console.log(f + ': already allowed');
  else { if (!o.s.includes('gst-admin\\.mjs')) stop('could not find gst-admin\\.mjs in ' + f + '.'); wr(f, o, o.s.replace('gst-admin\\.mjs', 'gst-admin\\.mjs|entitlement-admin\\.mjs')); console.log(f + ': allowed'); } }
console.log('Done.');
