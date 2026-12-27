// Batch 36: the full school profile (the registration questions) is reachable after registration, in the school and for the Super Admin.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
test('school: a card in School profile opens the full profile at any stage; Super Admin: view and edit, no reason box, audited', () => {
  const a = rd('public/activation.mjs');
  assert.match(a, /if \(owner\) profileCard\(schoolId\);\r?\n  const g = stageOf\(billing\);/, 'before the stage checks, so an active school has it too');
  assert.match(a, /'Open full school profile'/); assert.match(a, /const call = opts\.admin \? adminCall : callOwner/);
  const s = rd('functions/school-activation.js');
  assert.match(s, /async profileGet\(who, d\)/); assert.match(s, /byAdmin: true/); assert.match(s, /'school-profile-edited'/); assert.match(s, /if \(!o\.byAdmin\) await assertWritable/);
  const ad = rd('public/activation-admin.mjs'); assert.match(ad, /'View and edit school profile'/); assert.doesNotMatch(ad.split('View and edit school profile')[0].slice(-400), /prompt\(/);
});
