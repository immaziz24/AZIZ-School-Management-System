// Prints the real error of each failing (non-emulator) test. Writes docs/fourplan-errors.txt. Changes nothing else.
// Run:  node scripts\show-errors.mjs
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
const names = fs.readFileSync('docs/fourplan-failure-sort.txt', 'utf8').split('Real failures:')[1].split('\n').map((l) => l.split(' | ')[0].trim()).filter(Boolean);
let out = '';
for (const f of names) {
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'tests/' + f], { encoding: 'utf8', timeout: 300000 });
  const lines = (r.stdout + '\n' + r.stderr).split('\n'); const bad = [];
  lines.forEach((l, i) => { if (/^\s*not ok \d+ - /.test(l)) { const j = lines.findIndex((x, k) => k > i && /^\s*error:/.test(x)); bad.push(l.trim().slice(0, 150) + '\n     ' + lines.slice(j, j + 7).map((x) => x.trim().slice(0, 170)).join('\n     ')); } });
  out += '\n=== ' + f + '\n' + (bad.join('\n') || r.stderr.split('\n').slice(0, 8).join('\n')) + '\n'; console.log('done ' + f);
}
fs.writeFileSync('docs/fourplan-errors.txt', out); console.log('\nWrote docs\\fourplan-errors.txt');
