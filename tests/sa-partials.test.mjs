// Access Control PDF 05, the eight partial items closed in Batch 94: wiring checks. The server flows are in sa-partials-callables.emulator.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const r = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('ACC124/ACC143/ACC157 the apps: plan lock first, then Access Control; blocks at once; look-only forms off, later ones too; a lifted plan lock comes back', () => {
  const cl = r('public/acc-client.mjs'); const si = r('public/sign-in.mjs'); const inst = r('public/institution.mjs');
  assert.match(si, /planModules\.then\(\(m\) => m\.applyPlanModules\(flags\.__planGate \|\| ''\)\)\.then\(\(\) => import\('\.\/acc-client\.mjs\?v=sa09-2'\)\)\.then\(\(a\) => a\.accApply\(document\)\)/);
  assert.match(inst, /\.filter\(\(n\) => n === 'Dashboard' \|\| !ACC \|\| ACC\.accAllows\(n\)\)/); assert.match(inst, /if \(ACC\) ACC\.accApplySection\(body, current\);/);
  assert.match(cl, /new MutationObserver\(\(\) => offAll\(el\)\)/, 'forms added later are switched off too');
  assert.match(cl, /s\.setAttribute\('data-plan-lock', s\.getAttribute\('data-acc-unlocked'\)\)/, 'the plan lock comes back');
  assert.match(cl, /export const accActive = \(\) => blocks\.length > 0 \|\| !!\(last && last\.mode === 'on'\);/);
  assert.match(r('public/index.html'), /sign-in\.mjs\?v=batch-201-sa09/); assert.match(r('public/institution.html'), /institution\.mjs\?v=tc-123-sa09/);
});

test('ACC132/ACC145/ACC151/ACC154 server wiring: templates trigger, in-app inbox, full audit shape, nightly retention', () => {
  const ix = r('functions/index.js'); const rel = r('functions/acc-release.js'); const lc = r('functions/acc-lifecycle.js');
  assert.match(ix, /exports\.accTemplatesOnSchoolCreate = onDocumentCreated\(\{ document: 'schools\/\{schoolId\}'/); assert.match(rel, /if \(\(await modeNow\(\)\) !== 'on'\) return \{ applied: \[\], why: 'enforcement-off' \};/);
  assert.match(rel, /if \(cur && cur\.exists && !wrote\.has\(doc\)\) \{ skipped\.push\(role \+ ': already saved by the owner'\); continue; \}/);
  assert.match(lc, /tx\.set\(inbox\(body\.institutionId, eventId\), \{ kind: 'targeted'/); assert.match(lc, /b\.set\(inbox\(d\.id, 'state-r' \+ n\), \{ kind: 'maintenance'/);
  assert.match(ix, /const accessAudit = \(tx, uid, email, action, schoolId, reason, detail\) => \{ const id = newEventId\('A'\); tx\.set\(db\.doc\('platformAudit\/' \+ id\), \{ actor: uid, actorEmail: email, actorRole: 'platform'/);
  assert.match(ix, /exports\.accRetention = onSchedule\(\{ schedule: '20 4 \* \* \*'/); assert.match(rel, /const KEEP = \{ shadowDays: 90, noticeDays: 365 \};/);
  assert.match(rel, /const blocksOf = \(states\) => Object\.fromEntries\(Object\.entries\(states \|\| \{\}\)\.filter\(\(\[, s\]\) => s && s\.security === true/);
  assert.doesNotMatch(r('firestore.rules'), /platformAccShadow|platformAccNotices|platformAccExceptions/, 'all server-only: no new rules');
});

test('ACC143 the database freeze: canChange reads billing/main once and refuses writes to frozen collections; no extra read', () => {
  const rules = r('firestore.rules');
  assert.match(rules, /function canChange\(schoolId\) \{\s+let b = \/databases\/\$\(database\)\/documents\/schools\/\$\(schoolId\)\/billing\/main;\s+return !exists\(b\) \|\| !billingBlocked\(get\(b\)\.data\) && !\(request\.path\[3\] == 'schools'\s+&& request\.path != \/databases\/\$\(database\)\/documents\/schools\/\$\(schoolId\) && request\.path\[5\] in get\(b\)\.data\.get\('accFrozen', \[\]\)\);/);
  const lc = r('functions/acc-lifecycle.js'); assert.match(lc, /await ref\.set\(\{ accFrozen: want, accFrozenAt: Timestamp\.now\(\) \}, \{ merge: true \}\);/); assert.match(lc, /st\.security !== true/, 'only emergency blocks freeze');
  assert.match(r('functions/acc-release.js'), /const fz = await lc\(\)\.syncFrozen\(db, Timestamp, \(await statesNow\(\)\)\.states\); out\.frozenResynced = fz\.schoolsChanged;/);
  const c = (t) => Math.round(t.replace(/\/\/[^\n]*/g, '').replace(/\s+/g, ' ').length * 1.74); assert.ok(c(rules) <= 259834, 'not larger than the rules Batch 92 deployed: ' + c(rules));
});
