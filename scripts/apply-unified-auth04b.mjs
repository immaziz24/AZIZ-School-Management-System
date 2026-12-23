// Authentication Phase 04b: retention classes, school-app sign-in screens, Content-Security-Policy in report-only mode. Safe to run twice. Run after apply-unified-auth04.mjs.
import fs from 'node:fs'; import path from 'node:path';
const stop = (m) => { console.error('STOP: ' + m + ' Nothing was written.'); process.exit(1); };
var jobs = [];
const read = (f) => { const prev = [...jobs].reverse().find((j) => j.f === f); if (prev) return { f, crlf: prev.crlf, s: prev.out }; if (!fs.existsSync(f)) stop('could not find ' + f + '.'); const raw = fs.readFileSync(f, 'utf8'); return { f, crlf: raw.includes('\r\n'), s: raw.replace(/\r\n/g, '\n') }; };
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (e.name === 'node_modules' || e.name.startsWith('.git') ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]);
function patch(file, steps) {
  const r = read(file); let s = r.s; let changed = false;
  for (const [, a, b, what] of steps) { if (s.includes(b)) continue; const n = s.split(a).length - 1; if (n !== 1) stop('could not find ' + what + ' in ' + file + ' (found ' + n + ').'); s = s.replace(a, () => b); changed = true; }
  if (changed) jobs.push({ ...r, out: s });
}
for (const f of ['functions/authaudit.js', 'public/auth-activity.mjs', 'public/sign-in.mjs']) if (!fs.existsSync(f)) stop(f + ' is missing.');
{ const r = read('functions/index.js'); let s = r.s;
  if (!s.includes('const authAudit04 =')) stop('functions/index.js has no Phase 04 block (run apply-unified-auth04.mjs first).');
  const rep = (a, b, what) => { if (s.includes(b)) return; const n = s.split(a).length - 1; if (n !== 1) stop('could not find ' + what + ' in functions/index.js (found ' + n + ').'); s = s.replace(a, () => b); };
  rep("await authAudit04.record({ uid: uidOverride", "await authAudit04.record({ retention: await retention04(), uid: uidOverride", 'the event writer');
  rep("exports.authAuditReport = onCall(authOpts03, async (request) => { const d = request.data || {}; if (d.scope === 'platform') await requirePlatformAdmin(request); return authAudit04.report({ auth: request.auth, scope: d.scope, schoolId: d.schoolId, tenantId: d.tenantId, days: d.days }); });",
    "exports.authAuditReport = onCall(authOpts03, async (request) => { const d = request.data || {}; if (d.scope === 'settings') { const who = await requirePlatformAdmin(request, { sensitive: d.set === true }); if (d.set === true) { const c = authAudit04.clampDays(d); await db.doc('platformConfig/authOptions').set({ routineDays: c.routineDays, securityDays: c.securityDays }, { merge: true }); ret04.at = 0; await adminAudit(who.uid, who.email, 'auth-retention-changed', '', '', c); } return authAudit04.clampDays(await authFlags03()); } if (d.scope === 'platform') await requirePlatformAdmin(request); return authAudit04.report({ auth: request.auth, scope: d.scope, schoolId: d.schoolId, tenantId: d.tenantId, days: d.days }); });", 'authAuditReport');
  if (!s.includes('const retention04 =') && !s.includes('async function retention04')) { s = s.replace(/\n*$/, '\n') + `
// ---- Authentication Phase 04b: retention classes and the daily clean-up (see authaudit.js) ----
let ret04 = { at: 0, v: null };
async function retention04() { if (Date.now() - ret04.at > 300000) { try { ret04 = { at: Date.now(), v: authAudit04.clampDays(await authFlags03()) }; } catch { ret04 = { at: Date.now(), v: null }; } } return ret04.v || authAudit04.DEFAULT_DAYS; }
exports.authEventsCleanup = onSchedule({ schedule: '40 3 * * *', timeZone: 'Asia/Kolkata', memory: '256MiB', timeoutSeconds: 120 }, async () => { for (let i = 0; i < 20; i++) { const r = await authAudit04.purge(); if (r.deleted < 400) break; } });
`; }
  jobs.push({ ...r, out: s }); }
patch('public/sign-in.mjs', [
  ['im', "import { startSessionPolicy, rememberBox, reasonText } from './session-policy.mjs?v=sp-1';", "import { startSessionPolicy, rememberBox, reasonText, openDevices } from './session-policy.mjs?v=sp-1';", 'the session-policy import'],
  ['sb', "signOutButton.before(schoolStatus);", "signOutButton.before(schoolStatus);\nconst accountLinks = document.createElement('span'); accountLinks.hidden = true; // Phase 04b: the same two screens the dashboards have\nfor (const [label, run] of [['Devices and sessions', () => openDevices()], ['Sign-in activity', async () => { const m = await import('./auth-activity.mjs?v=aa-1'); m.openActivity(app, { schoolId: SCHOOL_ID, isOwner: true }); }]]) { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.addEventListener('click', run); accountLinks.append(b, ' '); }\nsignOutButton.before(accountLinks);", 'the sign-out button'],
  ['sh', "signOutButton.hidden = !user;", "signOutButton.hidden = !user; accountLinks.hidden = !user;", 'the sign-out visibility line'],
]);
let c = 0;
for (const f of walk('public')) { if (!/\.(html|mjs)$/.test(f)) continue; const h = read(f); const o = h.s; const s = o.replace(/sign-in\.mjs\?v=batch-148/g, () => { c++; return 'sign-in.mjs?v=batch-149'; }); if (s !== o) jobs.push({ ...h, out: s }); }
if (!c && !walk('public').some((f) => /\.(html|mjs)$/.test(f) && fs.readFileSync(f, 'utf8').includes('sign-in.mjs?v=batch-149'))) stop('could not find a page that loads sign-in.mjs?v=batch-148.');
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline' https://www.gstatic.com https://apis.google.com https://cdn.jsdelivr.net https://checkout.razorpay.com https://www.googletagmanager.com https://www.google.com https://meet.jit.si; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; media-src 'self' blob: https:; connect-src 'self' https://*.googleapis.com https://*.cloudfunctions.net https://*.firebaseio.com wss://*.firebaseio.com https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com https://dns.google https://huggingface.co https://*.hf.co https://*.razorpay.com https://cdn.jsdelivr.net https://www.gstatic.com; frame-src 'self' https://accounts.google.com https://*.firebaseapp.com https://www.google.com https://www.openstreetmap.org https://*.razorpay.com https://meet.jit.si https://docs.google.com; worker-src 'self' blob:; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'";
const key = 'Header always set Strict-Transport-Security "max-age=15552000"\n';
patch('.htaccess', [['cs', key, key + '# Phase 04b (WA016): Content-Security-Policy in REPORT-ONLY mode. It only logs what it would block (browser console, "[Report Only]"); nothing is blocked until it is switched to enforcing.\nHeader always set Content-Security-Policy-Report-Only "' + CSP + '"\n', 'the headers block']]);
const merged = new Map(); for (const j of jobs) merged.set(j.f, j);
for (const j of merged.values()) fs.writeFileSync(j.f, j.crlf ? j.out.replace(/\n/g, '\r\n') : j.out);
console.log('files updated: ' + merged.size); console.log('Done.');
