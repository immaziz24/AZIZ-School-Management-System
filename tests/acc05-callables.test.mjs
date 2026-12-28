// Access Control Centre, Mark 01 Phase 05 (ACC026): every server endpoint checks who is calling before it does anything.
// A new endpoint fails this test unless its code visibly checks the caller, or it is listed below with the reviewed reason.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const F = new URL('../functions/', import.meta.url);
const idx = fs.readFileSync(new URL('index.js', F), 'utf8');
const mods = Object.fromEntries(fs.readdirSync(F).filter((f) => f.endsWith('.js') && f !== 'index.js').map((f) => [f.slice(0, -3), fs.readFileSync(new URL(f, F), 'utf8')]));
const GUARD = /needUser\(|\bneed\(|require[A-Z]\w*\(|ctxOf\(|whoOf\(|\bwho\(|rpWho\(|ownerKey\(|[a-z]*Scope\(|scopeOf|ownerOf\(|payingOwner\(|familyOf\(|reader\(|\bowner\(request|authorize\(|busAuth\(|request\.auth\b|auth: request\.auth|unauthenticated|isPlatformAdmin|platformAdmins|verifySignature|guarded03\(/;
const re = /exports\.(\w+)\s*=\s*(onCall|onRequest)\s*\(/g; const pos = []; let m; while ((m = re.exec(idx))) pos.push([m.index, m[1]]);
export function unclassified() {
const out = [];
for (let i = 0; i < pos.length; i++) {
  const [at, name] = pos[i]; const body = idx.slice(at, Math.min(pos[i + 1] ? pos[i + 1][0] : idx.length, at + 1500));
  if (GUARD.test(body)) continue;
  const d = body.match(/\(request\)\s*=>\s*(\w+)\.(\w+)\(request/);
  if (d) {
    const lib = (idx.match(new RegExp('const\\s+' + d[1] + "\\s*=\\s*require\\('\\./([\\w-]+)'\\)")) || idx.match(new RegExp('const\\s+' + d[1] + '\\s*=\\s*(\\w+)\\.\\w+\\(')) || [])[1];
    const modName = lib && (mods[lib] ? lib : (idx.match(new RegExp('const\\s+' + lib + "\\s*=\\s*require\\('\\./([\\w-]+)'\\)")) || [])[1]);
    const src = modName && mods[modName];
    if (src) {
      const mm = src.match(new RegExp('(async\\s+' + d[2] + '\\s*\\(\\s*request|' + d[2] + '\\s*:\\s*async\\s*\\(\\s*request|async function\\s+' + d[2] + '\\s*\\(\\s*request|\\b' + d[2] + '\\s*[:=]\\s*(\\w+)\\()'));
      if (mm) { const b2 = src.slice(mm.index, mm.index + 900); if (GUARD.test(b2)) continue; }
    }
  }
  out.push(name);
}
return out;
}

// Reviewed by hand on 28 Dec 2026 (docs/access-control/phase05-security.md). The check sits in a wrapper the scan does not follow.
const REVIEWED = {
  wrapper: ['institutionInviteList', 'schoolInviteList', 'institutionMembershipRoles', 'schoolMembershipRoles', 'institutionEmploymentSet', 'institutionEmploymentUpdate',
    'institutionEmploymentList', 'institutionEmploymentHistory', 'institutionSeparationRespond', 'institutionDisputeRaise', 'schoolEmploymentSet', 'schoolEmploymentUpdate',
    'schoolEmploymentList', 'schoolEmploymentHistory', 'schoolSeparationRespond', 'schoolDisputeRaise', 'institutionTeacherAvailability', 'institutionTeacherWorkload'], // instScope / schoolScope
  signedIn: ['teacherSeparationRequest', 'teacherSeparationWithdraw', 'teacherDisputeRaise', 'teacherAccessState', 'teacherEmploymentHistory', 'teacherCalendarSettingsGet', 'teacherCalendarSettingsSet'], // need(request): own records only
  platformAdmin: ['adminDisputeList', 'adminDisputeResolve', 'adminRefundReject', 'adminRefundCancel', 'adminAccounts'], // requireAdmin / requirePlatformAdmin
  perAction: ['schoolSetup', 'schoolFinance', 'schoolFinMine', 'institutionApi'], // every action checks (reader / member / familyOf); the gateway runs the target endpoint with the caller's own sign-in
  publicByDesign: ['tuitionReceiptVerify', 'schoolReceiptVerify', 'institutionPlanSummary', 'publicPlans', 'authOptions', 'authPasskeyLoginOptions', 'feeLinkInfo', 'feeLinkBegin', 'scheduleShared'], // no account data; a receipt, payment link or timetable link needs its secret token
};
test('ACC026 no server endpoint is left without a check of the caller', () => {
  const known = new Set(Object.values(REVIEWED).flat());
  const missing = unclassified().filter((n) => !known.has(n));
  assert.deepEqual(missing, [], 'endpoints with no visible caller check: ' + missing.join(', '));
});
test('ACC026 the reviewed list has no stale names (each one still exists)', () => {
  for (const n of Object.values(REVIEWED).flat()) assert.ok(new RegExp('exports\\.' + n + '\\s*=|ctrlCall10\\(\'' + n + '\'').test(idx), n);
});
test('ACC026 public endpoints hand out nothing without a secret token', () => {
  for (const n of ['tuitionReceiptVerify', 'scheduleShared']) { const i = idx.indexOf('exports.' + n); assert.match(idx.slice(i, i + 700), /token/i, n); }
  for (const n of ['feeLinkInfo', 'feeLinkBegin']) assert.match(mods['fee-gateway'], /async link(Info|Begin)\(request\) \{[\s\S]{0,120}linkOf\(/, n);
});
