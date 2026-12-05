// SA-037: the storage rules refuse a new file once the school's plan storage is used. The storage emulator is not part of the PC run,
// so this checks the rule text; the live check is an upload after the limit is reached.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rules = readFileSync(new URL('../storage.rules', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
test('SA-037: the storage limit check exists and compares usage with the plan storage', () => {
  assert.match(rules, /function withinStorage\(schoolId\)/);
  assert.match(rules, /schools\/\$\(schoolId\)\/billing\/main/); assert.match(rules, /schools\/\$\(schoolId\)\/usage\/main/);
  assert.match(rules, /get\('storageMb', 0\) < firestore\.get\(billing\)\.data\.storageMb/);
});
test('SA-037: a school with no plan figures is not blocked, so older records keep working', () => {
  assert.match(rules, /!firestore\.exists\(billing\) \|\| !\('storageMb' in firestore\.get\(billing\)\.data\) \|\| !firestore\.exists\(usage\)/);
});
test('SA-037: both upload areas (staff documents and e-books) use the check on create', () => {
  assert.equal((rules.match(/allow create: if isOwner\(schoolId\) && withinStorage\(schoolId\)/g) || []).length, 2);
});
test('SA-039: the billing rule keeps the plan name out of browser updates (the limits and price stay open; see the tracker)', () => {
  const fr = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(fr, /validBilling\(nd\(\)\) && \(request\.method == 'create' \|\| nd\(\)\.plan == resource\.data\.plan\)/);
});
