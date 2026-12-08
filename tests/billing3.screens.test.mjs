// Mark 2, batch B8: the browser can no longer change a school's plan or wipe schedule fields; the billing rule knows the cycle field.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const rules = read('firestore.rules'); const admin = read('public/admin.mjs'); const platform = read('public/platform.mjs'); const fns = read('functions/index.js');

test('SA-222: the billing rule lists the cycle field and checks it is 1, 3, 6 or 12', () => {
  const v = rules.slice(rules.indexOf('function validBilling('), rules.indexOf('function validInvoice('));
  assert.match(v, /'cycleMonths'\]\)/); assert.match(v, /item\.cycleMonths is int && item\.cycleMonths in \[1, 3, 6, 12\]/);
});
test('every field the server writes to the billing record is allowed by the billing rule, so no browser button can be refused by it', () => {
  const v = rules.slice(rules.indexOf('function validBilling('), rules.indexOf('function validInvoice('));
  const listed = [...v.slice(v.indexOf('hasOnly(['), v.indexOf('])')).matchAll(/'([A-Za-z]+)'/g)].map((m) => m[1]);
  const written = new Set(); const body = fns.slice(fns.indexOf('async function billSchool('), fns.indexOf('async function billingRun'));
  for (const m of body.matchAll(/billingRef\.update\(\{([^}]*)\}\)/g)) for (const k of m[1].matchAll(/(?:^|,)\s*([A-Za-z]+)\s*(?::|,|$)/g)) written.add(k[1]);
  for (const k of ['renewsOn', 'status', 'note', 'cycleMonths', 'autoBilling', 'graceDays']) assert.ok(listed.includes(k), k + ' is allowed');
  for (const k of written) assert.ok(listed.includes(k), 'nightly job writes ' + k);
});
test('SA-039: the old browser plan change no longer writes the plan; it sends the administrator to Plan tools', () => {
  const body = admin.slice(admin.indexOf('async function applyPlan('), admin.indexOf('async function setStatus('));
  assert.match(body, /#\/plantools/); assert.doesNotMatch(body, /batch|update\(|setDoc|writeBatch/);
});
test('the old plan form merges what it saves, so fields it does not show are never wiped', () => {
  assert.match(platform, /'billing', 'main'\), data, \{ merge: true \}\)/); assert.match(platform, /data\.autoBilling = f\.autoBilling\.checked/);
});
