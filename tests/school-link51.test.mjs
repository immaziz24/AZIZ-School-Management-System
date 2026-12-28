// Batch 51: a link naming another school (left over from a different login) takes this account to its own school.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const s = readFileSync(new URL('../public/sign-in.mjs', import.meta.url), 'utf8');
test('a refused school link looks up the schools of this login, even with ?school= in the address, and never loops to the same school', () => {
  const at = s.indexOf("const list = ((await restoreCall('resolveMySchools', {})).schools || []).filter((x) => x.id !== SCHOOL_ID);");
  assert.ok(at > 0);
  const before = s.slice(at - 400, at); assert.ok(!/if \(!new URLSearchParams\(location\.search\)\.get\('school'\)\)/.test(before), 'no longer only without ?school=');
  assert.match(s, /'This login belongs to ' \+ list\[0\]\.name \+ '\. Opening it\.'/);
  assert.match(readFileSync(new URL('../public/index.html', import.meta.url), 'utf8'), /sign-in\.mjs\?v=batch-201-sa09/);
});
