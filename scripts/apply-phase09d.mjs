// Phase 09 round 3 (fixed version, run THIS one): trial lengths, GST on every invoice, custom plans, approvals. node scripts\apply-phase09c.mjs  (safe to run twice)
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
// ---- Phase 09 round 3: trial lengths, GST on every invoice, custom plans, feature approvals (phase09c) ----
const trialApi09 = require('./trial-settings').makeTrialApi({ db, Timestamp, requirePlatformAdmin, accessAudit, newId: newEventId, today: () => billIstDay(Date.now()), HttpsError, target: TRIAL_CHOICES });
async function refreshTrial09() { if (typeof trialApi09 !== 'undefined') await trialApi09.refresh(); }
exports.adminTrialSettingsGet = onCall({ memory: '256MiB', timeoutSeconds: 30 }, (request) => trialApi09.get(request));
exports.adminTrialSettingsSave = onCall({ memory: '256MiB', timeoutSeconds: 30 }, (request) => trialApi09.save(request));
// A new invoice of any kind gets GST added once, while GST is on. While it is off nothing is written.
exports.invoiceGstStamp = onDocumentCreated({ document: 'schools/{schoolId}/invoices/{invoiceId}', memory: '256MiB' }, async (event) => {
  const snap = event.data; if (!snap) return;
  const upd = await require('./gst-invoice').stampOf({ invoice: snap.data(), id: event.params.invoiceId, forLine: (a) => (typeof gstApi06 !== 'undefined' && gstApi06 ? gstApi06.forLine(a) : null) });
  if (!upd) return;
  await db.runTransaction(async (tx) => { const cur = await tx.get(snap.ref); if (!cur.exists || cur.data().gst || cur.data().gstChecked || cur.data().status !== 'due') return; tx.update(snap.ref, upd); });
});
const customPlanApi = require('./custom-plans').makeCustomPlanApi({ db, Timestamp, requirePlatformAdmin, accessAudit, newId: newEventId, HttpsError });
exports.adminCustomPlanList = onCall({ memory: '256MiB', timeoutSeconds: 30 }, (request) => customPlanApi.list(request));
exports.adminCustomPlanSave = onCall({ memory: '256MiB', timeoutSeconds: 60 }, (request) => customPlanApi.save(request));
const approvalApi09 = require('./feature-approvals').makeApprovalApi({ db, Timestamp, requirePlatformAdmin, accessAudit, newId: newEventId, today: () => billIstDay(Date.now()), HttpsError });
exports.adminFeatureApprovalsGet = onCall({ memory: '256MiB', timeoutSeconds: 30 }, (request) => approvalApi09.get(request));
exports.adminFeatureApprovalsSave = onCall({ memory: '256MiB', timeoutSeconds: 60 }, (request) => approvalApi09.save(request));
`;
patch('functions/index.js', 'phase09c', [
  ["const trialDays = trial ? Number(TRIAL_CHOICES.includes(v.trialDays) ? v.trialDays : '30') : 0;", "const trialDays = trial ? Number(TRIAL_CHOICES.includes(v.trialDays) ? v.trialDays : TRIAL_CHOICES[0]) : 0; // phase09c", 'the trial length line'],
  ["problems.push('trialDays must be 30, 60 or 90');", "problems.push('trialDays must be one of ' + TRIAL_CHOICES.join(', '));", 'the trial message'],
  ["exports.quoteSubscription = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {", "exports.quoteSubscription = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {\n  await refreshTrial09();", 'quoteSubscription'],
  ["exports.registerSchool = onCall({ memory: '256MiB', timeoutSeconds: 180 }, async (request) => {", "exports.registerSchool = onCall({ memory: '256MiB', timeoutSeconds: 180 }, async (request) => {\n  await refreshTrial09();", 'registerSchool'],
  ["      const e = entitlementsOf({ schoolId: id, plan: bill.exists ? String(bill.data().plan || '') : '', features: catalogue, overrides });",
   "      let tier = bill.exists ? String(bill.data().plan || '') : ''; if (tier && !['light', 'starter', 'elite', 'growth'].includes(tier)) { const pd = await db.doc('plans/' + tier).get(); if (pd.exists && pd.data().basedOn) tier = String(pd.data().basedOn); } // custom plans use the features of the plan they are based on\n      const e = entitlementsOf({ schoolId: id, plan: tier, features: catalogue, overrides });", 'the entitlements line'],
  ["// ---- Batch 8: bus location (feature 082) ----", BLOCK + "\n// ---- Batch 8: bus location (feature 082) ----", 'the Batch 8 marker']]);
{ const f = 'public/onboarding.mjs'; const o = rd(f); let s = o.s;
  if (s.includes('const TRIAL_OPTIONS_09')) console.log(f + ': already done');
  else {
    const old = "options: [['30', '30 days'], ['60', '60 days'], ['90', '90 days']]";
    if (s.includes(old)) s = s.replace(old, 'options: TRIAL_OPTIONS_09'); else if (!s.includes('options: TRIAL_OPTIONS_09')) stop('could not find the trial options in ' + f + '.');
    // this file has no imports and is loaded by tests on its own, so the refill runs only in a browser
    const add = "const TRIAL_OPTIONS_09 = [['30', '30 days'], ['60', '60 days'], ['90', '90 days']]; // phase09-trial: refilled from the published trial lengths\n" +
      "if (typeof window !== 'undefined' && typeof document !== 'undefined') { import(new URL('./firebase-client.mjs', import.meta.url).href).then(async ({ app }) => { try { const { getFunctions, httpsCallable } = await import('https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js'); const r = (await httpsCallable(getFunctions(app, 'asia-south1'), 'adminTrialSettingsGet')({})).data; if (r && r.choices && r.choices.length) TRIAL_OPTIONS_09.splice(0, TRIAL_OPTIONS_09.length, ...r.choices.map((d) => [d, d + ' days'])); } catch (e) { /* keep 30, 60, 90 */ } }).catch(() => {}); }\n";
    const lines = s.split('\n'); let at = 0; while (at < lines.length && (/^\s*\/\//.test(lines[at]) || /^\s*$/.test(lines[at]))) at++;
    lines.splice(at, 0, ...add.trimEnd().split('\n')); wr(f, o, lines.join('\n')); console.log(f + ': trial options now come from the setting'); } }
// the browser keeps modules a while: change the version after onboarding.mjs?v=
for (const f of ['public/admin.mjs', 'public/admin.html']) { if (!fs.existsSync(f)) continue; const o = rd(f); const t = o.s.replace(/onboarding\.mjs\?v=([A-Za-z0-9._-]+)/g, (m, v) => (v.endsWith('-t09') ? m : 'onboarding.mjs?v=' + v + '-t09')); if (t !== o.s) { wr(f, o, t); console.log(f + ': onboarding version changed'); } }
patch('public/admin.mjs', "name === 'setuptools'", [["    else if (name === 'planhub') {", "    else if (name === 'setuptools') { const m = await import('./setup-tools-admin.mjs?v=st-1'); await m.viewSetupTools({ h, show, toast }); }\n    else if (name === 'planhub') {", 'the planhub route']]);
{ const f = 'public/admin.html'; const o = rd(f); let s = o.s;
  if (s.includes('data-r="setuptools"')) console.log(f + ': already has the menu entry');
  else { const m = s.match(/^([ \t]*)<a class="item" data-r="gst" href="#\/gst">GST and tax settings<\/a>/m); if (!m) stop('could not find the GST menu line in ' + f + '.');
    s = s.replace(m[0], m[0] + '\n' + m[1] + '<a class="item" data-r="setuptools" href="#/setuptools">Trial, custom plans, approvals</a>'); wr(f, o, s); console.log(f + ': menu entry added'); } }
{ const f = '.htaccess'; const o = rd(f);
  if (/setup-tools-admin\\\.mjs/.test(o.s)) console.log(f + ': already allowed');
  else { if (!o.s.includes('gst-admin\\.mjs')) stop('could not find gst-admin\\.mjs in ' + f + '.'); wr(f, o, o.s.replace('gst-admin\\.mjs', 'gst-admin\\.mjs|setup-tools-admin\\.mjs')); console.log(f + ': allowed'); } }
patch('functions/index.js', "typeof snapshot06 === 'function'", [
  ["if (!defer06) { const snap = snapshot06(", "if (!defer06 && typeof snapshot06 === 'function') { const snap = snapshot06(", 'the snapshot06 line'],
  ["const want = sub06.nextStep(", "const want = typeof sub06 === 'undefined' ? '' : sub06.nextStep(", 'the sub06 line']]);
patch('tests/fourplan-phase02-screen.test.mjs', ';\\r?\\n/s)', [[";\\n/s)", ";\\r?\\n/s)", 'the REG line']]);
patch('tests/fourplan-phase02.test.mjs', 'used by server code only', [["test('registry is not wired into index.js, rules or billing yet', () => {\n  for (const f of ['functions/index.js', 'functions/plancfg.js', 'firestore.rules']) {", "test('the registry is not wired into the browser rules (used by server code only)', () => {\n  for (const f of ['firestore.rules']) {", 'the phase 02 wiring test']]);
console.log('Done.');
